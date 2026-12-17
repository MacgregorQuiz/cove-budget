// Cove file format v1. Format and derivation parameters are fixed by version.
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
      throw new Error('Invalid Cove file.');
    }
    const binary = atob(text);
    if ((size && binary.length !== size) || btoa(binary) !== text) {
      throw new Error('Invalid Cove file.');
    }
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; ++i) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function derive(password, salt) {
    if (typeof password !== 'string') throw new TypeError('Password required.');
    const material = await crypto.subtle.importKey(
      'raw', utf8.encode(password), 'PBKDF2', false, ['deriveKey']
    );
    const key = await crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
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
    if (!envelope || envelope.cove !== 1) throw new Error('Unsupported Cove file.');
    const salt = read64(envelope.salt, 16);
    return resume(envelope, await derive(password, salt));
  }

  async function resume(envelope, handle) {
    if (envelope?.cove !== 1 || !handle || envelope.salt !== handle.salt) throw new Error('Different plan key.');
    const iv = read64(envelope.iv, 12);
    const ciphertext = read64(envelope.ciphertext);
    if (ciphertext.length <= 16) throw new Error('Invalid Cove file.');
    const json = await crypto.subtle.decrypt(parameters(iv, handle.salt), handle.key, ciphertext);
    return { handle, data: JSON.parse(decode.decode(json)) };
  }

  globalThis.Vault = Object.freeze({ create, open, resume, seal });
})();
