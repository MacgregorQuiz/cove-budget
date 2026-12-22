// Device-only storage. The two strings are encrypted Vault envelopes. Putting
// both in one setItem keeps a failed replacement from rotating the backup.
(() => {
  'use strict';
  const legacy = 'cove-budget-v1';
  const slot = 'cove-saved-plans-v2';
  const damaged = () => Error('The saved data looks damaged. Keep this copy and open an encrypted backup.');
  const changed = () => Error('Your saved plan changed in another window. Export your changes and unlock the latest copy.');
  const blocked = () => Error('Fiorino could not access storage in this browser. Keep this tab open and export a backup.');

  function get(key) {
    try { return localStorage.getItem(key); }
    catch { throw blocked(); }
  }

  // Check the structure without a password. Vault.open still authenticates
  // all encrypted content. Only the four envelope fields may be persisted.
  function envelope(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw damaged();
    const { cove, salt, iv, ciphertext } = value;
    if (Object.keys(value).length !== 4 || cove !== 1 ||
        typeof salt !== 'string' || typeof iv !== 'string' || typeof ciphertext !== 'string' ||
        !/^[a-zA-Z0-9+/]{21}[AQgw]==$/.test(salt) ||
        !/^[a-zA-Z0-9+/]{16}$/.test(iv) || ciphertext.length < 24 ||
        (ciphertext.length === 24 && ciphertext.endsWith('==')) ||
        ciphertext.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext) ||
        (ciphertext.endsWith('==') ? !/[AQgw]==$/.test(ciphertext) :
          ciphertext.endsWith('=') && !/[AEIMQUYcgkosw048]=$/.test(ciphertext))) throw damaged();
    return { cove, salt, iv, ciphertext };
  }

  function parse(raw) {
    try { return JSON.parse(raw); }
    catch { throw damaged(); }
  }

  function snapshot() {
    const encoded = get(slot);
    // Never consult an older tab's key once the new slot is in use.
    if (encoded === null) return { encoded, active: get(legacy), backup: null };
    const pair = parse(encoded);
    if (!pair || typeof pair !== 'object') throw damaged();
    return { encoded, active: pair.active, backup: pair.backup, sync: pair.sync };
  }

  function read() {
    const { encoded, active } = snapshot();
    if (encoded === null && active === null) return null;
    if (typeof active !== 'string') throw damaged();
    const value = parse(active);
    if (value?.cove !== 1) throw damaged();
    if (encoded !== null) envelope(value);
    return active;
  }

  function previous() {
    const { backup } = snapshot();
    if (backup === null) return null;
    if (typeof backup !== 'string') throw damaged();
    envelope(parse(backup));
    return backup;
  }

  function revision() {
    const meta = snapshot().sync;
    if (meta == null) return null;
    if (typeof meta.rev !== 'string' || meta.rev.length > 256 || typeof meta.dirty !== 'boolean') throw damaged();
    return {rev:meta.rev, dirty:meta.dirty};
  }

  function commit(env, expectedRaw, replacing, sync, preserve) {
    const before = snapshot();
    if (before.active !== expectedRaw || expectedRaw === undefined) throw changed();
    if (before.encoded !== null && before.active === null) throw damaged();
    const next = envelope(env);
    const prior = before.active === null ? null : envelope(parse(before.active));
    if (!replacing && (!prior || prior.salt !== next.salt)) {
      throw Error('Unlock the current saved plan before saving changes.');
    }
    const active = JSON.stringify(next);
    const backup = preserve ? envelope(preserve) : replacing || before.encoded === null
      ? prior
      : before.backup === null ? null : envelope(parse(before.backup));
    const encoded = JSON.stringify({ active, backup: backup && JSON.stringify(backup),
      sync:sync ? {rev:sync.rev, dirty:sync.dirty} : undefined });

    // Check again after serialization. The caller can also wrap this small
    // synchronous commit in run() to serialize participating tabs.
    if (get(slot) !== before.encoded ||
        (before.encoded === null && get(legacy) !== expectedRaw)) throw changed();
    try { localStorage.setItem(slot, encoded); }
    catch (err) {
      if (err?.name === 'QuotaExceededError') {
        throw Error('There is not enough space to save both plans. Export a backup before closing this tab.');
      }
      throw blocked();
    }
    if (get(slot) !== encoded) {
      throw Error('Fiorino could not verify the saved plan. Keep this window open and export a backup.');
    }
    return active;
  }

  async function run(task) {
    const locks = globalThis.navigator?.locks;
    return locks?.request ? locks.request(slot, task) : task();
  }

  globalThis.PlanStore = Object.freeze({
    read, previous, run, revision,
    replace: (env, expectedRaw, sync) => commit(env, expectedRaw, true, sync),
    write: (env, expectedRaw, sync, preserve) => commit(env, expectedRaw, false, sync, preserve)
  });
})();
