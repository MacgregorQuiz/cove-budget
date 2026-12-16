// Canadian card earn rates for a twelve-month, constant monthly spending scenario.
(() => {
  'use strict';
  const cards = {
    amex: {name:'American Express Cobalt Card', short:'Amex Cobalt', unit:'MR'},
    cb: {name:'TD Cash Back Visa', short:'TD Cash Back', unit:'CAD'},
    ci: {name:'TD Cash Back Visa Infinite', short:'TD Cash Back Infinite', unit:'CAD'},
    fc: {name:'TD First Class Travel Visa Infinite', short:'TD First Class Travel', unit:'TD'},
    td: {name:'TD Rewards Visa', short:'TD Rewards', unit:'TD'},
    ap: {name:'TD Aeroplan Visa Infinite', short:'TD Aeroplan Infinite', unit:'Aeroplan'},
    vip: {name:'TD Aeroplan Visa Infinite Privilege', short:'TD Aeroplan Privilege', unit:'Aeroplan'},
    debit: {name:'Chequing or debit', short:'Debit', unit:'CAD'},
    promo: {name:'Hypothetical recurring cash back offer', short:'Custom offer', unit:'CAD'}
  };
  for (const card of Object.values(cards)) Object.freeze(card);
  Object.freeze(cards);

  // Each array gives the premium rate, annual capacity in CAD and optional
  // shared limit. A flat forecast uses the same $2,500 food cap each month.
  const cash = (bonus, cap) => ({
    grocery:[bonus,cap], fuel:[bonus,cap], transit:[bonus,cap],
    bill:[bonus,cap,'billing'], stream:[bonus,cap,'billing']
  });
  const travel = (bonus, bills, cap) => ({
    grocery:[bonus,cap], dining:[bonus,cap], transit:[bonus,cap],
    bill:[bills,cap,'billing'], stream:[bills,cap,'billing']
  });
  const ap = [1.5,80000,'combined'], vip = [1.5,100000,'combined'];
  const rates = {
    amex: [1, {
      dining:[5,30000,'food'], grocery:[5,30000,'food'],
      fuel:[2], rides:[2], transit:[2], stream:[3]
    }],
    cb: [.5, cash(1,5000)],
    ci: [1, cash(3,15000)],
    fc: [2, travel(6,4,25000)],
    td: [1, travel(3,2,5000)],
    ap: [1, {grocery:ap, fuel:ap, air:ap}],
    vip: [1.25, {
      grocery:vip, fuel:vip, travel:vip, transit:vip, rides:vip, dining:vip,
      air:[2,100000,'combined']
    }],
    debit: [0, {}],
    promo: [0, {}]
  };
  const amount = n => Number.isFinite(n) && n > 0 ? n : 0;
  const cents = n => Math.round(n * 100);
  const rounded = n => Math.round((n + Number.EPSILON * n) * 100) / 100;

  // 'used' is a branch-local ledger of annual eligible dollars. An offer
  // can be compared without committing it by discarding the returned next.
  function quote(id, kind, monthlyCAD, settings = {}, used = {}, pointBase = monthlyCAD) {
    if (!Object.hasOwn(cards,id)) throw Error('Choose a supported card.');
    const {unit} = cards[id];
    const [base, bonuses] = rates[id];
    let bonus = Object.hasOwn(bonuses,kind) ? bonuses[kind] : [base];
    if (id === 'promo' && (kind === 'bill' || kind === 'stream')) {
      bonus = [Math.min(100,amount(settings.promo)), amount(settings.cap) || Infinity, 'billing'];
    }
    const [rate, limit = Infinity, group = kind] = bonus;
    const bucket = Number.isFinite(limit) ? id + ':' + group : null;
    const next = {...used};
    const annual = cents(amount(monthlyCAD) * 12);
    const prior = bucket ? cents(amount(used[bucket])) : 0;
    const premium = Math.min(annual, Math.max(0,cents(limit) - prior));
    if (bucket) next[bucket] = (prior + annual) / 100;
    const capped = premium < annual;
    // TD points may use a separate sum of rounded individual purchases.
    // At a cap boundary apportion that sum using the known dollar split.
    const gross = (rate * premium + base * (annual - premium)) / 100;
    let earned, value;
    if (unit === 'CAD') {
      value = earned = rounded(gross / 100);
    } else {
      const basis = unit === 'MR' ? annual : cents(amount(pointBase) * 12);
      earned = rounded(annual ? gross * basis / annual : 0);
      const price = unit === 'MR' ? settings.mr ?? 1 :
        unit === 'TD' ? settings.td ?? .5 : settings.ap ?? 1;
      value = rounded(earned * amount(price) / 100);
    }
    return {value, earned, rate, capped, unit, bucket, next};
  }
  globalThis.Rates = Object.freeze({cards, quote});
})();
