'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../vault.js');
const script = fs.readFileSync(require.resolve('../trusted.js'), 'utf8');
const salt = btoa('a'.repeat(16));
const otherSalt = btoa('b'.repeat(16));
const makeKey = (extractable = false, usages = ['encrypt', 'decrypt']) =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, extractable, usages);

function launch(indexedDB) {
  const context = { indexedDB, crypto, CryptoKey, atob, btoa };
  vm.runInNewContext(script, context);
  return context.Trusted;
}

// Clone native CryptoKeys at the storage boundary and allow a commit to fail
// after request success. Every launch has a fresh JS context.
function storage() {
  const db = {
    records: new Map(), opens: 0, closes: 0, writes: 0,
    open() {
      const request = { result: db };
      queueMicrotask(() => {
        if (!db.opens++) request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    },
    createObjectStore(name) { db.name = name; },
    close() { db.closes++; },
    transaction(name, mode, options) {
      assert.equal(name, db.name);
      const write = mode === 'readwrite';
      if (write) assert.equal(options.durability, 'strict');
      const records = new Map(db.records);
      function request(result) {
        const req = { result };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      }
      const tx = { objectStore: () => ({
        get: id => request(structuredClone(records.get(id))),
        put(record, id) {
          records.set(id, structuredClone(db.onPut ? db.onPut(record) : record));
          return request(id);
        },
        delete(id) { records.delete(id); return request(); }
      }) };
      setImmediate(() => {
        if (write && db.failCommit) {
          tx.error = new Error('Commit failed');
          tx.onabort();
          return;
        }
        if (write) { db.writes++; db.records = records; }
        tx.oncomplete();
      });
      return tx;
    }
  };
  return db;
}

test('A fresh launch gets a usable non-extractable key for the active vault only', async () => {
  const db = storage();
  const trusted = launch(db);
  const password = 'synthetic test passphrase';
  const handle = await Vault.create(password);
  assert.ok(Object.isFrozen(trusted));
  assert.equal(await trusted.read(handle.salt), null);
  await trusted.remember({ ...handle, password, data: { private: true } });
  assert.equal(db.writes, 1);
  assert.equal(db.records.size, 1);
  const [record] = db.records.values();
  assert.deepEqual(Object.keys(record).sort(), ['key', 'salt']);
  assert.equal(record.key.extractable, false);
  const reloaded = launch(db);
  assert.equal(await reloaded.read(otherSalt), null);
  const restored = await reloaded.read(handle.salt);
  assert.ok(Object.isFrozen(restored));
  assert.notEqual(restored.key, handle.key);
  assert.equal(restored.salt, handle.salt);
  const envelope = await Vault.seal(restored, { sample: 42 });
  assert.deepEqual((await Vault.open(envelope, password)).data, { sample: 42 });
  await reloaded.remember({ key: await makeKey(), salt });
  assert.equal(db.records.size, 1);
  assert.equal(await trusted.read(handle.salt), null);
  assert.ok(await trusted.read(salt));
  await trusted.forget();
  assert.equal(db.records.size, 0);
  assert.equal(await launch(db).read(salt), null);
  assert.equal(db.opens, db.closes);
});

test('Invalid handles and malformed stored records cannot enable local unlock', async () => {
  const db = storage();
  const trusted = launch(db);
  const key = await makeKey();
  for (const invalid of [
    { key, salt: 'invalid' }, { key, salt: 1 }, { key: 'raw secret', salt },
    { key: await makeKey(true), salt }, { key: await makeKey(false, ['decrypt']), salt },
    { key: { type: 'secret', algorithm: key.algorithm, extractable: false, usages: key.usages }, salt }
  ]) {
    await assert.rejects(trusted.remember(invalid));
  }
  assert.equal(db.writes, 0);
  await trusted.remember({ key, salt });
  const [record] = db.records.values();
  record.key = await makeKey(true);
  assert.equal(await trusted.read(salt), null);
  record.key = key;
  record.salt = 'invalid';
  assert.equal(await trusted.read(record.salt), null);
});

test('Verification rejects a different CryptoKey and revokes the failed save', async () => {
  const db = storage();
  const key = await makeKey();
  db.onPut = record => ({ ...record, key });
  const trusted = launch(db);
  await assert.rejects(trusted.remember({ key: await makeKey(), salt }), { name: 'OperationError' });
  assert.equal(db.records.size, 0);
  assert.equal(await trusted.read(salt), null);
});

test('Verification cleanup leaves a newer vault from another tab intact', async () => {
  const db = storage();
  const trusted = launch(db);
  const replacement = { key: await makeKey(), salt: otherSalt };
  db.onPut = () => replacement;
  await assert.rejects(trusted.remember({ key: await makeKey(), salt }), /restore/);
  assert.ok(await trusted.read(otherSalt));
});

test('Request success alone cannot report a successful save or forget', async () => {
  const db = storage();
  const trusted = launch(db);
  const handle = { key: await makeKey(), salt };
  db.failCommit = true;
  await assert.rejects(trusted.remember(handle), /Commit failed/);
  assert.equal(await trusted.read(salt), null);
  db.failCommit = false;
  await trusted.remember(handle);
  db.failCommit = true;
  await assert.rejects(trusted.forget(), /Commit failed/);
  assert.ok(await trusted.read(salt));
  assert.equal(db.opens, db.closes);
});

test('Forget requested during a save wins, including across launches', async () => {
  const db = storage();
  const trusted = launch(db);
  const saving = trusted.remember({ key: await makeKey(), salt });
  await Promise.all([saving, trusted.forget()]);
  assert.equal(await launch(db).read(salt), null);
});

test('No IndexedDB gives a clean manual unlock path and denied access reports failed changes', async () => {
  const handle = { key: await makeKey(), salt };
  const missing = launch(undefined);
  assert.equal(await missing.read(salt), null);
  await assert.rejects(missing.remember(handle), /unavailable/);
  await missing.forget();
  const denied = launch({ open() { throw new Error('Storage denied'); } });
  assert.equal(await denied.read(salt), null);
  await assert.rejects(denied.remember(handle), /Storage denied/);
  await assert.rejects(denied.forget(), /Storage denied/);
});

test('Blocked storage does not stall opening Cove or keep a late connection alive', async () => {
  let closed = 0;
  const blocked = launch({
    open() {
      const req = { result: { close() { closed++; } } };
      queueMicrotask(() => { req.onblocked(); req.onsuccess(); });
      return req;
    }
  });
  assert.equal(await blocked.read(salt), null);
  await assert.rejects(blocked.forget(), /blocked/);
  assert.equal(closed, 2);
});
