'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
require('../vault.js');

const source = fs.readFileSync(require.resolve('../planstore.js'), 'utf8');
const legacy = 'cove-budget-v1';
const slot = 'cove-saved-plans-v2';
const password = 'Only a synthetic fixture passphrase';
const otherPassword = 'Another synthetic fixture passphrase';
const sample = name => ({ transactions: [{ description: 'Merchant ' + name, amount: 11 }], goals: [] });
let first, edit, second, later;
test.before(async () => {
  const a = await Vault.create(password);
  const b = await Vault.create(otherPassword);
  [first, edit, second, later] = await Promise.all([
    Vault.seal(a, sample('one')),
    Vault.seal(a, sample('edit')),
    Vault.seal(b, sample('two')),
    Vault.seal(b, sample('later'))
  ]);
});

function device() {
  const data = new Map();
  const storage = {
    getItem(k) { return data.get(k) ?? null; },
    setItem(k, v) { data.set(k, String(v)); }
  };
  function tab(locks) {
    const context = { localStorage: storage, navigator: { locks } };
    vm.runInNewContext(source, context);
    return context.PlanStore;
  }
  return { data, storage, tab };
}

test('new, edited and replaced plans remain encrypted across restarts and only the last replacement rotates recovery', async () => {
  const { tab, data } = device();
  const one = tab();
  assert.equal(one.read(), null);
  assert.equal(one.previous(), null);
  assert.throws(() => one.write(first, null), /Unlock/);
  const raw = one.replace(first, null);
  assert.equal(raw, JSON.stringify(first));
  const reopened = tab();
  assert.equal(reopened.read(), raw);
  assert.equal(reopened.previous(), null);
  assert.throws(() => reopened.write(second, raw), /Unlock/);
  const changed = reopened.write(edit, raw);
  assert.equal(tab().previous(), null);
  const next = reopened.replace(second, changed);
  assert.equal(tab().previous(), changed);
  const latest = reopened.write(later, next);
  assert.equal(latest, tab().read());
  assert.equal(tab().previous(), changed);
  const current = await Vault.open(JSON.parse(tab().read()), otherPassword);
  const recovered = await Vault.open(JSON.parse(tab().previous()), password);
  assert.deepEqual(current.data, sample('later'));
  assert.deepEqual(recovered.data, sample('edit'));
  for (const value of data.values()) {
    assert.doesNotMatch(value, /Merchant|transactions|passphrase|password|goals/);
  }
  assert.equal(tab().replace(edit, latest), changed);
  assert.equal(tab().previous(), latest);
});

test('legacy migration requires no reimport and ignores writes by an older tab after setup', () => {
  for (const replacing of [true, false]) {
    const { data, tab } = device();
    const raw = JSON.stringify(first);
    data.set(legacy, raw);
    const api = tab();
    assert.equal(api.read(), raw);
    assert.equal(api.previous(), null);
    const current = replacing ? api.replace(second, raw) : api.write(edit, raw);
    assert.equal(data.get(legacy), raw);
    data.set(legacy, JSON.stringify(later));
    assert.equal(tab().read(), current);
    assert.equal(tab().previous(), raw);
  }
});

test('stale, absent and changed-during-save revision tokens cannot clobber a newer plan', () => {
  const { data, storage, tab } = device();
  const a = tab(), b = tab();
  assert.throws(() => a.replace(first), /changed/);
  const old = a.replace(first, null);
  assert.equal(b.read(), old);
  const newer = a.write(edit, old);
  assert.throws(() => b.write(edit, old), /changed/);
  assert.throws(() => b.replace(second, old), /changed/);
  assert.throws(() => b.replace(second, null), /changed/);
  const newerSlot = data.get(slot);
  const originalGet = storage.getItem;
  let raced = false;
  storage.getItem = key => {
    if (key === slot && !raced) {
      raced = true;
      const earlier = originalGet(key);
      data.set(slot, JSON.stringify({ active: old, backup: newer }));
      return earlier;
    }
    return originalGet(key);
  };
  assert.throws(() => a.replace(second, newer), /changed/);
  assert.notEqual(data.get(slot), newerSlot);
  assert.equal(tab().read(), old);
  assert.equal(tab().previous(), newer);
});

