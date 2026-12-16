'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
require('../vault.js');

// Every launch is a new context. Only the browser's encrypted storage survives.
function launch(store, hash = '') {
  const elements = new Map();
  const events = new Map();
  function get(q) {
    if (!elements.has(q)) elements.set(q, {
      querySelector: get, querySelectorAll: () => [], scrollIntoView() {},
      addEventListener() {}, showModal() { this.open = true; }, close() { this.open = false; },
      get innerHTML() { return this.html || ''; },
      set innerHTML(value) {
        this.html = value;
        if (q === 'dialog') {
          elements.delete('form');
          elements.delete('.error');
        }
      }
    });
    return elements.get(q);
  }
  const location = { hash, pathname: '/', search: '', reload() { this.reloaded = true; } };
  const context = vm.createContext({
    crypto, TextEncoder, TextDecoder, structuredClone, atob, btoa,
    clearTimeout() {}, setTimeout() {}, window: { scrollTo() {} },
    location, history: { replaceState(_, title, url) { location.hash = url.slice(url.indexOf('#')); } },
    document: { querySelector: get, addEventListener(name, callback) { events.set(name, callback); } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k,v) => store.set(k,v) },
    FormData: class { constructor(form) { return Object.entries(form.values); } }
  });
  const run = source => vm.runInContext(source, context);
  const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8');
  for (const [,script] of read('index.html').matchAll(/<script defer src="([^"]+)"/g)) run(read(script));
  async function submit(values, expectError) {
    const form = get('form');
    const alert = get('.error');
    alert.textContent = '';
    form.values = values;
    await form.onsubmit({ preventDefault() {}, currentTarget: form });
    if (expectError) assert.match(alert.textContent, expectError);
    else assert.equal(alert.textContent, '');
  }
  const click = (act, val = '') => events.get('click')({ target: { closest: () => ({ dataset: { act, val } }) } });
  return { run, submit, click, dialog: get('dialog'), main: get('main'), location };
}

function plan(label) {
  return {
    salary: 0, rate: 70, bonus: 0, bonusRate: 50, bonusMonth: 12, cash: 0,
    budgets: { Dining: 100 }, rules: [], goals: [], events: [],
    transactions: [{ account: 'Card A', date: '2029-04-02', category: 'Dining', amount: 8.75, description: label }]
  };
}
const file = obj => {
  const raw = JSON.stringify(obj);
  return { size: Buffer.byteLength(raw), text: async () => raw };
};
const password = 'A synthetic password fixture';

test('keep upgrades an imported plan with the original password, autosaves, reopens and preserves the prior plan', async () => {
  const legacy = JSON.stringify(await Vault.seal(await Vault.create(password), plan('Earlier merchant')));
  const store = new Map([['cove-budget-v1', legacy]]);
  const setup = launch(store, '#keep');
  assert.match(setup.dialog.innerHTML, /Open plan file/);
  const checked = plan('Checked merchant');
  checked.rewards = { promo: 3.75, accounts: [{ name: 'Card A', id: 'amex' }] };
  await setup.submit({ file: file(checked) });
  assert.match(setup.dialog.innerHTML, /Current Cove password/);
  assert.equal(setup.run('handle'), null);
  await setup.submit({ password: 'A different passphrase' }, /password/i);
  assert.equal(setup.run('PlanStore.read()'), legacy);
  assert.equal(setup.run('PlanStore.previous()'), null);
  await setup.submit({ password });
  assert.equal(setup.dialog.open, false);
  assert.equal(setup.location.hash, '#rewards');
  assert.equal(setup.run('page'), 'Rewards');
  assert.equal(setup.run('PlanStore.previous()'), legacy);
  assert.notEqual(setup.run('PlanStore.read()'), legacy);
  assert.equal(setup.run('activeRaw === PlanStore.read()'), true);

  const tab = launch(store);
  assert.match(tab.dialog.innerHTML, /Unlock your plan/);
  assert.doesNotMatch(tab.dialog.innerHTML, /type="file"/);
  assert.equal(tab.run('state.transactions.length'), 0);
  await tab.submit({ password });
  assert.equal(tab.run('state.transactions[0].description'), 'Checked merchant');
  assert.match(tab.main.innerHTML, /data-act="auditOpen"/);
  assert.doesNotMatch(tab.main.innerHTML, /open for this session/);
  for (const amount of ['200', '321.45']) {
    await tab.click('budgets');
    assert.match(tab.dialog.innerHTML, /Monthly spending limits/);
    await tab.submit({ ...JSON.parse(tab.run('JSON.stringify(state.budgets)')), Dining: amount });
  }
  await tab.click('lock');
  assert.equal(tab.location.reloaded, true);
  assert.equal(tab.run('failedSave'), false);
  assert.equal(tab.run('pendingSaves'), 0);
  for (const value of store.values()) assert.doesNotMatch(value, /Earlier merchant|Checked merchant|password fixture|"Dining"|"transactions"/);

  const reopened = launch(store);
  await reopened.submit({ password });
  assert.equal(reopened.run('state.budgets.Dining'), 321.45);
  assert.equal(reopened.run('state.rewards.promo'), 3.75);
  assert.equal(reopened.run('state.rewards.accounts[0].id'), 'amex');
  assert.equal(reopened.run('state.transactions[0].description'), 'Checked merchant');
  const current = reopened.run('PlanStore.read()');
  await reopened.click('plan');
  assert.match(reopened.dialog.innerHTML, /data-act="previous"/);
  await reopened.click('previous');
  assert.match(reopened.dialog.innerHTML, /Open encrypted backup/);
  await reopened.submit({ password });
  assert.equal(reopened.run('state.transactions[0].description'), 'Earlier merchant');
  assert.equal(reopened.run('state.budgets.Dining'), 100);
  assert.equal(reopened.run('handle'), null);
  assert.equal(reopened.run('PlanStore.read()'), current);
  assert.equal(reopened.run('PlanStore.previous()'), legacy);
});

test('new save requires matching passwords, and a stale window cannot overwrite a fresh edit', async () => {
  const store = new Map();
  const first = launch(store, '#keep');
  await first.submit({ file: file(plan('First merchant')) });
  assert.match(first.dialog.innerHTML, /name="confirm"/);
  await first.submit({ password, confirm: 'This differs' }, /match/i);
  assert.equal(store.size, 0);
  await first.submit({ password, confirm: password });
  const second = launch(store);
  await second.submit({ password });
  await first.click('budgets');
  await first.submit({ ...JSON.parse(first.run('JSON.stringify(state.budgets)')), Dining: '225' });
  await first.run('queued');
  const latest = first.run('PlanStore.read()');
  await second.click('budgets');
  await second.submit({ ...JSON.parse(second.run('JSON.stringify(state.budgets)')), Dining: '300' });
  await second.click('lock');
  assert.equal(second.run('failedSave'), true);
  assert.equal(second.run('pendingSaves'), 0);
  assert.equal(second.run('PlanStore.read()'), latest);
  assert.equal(second.run('state.budgets.Dining'), 300);
  assert.match(second.dialog.innerHTML, /Export encrypted backup/);
  assert.ok(!second.location.reloaded);
  assert.equal((await Vault.open(JSON.parse(latest), password)).data.budgets.Dining, 225);
});
