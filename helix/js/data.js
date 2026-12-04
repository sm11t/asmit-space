/* Helix showcase: the sample space, the 26 businesses, and the rules that screen them.
   The business list and each one's space needs come from Helix's own registry
   (neighborhood_industries.py). The space, the rent and every dollar figure are made up
   for this page. The rules follow the app's Stage 3 and Finance Lab code, simplified. */
(function () {
  'use strict';

  // A made-up listed space. Nothing here comes from the CoStar kit.
  const SPACE = {
    address: '4410 Harbor Row',
    city: 'Los Angeles, CA',
    type: 'flex', typeLabel: 'Flex',
    sf: 6400, ceiling: 16, streetLevel: true, driveIn: 2,
    rent: 9600,            // a month, triple net
    buildMonths: 3,
    depositMonths: 2
  };

  // Building types each business commonly occupies, as in the registry's CoStar type codes:
  // F flex, I industrial, R retail, O office, M mixed use, S sports and entertainment,
  // H health care, L land, P specialty.
  const B = [
    ['indoor_pickleball', 'Indoor pickleball', 'Sports & fitness', 'MSFIR', { min: 5400, clear: 18 }, 'Columns inside the courts and run-off'],
    ['fitness_gym', 'Gym / fitness studio', 'Sports & fitness', 'MSFIOR', { min: 2500, max: 40000 }, 'Floor load for weights'],
    ['yoga_pilates', 'Yoga / pilates studio', 'Sports & fitness', 'MFOR', { min: 1000, max: 4000 }, 'Quiet, column-free studio room'],
    ['martial_arts', 'Martial arts / boxing', 'Sports & fitness', 'MFIOR', { min: 1200, max: 6000 }, 'Mat area free of columns'],
    ['dance_studio', 'Dance studio', 'Sports & fitness', 'MFOR', { min: 1200, max: 5000 }, 'Sprung floor and mirrors'],
    ['climbing_gym', 'Climbing gym', 'Sports & fitness', 'FIS', { min: 8000, clear: 15 }, 'Wall anchoring into the structure'],
    ['childcare', 'Childcare / daycare', 'Children & education', 'MHFOR', { min: 2500, max: 15000, ground: true, outdoor: true }, 'Fenced outdoor play area on or next to the site'],
    ['tutoring', 'Tutoring / learning center', 'Children & education', 'MOR', { min: 800, max: 3500 }, 'Classrooms with daylight'],
    ['restaurant', 'Restaurant', 'Food & drink', 'MR', { min: 1500, max: 8000, ground: true }, 'Kitchen hood and exhaust route'],
    ['fast_food', 'Fast food / quick service', 'Food & drink', 'MR', { min: 1000, max: 4500, ground: true }, 'Drive-through lane if needed'],
    ['cafe', 'Coffee shop / cafe', 'Food & drink', 'MOR', { min: 600, max: 3000, ground: true }, 'Water and drain for espresso and dish'],
    ['bar', 'Bar / brewery', 'Food & drink', 'MSR', { min: 1500, max: 6000, ground: true }, 'Occupant load, restrooms, sound'],
    ['medical_clinic', 'Medical clinic / urgent care', 'Health', 'HMOR', { min: 1500, max: 12000 }, 'Exam-room plumbing'],
    ['dental', 'Dental office', 'Health', 'HMOR', { min: 1200, max: 4500 }, 'Plumbing, compressed air and vacuum to each chair'],
    ['pharmacy', 'Pharmacy', 'Health', 'HMR', { min: 1000, max: 15000, ground: true }, 'Drive-through window if needed'],
    ['physical_therapy', 'Physical therapy / chiropractic', 'Health', 'MHFOR', { min: 1500, max: 6000 }, 'Open gym area plus treatment rooms'],
    ['veterinary', 'Veterinary clinic', 'Health', 'HFMR', { min: 2000, max: 8000 }, 'Kennel ventilation and noise'],
    ['salon_barber', 'Hair salon / barber', 'Personal services', 'MOR', { min: 500, max: 3000, street: true }, 'Shampoo-bowl plumbing'],
    ['laundromat', 'Laundromat / dry cleaner', 'Personal services', 'MR', { min: 1500, max: 5000, ground: true }, 'Large drains and power for dryers'],
    ['pet_services', 'Pet grooming / boarding', 'Personal services', 'MFIR', { min: 1500, max: 10000 }, 'Wash-station drainage'],
    ['coworking', 'Coworking space', 'Personal services', 'MFO', { min: 3000, max: 30000 }, 'Daylight, meeting rooms and restrooms'],
    ['grocery', 'Grocery store', 'Retail', 'MR', { min: 5000, max: 60000, ground: true }, 'Loading for deliveries'],
    ['convenience', 'Convenience store', 'Retail', 'MR', { min: 1500, max: 5000, ground: true }, 'Corner or high-traffic frontage'],
    ['auto_repair', 'Auto repair', 'Auto & storage', 'FIR', { min: 2000, max: 15000, ground: true, driveIn: true }, 'Grade-level bays and lifts'],
    ['car_wash', 'Car wash', 'Auto & storage', 'LPR', { min: 2000, ground: true }, 'Drive-through lot and queue length'],
    ['self_storage', 'Self storage', 'Auto & storage', 'FIP', { min: 20000 }, 'Floor load for mezzanine units']
  ];

  // Made-up cash to open for this space, low and high, all in: build-out, equipment,
  // the deposit and rent while building. Base is the midpoint, as in the app.
  // Only businesses the building can host are ever priced.
  const COST = {
    fitness_gym: [560000, 1040000], yoga_pilates: [180000, 400000], martial_arts: [240000, 560000],
    dance_studio: [160000, 360000], childcare: [300000, 660000], physical_therapy: [220000, 500000],
    veterinary: [600000, 1100000], pet_services: [300000, 700000], coworking: [420000, 900000],
    auto_repair: [340000, 820000]
  };

  // Sample zoning for the parcel: one use is blocked here. Everything else is "not blocked",
  // which is not an approval.
  const BLOCKED = { childcare: 'Sample zoning for this parcel does not allow a childcare center' };

  const fmt = (n) => Math.round(n).toLocaleString('en-US');
  const money = (n) => (n < 0 ? '-$' : '$') + fmt(Math.abs(n));
  const short = (n) => {
    const a = Math.abs(n), s = n < 0 ? '-$' : '$';
    if (a >= 1e6) return s + (a / 1e6).toFixed(a % 1e6 === 0 ? 0 : 2).replace(/\.?0+$/, '') + 'M';
    if (a >= 1e3) return s + Math.round(a / 1e3) + 'k';
    return s + Math.round(a);
  };

  const BUSINESSES = B.map(([key, label, group, types, need, check], i) => {
    const c = COST[key];
    return { i, key, label, group, types, need, check, cost: c ? { low: c[0], base: (c[0] + c[1]) / 2, high: c[1] } : null };
  });

  /* Gate 1: what the business needs against the building. */
  function buildingGate(b, s) {
    const n = b.need, reasons = [], unknowns = [];
    let fail = null;
    const typical = n.max ? `typical ${fmt(n.min)} to ${fmt(n.max)} sq ft` : `${fmt(n.min)} sq ft minimum`;
    if (b.types.includes('F')) reasons.push('Flex buildings commonly host this');
    else fail = fail || 'Not a typical fit for a flex building';
    if ((n.ground || n.street) && s.streetLevel) reasons.push('Street level');
    if (s.sf < n.min) fail = fail || `${fmt(s.sf)} sq ft is below the ${typical}`;
    else if (n.max && s.sf > n.max) unknowns.push(`${fmt(s.sf)} sq ft is above the ${typical}: it works only if part of it can be leased`);
    else reasons.push(`${fmt(s.sf)} sq ft is within the ${typical}`);
    if (n.clear) {
      if (s.ceiling < n.clear) fail = fail || `The ${s.ceiling} ft ceiling is below the ${n.clear} ft needed`;
      else reasons.push(`The ${s.ceiling} ft ceiling meets the ${n.clear} ft needed`);
    }
    if (n.driveIn && !s.driveIn) unknowns.push('No drive-in doors recorded');
    if (n.outdoor) unknowns.push('Needs fenced outdoor play space; the records do not show any');
    const status = fail ? 'fail' : unknowns.length ? 'check' : 'pass';
    return { status, reasons, unknowns, note: fail || unknowns[0] || reasons[reasons.length - 1] };
  }

  /* Gate 2: cash to open plus the reserve, against the budget. */
  function affordGate(b, budget, reserve) {
    const c = b.cost;
    if (c.base + reserve <= budget) return { status: 'pass', note: `Base case ${short(c.base)} plus the ${short(reserve)} reserve fits the ${short(budget)} budget` };
    if (c.low + reserve <= budget) return { status: 'low', note: `Fits only in the low case: ${short(c.low)} plus the reserve` };
    return { status: 'fail', note: `Even the low case, ${short(c.low)}, plus the ${short(reserve)} reserve is over the ${short(budget)} budget` };
  }

  /* Gate 3: the compliance preflight. A pass means "not blocked", never an approval. */
  function complianceGate(b) {
    return BLOCKED[b.key] ? { status: 'fail', note: BLOCKED[b.key] } : { status: 'pass', note: 'Not blocked; zoning and licences still to verify' };
  }

  /* Every business through the gates in order. It stops at the first gate it fails. */
  function screen(budget, reserve, s = SPACE) {
    const out = BUSINESSES.map((b) => {
      const g = { business: b, building: buildingGate(b, s), afford: null, compliance: null, stoppedAt: null };
      if (g.building.status === 'fail') { g.stoppedAt = 'building'; return g; }
      g.afford = affordGate(b, budget, reserve);
      if (g.afford.status === 'fail') { g.stoppedAt = 'afford'; return g; }
      g.compliance = complianceGate(b);
      if (g.compliance.status === 'fail') { g.stoppedAt = 'compliance'; return g; }
      g.headroom = budget - b.cost.base;
      g.maxReserve = budget - (g.afford.status === 'pass' ? b.cost.base : b.cost.low);
      g.conditions = g.building.unknowns.length + (g.afford.status === 'low' ? 1 : 0);
      return g;
    });
    // The app's written order: building fits before needs a check, base case before low case
    // only, then more cash headroom, then fewer open conditions, then the registry order.
    const cleared = out.filter((g) => !g.stoppedAt).sort((a, b) =>
      (a.building.status === 'pass' ? 0 : 1) - (b.building.status === 'pass' ? 0 : 1) ||
      (a.afford.status === 'pass' ? 0 : 1) - (b.afford.status === 'pass' ? 0 : 1) ||
      b.headroom - a.headroom || a.conditions - b.conditions || a.business.i - b.business.i);
    cleared.forEach((g, k) => { g.rank = k + 1; });
    const shortlist = cleared.slice(0, 3);
    const stopped = { building: [], afford: [], compliance: [] };
    out.forEach((g) => { if (g.stoppedAt) stopped[g.stoppedAt].push(g); });
    return { budget, reserve, all: out, cleared, shortlist, stopped };
  }

  /* The least total budget at which anything clears every gate, for a given reserve. */
  function cheapestClear(reserve) {
    return Math.min(...BUSINESSES.filter((b) => b.cost && !BLOCKED[b.key] && buildingGate(b, SPACE).status !== 'fail').map((b) => b.cost.low)) + reserve;
  }

  /* The Finance Lab: rent every month, zero revenue, twelve months. Cash to open is paid up
     front, except rent while building, which the monthly rent already covers. */
  function runway(b, budget, reserve, s = SPACE) {
    const build = { low: s.rent * s.buildMonths * .5, base: s.rent * s.buildMonths, high: s.rent * s.buildMonths * 1.5 };
    const cases = {};
    ['low', 'base', 'high'].forEach((k) => {
      const open = b.cost[k], upfront = open - build[k];
      const months = Array.from({ length: 12 }, (_, m) => budget - upfront - s.rent * (m + 1));
      cases[k] = {
        open, upfront, months,
        gap: Math.max(0, open + reserve - budget),
        headroom: Math.max(0, budget - open - reserve),
        lowest: Math.min(...months),
        belowReserve: (months.findIndex((v) => v < reserve) + 1) || null,
        belowZero: (months.findIndex((v) => v < 0) + 1) || null
      };
    });
    return cases;
  }

  /* The memorandum's verdict, by the app's stated rule. */
  function verdict(g, result, cases, kase) {
    const label = g.business.label, run = cases[kase], reasons = [];
    let code, headline;
    if (run.gap > 0) { code = 'stop'; headline = `Do not proceed as modeled: ${label} needs about ${money(run.gap)} more than the capital available`; }
    else if (run.belowZero || run.belowReserve) { code = 'warn'; headline = `Proceed with caution: cash falls below the reserve in month ${run.belowZero || run.belowReserve} of a no-revenue year`; }
    else { code = 'go'; headline = `Proceed to diligence on ${label}`; }
    if (!run.gap) reasons.push(`Fully funded in the ${kase} case: ${money(run.open)} to open plus a ${money(result.reserve)} reserve leaves ${money(run.headroom)} of headroom.`);
    if (!run.belowReserve) reasons.push(`Even with no revenue for 12 months, cash never drops below the reserve (lowest ${money(run.lowest)}).`);
    const high = cases.high;
    if (kase !== 'high' && (high.belowZero || high.belowReserve)) {
      if (high.belowZero === 1) reasons.push('Risk: at the high end of the cost range, opening costs alone exceed the budget. Contractor bids decide which case applies.');
      else reasons.push(`Risk: at the high end of the cost range, cash falls ${high.belowZero ? 'below zero' : 'below the reserve'} by month ${high.belowZero || high.belowReserve}. Contractor bids decide which case applies.`);
    }
    reasons.push(`One of ${result.cleared.length} businesses (of 26 screened) that cleared every building, budget and compliance gate; ranked #${g.rank}.`);
    if (g.building.unknowns.length) reasons.push('Condition: ' + g.building.unknowns[0] + '.');
    return { code, headline, reasons };
  }

  window.HX = window.HX || {};
  Object.assign(window.HX, { SPACE, BUSINESSES, screen, runway, verdict, cheapestClear, fmt, money, short });
})();