test('quota failure and silent no-op writes leave both the active and prior encrypted plans intact', () => {
  const { data, storage, tab } = device();
  const api = tab();
  const current = api.replace(second, api.replace(first, null));
  const snapshot = data.get(slot);
  storage.setItem = () => { throw Object.assign(Error('full'), { name: 'QuotaExceededError' }); };
  assert.throws(() => api.replace(edit, current), /not enough space/);
  assert.equal(data.get(slot), snapshot);
  storage.setItem = () => {};
  assert.throws(() => api.write(later, current), /verify/);
  assert.equal(data.get(slot), snapshot);
  assert.equal(tab().read(), current);
  assert.equal(tab().previous(), JSON.stringify(first));
});

test('blocked storage or corrupt data does not fall back to an older plan or mutate storage', () => {
  const { data, storage, tab } = device();
  const api = tab();
  const previous = JSON.stringify(first);
  data.set(legacy, previous);
  for (const value of ['{', 'false', '{}', '{"active":null}', '{"active":"wrong"}']) {
    data.set(slot, value);
    assert.throws(() => api.read(), /damaged/);
    assert.throws(() => api.replace(edit, null));
    assert.equal(data.get(slot), value);
  }
  const invalid = JSON.stringify({ cove: 1, ciphertext: 'bad' });
  data.set(slot, JSON.stringify({ active: invalid, backup: previous }));
  assert.throws(() => api.read(), /damaged/);
  assert.throws(() => api.replace(edit, invalid), /damaged/);
  assert.equal(api.previous(), previous);
  data.set(slot, JSON.stringify({ active: previous, backup: [previous] }));
  assert.throws(() => api.previous(), /damaged/);
  assert.equal(api.read(), previous);
  storage.getItem = () => { throw Error('blocked'); };
  assert.throws(() => api.read(), /storage/);
  assert.throws(() => api.replace(first, null), /storage/);
});

test('an invalid envelope or an extra cleartext field is refused before any values are written', () => {
  const { tab, data } = device();
  const api = tab();
  for (const value of [
    undefined, {}, sample('private'), { ...first, cove: 2 }, { ...first, password },
    { ...first, salt: first.iv }, { ...first, iv: btoa('wrong') },
    { ...first, ciphertext: 'Not a sealed file' }, { ...first, ciphertext: first.salt }
  ]) assert.throws(() => api.replace(value, null), /damaged/);
  assert.equal(data.size, 0);
});

test('run requests the shared Web Lock when available and still works when unavailable', async () => {
  const { tab } = device();
  let locked = false;
  const api = tab({
    request(name, action) {
      assert.equal(name, slot);
      locked = true;
      return action();
    }
  });
  const raw = await api.run(() => { assert(locked); return api.replace(first, null); });
  assert.equal(raw, await tab().run(() => tab().read()));
  await assert.rejects(api.run(() => api.replace(second, null)), /changed/);
});

test('large synthetic plans fit the same envelope contract after browser restart', async () => {
  const { tab } = device();
  const handle = (await Vault.open(first, password)).handle;
  const items = Array.from({ length: 12000 }, (_, i) => ({
    description: 'Sample expense ' + i, category: 'Dining', amount: i / 100
  }));
  const a = await Vault.seal(handle, { transactions: items });
  const b = await Vault.seal(handle, { transactions: items.slice(0, -1) });
  const raw = tab().replace(a, null);
  assert(raw.length > 1000000);
  const next = tab().replace(b, raw);
  assert.equal(tab().read(), next);
  assert.equal(tab().previous(), raw);
  assert.equal((await Vault.open(JSON.parse(tab().read()), password)).data.transactions.length, items.length - 1);
});
