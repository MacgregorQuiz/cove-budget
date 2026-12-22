// This browser profile can unlock one Fiorino vault. Never serialize key material.
(() => {
  'use strict';
  const storeName = 'keys';
  const slot = 'active';

  function validSalt(salt) {
    if (typeof salt !== 'string' || salt.length !== 24) return false;
    const bytes = atob(salt);
    return bytes.length === 16 && btoa(bytes) === salt;
  }

  function validKey(key) {
    return typeof CryptoKey === 'function' && key instanceof CryptoKey &&
      key.type === 'secret' && key.extractable === false &&
      key.algorithm.name === 'AES-GCM' && key.algorithm.length === 256 &&
      key.usages.includes('encrypt') && key.usages.includes('decrypt');
  }

  function open() {
    return new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) throw new Error('Device storage is unavailable.');
      const request = indexedDB.open('cove-device', 1);
      let blocked = false;
      request.onblocked = () => {
        blocked = true;
        reject(new Error('Device storage is blocked.'));
      };
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => request.result.createObjectStore(storeName);
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
  }

  async function transact(mode, operation) {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const options = mode === 'readwrite' ? { durability: 'strict' } : undefined;
        const tx = db.transaction(storeName, mode, options);
        tx.onabort = () => reject(tx.error || new Error('Device storage transaction aborted.'));
        const request = operation(tx.objectStore(storeName));
        // A successful request can still be followed by a failed commit.
        tx.oncomplete = () => resolve(request.result);
      });
    } finally {
      db.close();
    }
  }

  async function load(salt) {
    if (!globalThis.crypto?.subtle || !validSalt(salt)) return null;
    const record = await transact('readonly', store => store.get(slot));
    if (record?.salt !== salt || !validKey(record.key)) return null;
    return Object.freeze({ key: record.key, salt });
  }

  async function save({ key, salt }) {
    if (!validSalt(salt) || !validKey(key)) throw new TypeError('Invalid Fiorino key or salt.');
    const params = { name: 'AES-GCM', iv: crypto.getRandomValues(new Uint8Array(12)) };
    const proof = await crypto.subtle.encrypt(params, key, new Uint8Array(1));
    await transact('readwrite', store => store.put({ key, salt }, slot));
    try {
      // Reopen storage and authenticate the original key's tag with the stored clone.
      const restored = await load(salt);
      if (!restored) throw new Error('Could not restore the saved Fiorino key.');
      await crypto.subtle.decrypt(params, restored.key, proof);
    } catch (error) {
      // A different tab may have switched vaults while we were verifying.
      await transact('readwrite', store => {
        const check = store.get(slot);
        check.onsuccess = () => {
          if (check.result?.salt === salt) store.delete(slot);
        };
        return check;
      });
      throw error;
    }
  }

  // Keep calls in order even when Lock is pressed during key verification.
  let pending = Promise.resolve();
  function enqueue(operation) {
    const result = pending.then(operation);
    // Discard settled values so the queue never retains a loaded key.
    pending = result.then(() => {}, () => {});
    return result;
  }
  function read(salt) {
    return enqueue(() => load(salt)).catch(() => null);
  }
  function remember(handle) {
    return enqueue(() => save(handle));
  }
  function forget() {
    return enqueue(async () => {
      if (globalThis.indexedDB) await transact('readwrite', store => store.delete(slot));
    });
  }

  globalThis.Trusted = Object.freeze({ read, remember, forget });
})();
