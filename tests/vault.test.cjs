'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../vault.js');

const password = 'Example passphrase for tests 🔑';
const sample = { transactions: [{ description: 'Café de test', amount: 12.34 }], goals: [] };

test('A serialized backup opens with a reusable non-extractable key and preserves Unicode', async () => {
  const handle = await Vault.create(password);
  assert.equal(handle.key.extractable, false);
  assert.deepEqual(handle.key.algorithm, { name: 'AES-GCM', length: 256 });
  assert.equal(atob(handle.salt).length, 16);
  const envelope = await Vault.seal(handle, sample);
  assert.equal(envelope.cove, 1);
  assert.equal(atob(envelope.iv).length, 12);
  const file = JSON.stringify(envelope);
  assert.doesNotMatch(file, /Café|transactions|Example passphrase/);
  const restored = await Vault.open(JSON.parse(file), password);
  assert.deepEqual(restored.data, sample);
  const saved = await Vault.seal(restored.handle, sample);
  assert.equal(saved.salt, envelope.salt);
  assert.notEqual(saved.iv, envelope.iv);
  assert.notEqual(saved.ciphertext, envelope.ciphertext);
  assert.deepEqual((await Vault.open(saved, password)).data, sample);
});

test('A wrong password or change to the message, IV or salt cannot open the backup', async () => {
  const original = await Vault.seal(await Vault.create(password), sample);
  await assert.rejects(Vault.open(original, password + '!'), { name: 'OperationError' });
  for (const field of ['ciphertext', 'iv', 'salt']) {
    const value = original[field];
    const altered = (value[0] === 'A' ? 'B' : 'A') + value.slice(1);
    await assert.rejects(Vault.open({ ...original, [field]: altered }, password), { name: 'OperationError' });
  }
  await assert.rejects(Vault.open({ ...original, cove: 2 }, password), /Unsupported/);
  await assert.rejects(Vault.open({ ...original, iv: '' }, password), /Invalid/);
});

test('Vault creation uses independent salts and large payloads round-trip', async () => {
  const one = await Vault.create(password);
  const two = await Vault.create(password);
  assert.notEqual(one.salt, two.salt);
  const data = { transactions: Array(5000).fill(sample.transactions[0]) };
  const file = await Vault.seal(one, data);
  assert.deepEqual((await Vault.open(file, password)).data, data);
});
