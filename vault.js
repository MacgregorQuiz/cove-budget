// Fiorino file format v1. Format and derivation parameters are fixed by version.
(() => {
  'use strict';

  const utf8 = new TextEncoder();
  const decode = new TextDecoder('utf-8', { fatal: true });
  const random = size => crypto.getRandomValues(new Uint8Array(size));

  function encode64(bytes) {
    // Split large buffers to stay below the argument limit of fromCharCode.
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 16384) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 16384)));
    }
    return btoa(chunks.join(''));
  }

  function read64(text, size) {
    if (typeof text !== 'string' || !text.length ||
        (size && text.length !== 4 * Math.ceil(size / 3))) {
      throw new Error('Invalid Fiorino file.');
    }
    const binary = atob(text);
    if ((size && binary.length !== size) || btoa(binary) !== text) {
      throw new Error('Invalid Fiorino file.');
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function derive(password, salt, forWrapping = false) {
    if (typeof password !== 'string') throw new TypeError('Password required.');
    const material = await crypto.subtle.importKey(
      'raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, forWrapping, ['encrypt', 'decrypt']
    );
    return Object.freeze({ key, salt: encode64(salt) });
  }

  function parameters(iv, salt) {
    return { name: 'AES-GCM', iv, tagLength: 128, additionalData: utf8.encode('Cove:1:' + salt) };
  }

  async function create(password) {
    return derive(password, random(16));
  }

  async function seal({ key, salt }, data) {
    const json = JSON.stringify(data);
    if (json === undefined) throw new TypeError('Expected JSON data.');
    const iv = random(12);
    const encrypted = await crypto.subtle.encrypt(parameters(iv, salt), key, utf8.encode(json));
    return { cove: 1, salt, iv: encode64(iv), ciphertext: encode64(new Uint8Array(encrypted)) };
  }

  async function open(envelope, password) {
    if (!envelope || envelope.cove !== 1) throw new Error('Unsupported Fiorino file.');
    const salt = read64(envelope.salt, 16);
    return resume(envelope, await derive(password, salt));
  }

  async function resume(envelope, handle) {
    if (envelope?.cove !== 1 || !handle || envelope.salt !== handle.salt) throw new Error('Different plan key.');
    const iv = read64(envelope.iv, 12);
    const ciphertext = read64(envelope.ciphertext);
    if (ciphertext.length <= 16) throw new Error('Invalid Fiorino file.');
    const json = await crypto.subtle.decrypt(parameters(iv, handle.salt), handle.key, ciphertext);
    return { handle, data: JSON.parse(decode.decode(json)) };
  }

  // The browser keeps the PIN and wrapping key. Only the separate proof
  // goes to the protected verifier. The plan password and format stay unchanged.
  async function pinKeys(pin, salt) {
    if (typeof pin !== 'string' || !/^[0-9]{6}$/.test(pin)) throw Error('Enter six digits.');
    read64(salt, 16);
    const base = await crypto.subtle.importKey('raw', utf8.encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bytes = new Uint8Array(await crypto.subtle.deriveBits({
      name: 'PBKDF2', salt: utf8.encode('Cove:pin:1:' + salt), iterations: 600000, hash: 'SHA-256'
    }, base, 512));
    try {
      const key = await crypto.subtle.importKey('raw', bytes.subarray(0, 32), 'AES-GCM', false, ['wrapKey','unwrapKey']);
      const proof = Array.from(bytes.subarray(32), n => n.toString(16).padStart(2, '0')).join('');
      return {key, proof};
    } finally { bytes.fill(0); }
  }

  async function enrol(envelope, password, pin) {
    const {salt} = envelope;
    // This short-lived key is never returned to the app or persisted.
    const transient = await derive(password, read64(salt, 16), true);
    const {data} = await resume(envelope, transient);
    if (!/^[a-f0-9]{64}$/.test(data._syncKey || '')) throw Error('Sync this plan first.');
    const {key, proof} = await pinKeys(pin, salt);
    const iv = random(12);
    const sealed = await crypto.subtle.wrapKey('raw', transient.key, key, parameters(iv, salt));
    const packet = new Uint8Array(60);
    packet.set(iv); packet.set(new Uint8Array(sealed), 12);
    return {salt, proof, secret: data._syncKey, wrapped: encode64(packet)};
  }

  async function withPin(envelope, pin, verify) {
    const {salt} = envelope;
    const {key, proof} = await pinKeys(pin, salt);
    const bytes = read64((await verify({salt, proof})).wrapped, 60);
    const restored = await crypto.subtle.unwrapKey('raw', bytes.subarray(12), key,
      parameters(bytes.subarray(0, 12), salt), {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
    return resume(envelope, Object.freeze({key:restored, salt}));
  }
  globalThis.Vault = Object.freeze({ create, open, resume, seal, enrol, withPin });
})();
