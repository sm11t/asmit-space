/* Sample data for the WatchDNA page. Every dealer, brand, street and city here is made up.
   One shared store, so an edit in the admin console redraws the locator and the phone. */
(function () {
  'use strict';

  const BRANDS = ['Aurelle', 'Corvane', 'Halvard', 'Ostrel', 'Veltaire', 'Nordwin'];

  // Map units: a 1000 by 640 sheet. x runs east, y runs south.
  const CITIES = [
    { name: 'Harrow Bay', x: 640, y: 214 },
    { name: 'Port Ainsley', x: 882, y: 338 },
    { name: 'Calder', x: 440, y: 300 },
    { name: 'Westmere', x: 190, y: 204 },
    { name: 'Marlow Heights', x: 394, y: 112 },
    { name: 'Linden Falls', x: 292, y: 400 },
    { name: 'Brindle', x: 128, y: 516 },
    { name: 'Ashgrove', x: 560, y: 520 },
    { name: 'Kestrel Point', x: 852, y: 530 }
  ];

  const D = (id, name, city, addr, x, y, brands) => ({ id, name, city, addr, x, y, brands, live: true });
  const DEALERS = [
    D(1, 'Quayside Jewellers', 'Harrow Bay', '12 Quay Street', 630, 204, ['Aurelle', 'Halvard', 'Veltaire']),
    D(2, 'Harrow & Finch', 'Harrow Bay', '3 Lantern Row', 654, 226, ['Corvane', 'Ostrel']),
    D(3, 'The Bay Watch Room', 'Harrow Bay', '88 Shore Road', 620, 234, ['Aurelle', 'Nordwin']),
    D(4, 'Ainsley Fine Jewellery', 'Port Ainsley', '41 Harbour Lane', 870, 330, ['Halvard', 'Veltaire', 'Ostrel']),
    D(5, 'Pier Nine Time', 'Port Ainsley', '9 Pier Street', 896, 350, ['Corvane']),
    D(6, 'Calder Time House', 'Calder', '220 King Street', 430, 290, ['Aurelle', 'Corvane', 'Halvard', 'Ostrel']),
    D(7, 'Mercer Goldsmiths', 'Calder', '17 Mercer Street', 454, 312, ['Veltaire', 'Nordwin']),
    D(8, 'Northgate Horology', 'Calder', '5 Northgate', 448, 280, ['Halvard', 'Nordwin']),
    D(9, 'Old Mill Jewellers', 'Calder', '61 Mill Road', 422, 314, ['Aurelle', 'Ostrel']),
    D(10, 'Station Square Watches', 'Calder', '2 Station Square', 466, 296, ['Corvane', 'Veltaire', 'Ostrel']),
    D(11, 'Westmere Watch Co.', 'Westmere', '4 Lakeview Road', 182, 194, ['Corvane', 'Veltaire']),
    D(12, 'Fenwick & Daughters', 'Westmere', '30 Church Street', 202, 214, ['Aurelle', 'Halvard']),
    D(13, 'Hollis Jewellers', 'Westmere', '7 Mill Lane', 170, 220, ['Nordwin', 'Ostrel']),
    D(14, 'Marlow Jewellers', 'Marlow Heights', '77 Ridge Avenue', 386, 104, ['Ostrel', 'Nordwin']),
    D(15, 'The Heights Atelier', 'Marlow Heights', '2 Summit Lane', 404, 124, ['Aurelle', 'Veltaire', 'Halvard']),
    D(16, 'Linden Falls Jewellers', 'Linden Falls', '19 Falls Road', 284, 392, ['Corvane', 'Halvard']),
    D(17, 'Rowan Time Merchants', 'Linden Falls', '8 Rowan Street', 302, 410, ['Veltaire']),
    D(18, 'Brindle Clockworks', 'Brindle', '52 Station Road', 126, 508, ['Ostrel', 'Nordwin', 'Corvane']),
    D(19, 'Ashgrove Fine Watches', 'Ashgrove', '140 Elm Street', 550, 512, ['Aurelle', 'Corvane', 'Veltaire']),
    D(20, 'Thorne Jewellers', 'Ashgrove', '6 Market Square', 572, 530, ['Halvard', 'Ostrel']),
    D(21, 'Kestrel Point Jewellers', 'Kestrel Point', '23 Cliff Road', 842, 522, ['Aurelle', 'Nordwin']),
    D(22, 'Lighthouse Time', 'Kestrel Point', '1 Beacon Way', 864, 540, ['Veltaire', 'Halvard', 'Corvane'])
  ];

  // Geography, drawn in the colours of a light basemap. Water and roads run past the sheet's edge,
  // so a tall or wide viewport never shows them stopping short.
  const GEO = {
    w: 1000, h: 640,
    lake: 'M520 -400L540 0C560 62 618 92 650 150C682 208 704 252 772 270C842 290 904 300 1000 302L1400 310V-400Z',
    pond: 'M112 150C112 128 150 118 186 122C222 126 240 140 236 158C232 176 198 182 162 180C128 178 112 170 112 150Z',
    island: 'M812 112C820 96 860 92 884 102C902 110 896 128 872 134C846 140 806 130 812 112Z',
    river: 'M664 170C610 214 528 232 478 272C430 312 376 336 312 366C252 394 150 430 0 452L-400 520',
    parks: [
      'M228 520C236 506 300 502 322 514C340 526 334 584 316 596C292 608 238 604 228 590C220 574 220 534 228 520Z',
      'M700 420C712 410 778 410 790 424C800 438 794 466 776 472C752 480 712 476 702 462C694 448 692 430 700 420Z',
      'M54 262C62 248 118 246 130 262C140 278 136 316 120 324C100 332 64 330 56 314C48 298 48 276 54 262Z',
      'M520 30C534 22 588 24 596 40C604 58 588 80 566 84C540 88 516 74 512 58C508 46 510 36 520 30Z'
    ],
    roads: [
      'M470 -300L498 0C516 72 578 122 608 182C646 252 716 302 800 316C880 330 940 336 1000 340L1400 350',
      'M-400 345L0 334C152 322 302 302 432 300C560 298 702 356 1000 424L1400 500',
      'M376 -300L382 0C390 150 420 248 432 300C446 400 518 500 560 640L600 940',
      'M-400 580L0 562C200 540 402 560 560 522C702 488 852 516 1000 560L1400 590',
      'M186 -300L182 0C176 120 192 300 162 420C142 500 150 580 140 640L136 940',
      'M640 214C700 330 800 440 852 530'
    ]
  };

  // A tiny observable store: the console writes, the locator and the phone listen.
  const listeners = [];
  const store = {
    dealers: DEALERS,
    get(id) { return DEALERS.find((d) => d.id === id); },
    update(id, patch) {
      const d = this.get(id);
      if (!d) return;
      Object.assign(d, patch);
      listeners.forEach((fn) => fn(d));
    },
    subscribe(fn) { listeners.push(fn); }
  };

  window.WD = { BRANDS, CITIES, GEO, store };
})();
