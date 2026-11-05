/* Device screens, charts and PRD sketches for the MyYogaTeacher showcase.
   Screen content follows src/redesign in metricsapptest4. All values are sample data. */
(function () {
  'use strict';

  const STATUS = '<div class="status"><span>9:41</span><svg width="66" height="14" viewBox="0 0 66 14" aria-hidden="true"><g fill="currentColor"><rect x="0" y="9" width="3" height="4" rx="1"/><rect x="5" y="6" width="3" height="7" rx="1"/><rect x="10" y="3" width="3" height="10" rx="1"/><rect x="15" y="0" width="3" height="13" rx="1"/><path d="M26 3.2c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 26 1.3c-2.8 0-5.3 1.1-7.2 3l1.2 1.3a8.6 8.6 0 0 1 6-2.4Zm0 3.7c1.3 0 2.5.5 3.4 1.4l1.2-1.3A6.6 6.6 0 0 0 26 5a6.6 6.6 0 0 0-4.6 1.9l1.2 1.3c.9-.9 2.1-1.4 3.4-1.4Zm0 3.6-2 2.1 2 .4 2-.4-2-2.1Z" transform="translate(5)"/><rect x="42" y="1" width="20" height="11" rx="3" fill="none" stroke="currentColor" opacity=".5"/><rect x="44" y="3" width="16" height="7" rx="1.5"/><rect x="63" y="4.5" width="1.5" height="4" rx=".7" opacity=".5"/></g></svg></div>';

  const icon = {
    home: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z"/></svg>',
    classes: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="3" y="6" width="13" height="12" rx="3"/><path d="m16 11 5-3v8l-5-3z"/></svg>',
    health: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-8-4.6-8-10.6A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.8C20 15.4 12 20 12 20Z"/><path d="M7 12h3l1.4-2.4L13.6 14l1.2-2H17"/></svg>',
    more: '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    back: '<svg width="11" height="18" viewBox="0 0 11 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2 2 9l7 7"/></svg>'
  };

  const tabs = (on) => '<div class="ui-tabs">' + [['home', 'Home'], ['classes', 'Classes'], ['health', 'My Health'], ['more', 'More']]
    .map(([k, l]) => `<span class="${k === on ? 'on' : ''}">${icon[k]}${l}</span>`).join('') + '</div>';

  const bar = (title) => `<div class="ui-bar"><span class="ui-back">${icon.back}</span><h4>${title}</h4><span style="min-width:56px"></span></div>`;

  // A column chart: 4px rounded data end, square at the baseline, and air between columns.
  function columns(values, opts) {
    const o = Object.assign({ w: 330, h: 112, max: Math.max.apply(null, values), hi: () => false, color: '#EE731B', rest: '#D9D2CC', ticks: [], labels: [] }, opts);
    const left = o.ticks.length ? 26 : 0, bottom = o.labels.length ? 16 : 0;
    const plotW = o.w - left, plotH = o.h - bottom - 2;
    const band = plotW / values.length, thick = Math.min(band * .62, 24);
    let s = `<svg class="ui-chart" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true">`;
    o.ticks.forEach((t) => {
      const y = 2 + plotH - plotH * t / o.max;
      s += `<line x1="${left}" x2="${o.w}" y1="${y}" y2="${y}" stroke="#F0EBE6"/><text x="0" y="${y + 3.5}">${t >= 1000 ? (t / 1000) + 'k' : t}</text>`;
    });
    values.forEach((v, i) => {
      const hh = Math.max(2, plotH * v / o.max), x = left + band * i + (band - thick) / 2, y = 2 + plotH - hh, r = Math.min(4, hh);
      s += `<path d="M${x} ${y + hh}V${y + r}Q${x} ${y} ${x + r} ${y}H${x + thick - r}Q${x + thick} ${y} ${x + thick} ${y + r}V${y + hh}Z" fill="${o.hi(i) ? o.color : o.rest}"/>`;
    });
    o.labels.forEach(([i, t]) => { s += `<text x="${left + band * i + band / 2}" y="${o.h - 3}" text-anchor="middle">${t}</text>`; });
    return s + '</svg>';
  }

  // Heart rate and HRV ranges, drawn as floating bars between each hour's low and high.
  function ranges(pairs, opts) {
    const o = Object.assign({ w: 330, h: 104, min: 0, max: 100, color: '#EE731B', ticks: [], labels: [] }, opts);
    const left = 26, bottom = 16, plotW = o.w - left, plotH = o.h - bottom - 2;
    const y = (v) => 2 + plotH - plotH * (v - o.min) / (o.max - o.min);
    const band = plotW / pairs.length, thick = Math.min(band * .55, 9);
    let s = `<svg class="ui-chart" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true">`;
    o.ticks.forEach((t) => { s += `<line x1="${left}" x2="${o.w}" y1="${y(t)}" y2="${y(t)}" stroke="#F0EBE6"/><text x="0" y="${y(t) + 3.5}">${t}</text>`; });
    pairs.forEach((p, i) => { s += `<rect x="${left + band * i + (band - thick) / 2}" y="${y(p[1])}" width="${thick}" height="${Math.max(3, y(p[0]) - y(p[1]))}" rx="${Math.min(4, thick / 2)}" fill="${o.color}"/>`; });
    o.labels.forEach(([i, t]) => { s += `<text x="${left + band * i + band / 2}" y="${o.h - 3}" text-anchor="middle">${t}</text>`; });
    return s + '</svg>';
  }

  const ring = (size, stroke, frac, track, color) => {
    const r = (size - stroke) / 2, c = 2 * Math.PI * r;
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${c * frac} ${c}"/></svg>`;
  };

  const hrPairs = [[52, 60], [51, 58], [50, 57], [50, 56], [51, 59], [53, 62], [58, 74], [66, 122], [62, 96], [64, 86], [66, 90], [68, 92], [70, 94], [66, 88], [64, 84], [66, 88], [68, 104], [70, 110], [68, 92], [64, 84], [62, 80], [58, 72], [55, 66], [53, 62]];

  const SCREENS = {
    home() {
      return STATUS + `<div class="ui">
        <div class="ui-bar"><img class="ui-logo" src="/myt/assets/myt-logo.svg" alt=""><span class="ui-avatar"></span></div>
        <div class="ui-banner"><em>New</em><span>Watch how to get started in 2 minutes</span></div>
        <div class="ui-h">Upcoming sessions</div>
        <div class="ui-card ui-tint" style="text-align:center;padding:18px 14px"><b style="font-weight:600;font-size:15px;color:#1F2937">No sessions booked yet</b><p style="font-size:13px;color:#6B7280;margin:3px 0 12px">Your next class is one tap away.</p><span class="ui-btn ui-btn-ghost">Book a Class</span></div>
        <div class="ui-h">My Activity <a>See all</a></div>
        <div class="ui-card ui-wear">
          <div class="ui-mini-watch"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#EE731B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-8-4.6-8-10.6A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.8C20 15.4 12 20 12 20Z"/></svg></div>
          <h5>Connect your wearable</h5>
          <p>Sync our app with your smartwatch to track your sessions and health.</p>
          <span class="ui-btn">Sync your Device</span>
        </div>
      </div>` + tabs('home');
    },
    activity() {
      const days = [['Mon', 0, ''], ['Tue', 1, 'book'], ['Wed', 2, 'done'], ['Thu', 0, ''], ['Fri', 2, 'done today'], ['Sat', 0, ''], ['Sun', 1, 'book']];
      return STATUS + `<div class="ui">${bar('My Activity')}
        <div class="ui-seg"><span>Daily</span><span class="on">Weekly</span><span>Monthly</span></div>
        <div class="ui-card">
          <div class="ui-week">${days.map(([d, h, c]) => `<div class="ui-day ${c}">${d}<b>${h ? h + 'h' : '–'}</b></div>`).join('')}</div>
          <div class="ui-legend"><span><i style="background:#30CA77"></i>Completed</span><span><i style="background:#EE731B"></i>Booked</span><span><i style="background:#D9D2CC"></i>No booking</span></div>
          <div class="ui-stats"><div class="ui-stat"><b>6h</b>Booked</div><div class="ui-stat"><b>4h</b>Completed</div><div class="ui-stat"><b>2h</b>Upcoming</div></div>
        </div>
        <div class="ui-h">This Week's Goal</div>
        <div class="ui-card ui-tint ui-goal"><div class="ui-ring">${ring(66, 7, 1, '#FFE4D0', '#EE731B')}<span>5/4</span></div><div><h5>Goal Exceeded</h5><p>Outstanding! You're crushing it this week. Keep the streak alive.</p></div></div>
        <div class="ui-h">Activity Overview</div>
        <div class="ui-card"><div class="ui-row"><span>1-on-1 sessions finished</span><b>1</b></div><div class="ui-row"><span>Group classes finished</span><b>1</b></div><div class="ui-row"><span>No-shows</span><b>1</b></div></div>
        <div class="ui-h">Health Trends <a>See all</a></div>
        <div class="ui-small"><div>Steps<b>7,200</b></div><div>Heart rate<b>73 <small>bpm</small></b></div><div>Sleep<b>7.5 <small>hrs</small></b></div></div>
      </div>` + tabs('health');
    },
    trends() {
      return STATUS + `<div class="ui">${bar('Health Trends')}
        <p class="ui-sub" style="text-align:center">Last sync at 5:00 PM, 12 Dec 25</p>
        <div class="ui-small"><div>Steps<b>7,200</b></div><div>Heart rate<b>73 <small>bpm</small></b></div><div>SpO₂<b>96<small>%</small></b></div></div>
        <div class="ui-card" style="margin-top:10px"><div class="ui-metric-top"><span>Calories Burnt</span><span class="ui-badge">GOOD</span></div><div class="ui-metric-val">1,123 <small>kcal</small></div>
        ${columns([52, 186, 58, 76, 55, 52, 66, 61, 58, 72, 80, 86], { hi: (i) => i === 1, h: 112, max: 200, ticks: [0, 100, 200], labels: [[0, '6a'], [3, '9a'], [6, '12p'], [9, '3p'], [11, '5p']] })}</div>
        <div class="ui-card"><div class="ui-metric-top"><span>Heart Rate Variability</span><span class="ui-badge">GOOD</span></div><div class="ui-metric-val">45 <small>ms</small></div>
        ${ranges([[32, 54], [28, 50], [30, 56], [26, 48], [24, 44], [28, 52], [34, 60], [30, 54], [28, 50], [32, 58], [30, 52], [34, 58]], { h: 92, min: 20, max: 60, ticks: [20, 40, 60], labels: [[0, '6a'], [3, '9a'], [6, '12p'], [9, '3p'], [11, '5p']] })}</div>
        <div class="ui-card" style="padding:12px 14px"><div class="ui-metric-top"><span>Sleep</span><span class="ui-badge">GOOD</span></div><div class="ui-metric-val" style="margin:0 0 2px;font-size:22px">7.5 <small>hrs</small></div><div class="ui-seg-bar" style="height:8px;margin:6px 0 0"><i style="width:20%;background:#2F86C9;padding:0"></i><i style="width:45%;background:#CC4B11;padding:0"></i><i style="width:35%;background:#7A4FD0;padding:0"></i></div></div>
      </div>` + tabs('health');
    },
    sleep() {
      return STATUS + `<div class="ui">${bar('Health Trends')}
        <div class="ui-card"><div class="ui-metric-top"><span>Sleep</span><span class="ui-badge">GOOD</span></div><div class="ui-metric-val">7.5 <small>hrs</small></div>
          <div class="ui-seg-bar" role="img" aria-label="Light 20 percent, deep 45 percent, REM 35 percent">
            <i style="width:20%;background:#2F86C9">20%</i><i style="width:45%;background:#CC4B11">45%</i><i style="width:35%;background:#7A4FD0">35%</i></div>
          <div class="ui-keys"><span><i style="background:#2F86C9"></i>Light</span><span><i style="background:#CC4B11"></i>Deep</span><span><i style="background:#7A4FD0"></i>REM</span></div>
          <div class="ui-row" style="margin-top:10px;border-top:1px solid #F2EDE9"><span>Fell asleep</span><b>11:00 PM</b></div><div class="ui-row"><span>Woke up</span><b>7:00 AM</b></div></div>
        <div class="ui-card"><div class="ui-metric-top"><span>Resting Heart Rate</span><span class="ui-badge">GOOD</span></div><div class="ui-metric-val">55 – 88 <small>bpm</small></div>
          ${ranges(hrPairs.filter((_, i) => i % 2 === 0), { h: 92, min: 40, max: 130, ticks: [40, 85, 130], labels: [[0, '12a'], [3, '6a'], [6, '12p'], [9, '6p']] })}</div>
        <div class="ui-card"><div class="ui-metric-top"><span>Stress</span><span class="ui-badge mod">MODERATE</span></div><div class="ui-metric-val">38 <small>%</small></div>
          ${columns([10, 18, 14, 12, 20, 16, 22, 18, 16, 24, 20, 14], { h: 66, max: 28, hi: () => true, color: '#5AB0CC' })}</div>
      </div>` + tabs('health');
    },
    session() {
      return STATUS + `<div class="ui">${bar('Session Details')}
        <div class="ui-card ui-tint"><div class="ui-metric-top"><span>Morning Vinyasa, 7:00 AM</span><span class="ui-badge">FINISHED</span></div>
          <div class="ui-metric-val" style="margin:8px 0 2px">186 <small>kcal during yoga</small></div>
          <div class="ui-seg-bar" role="img" aria-label="186 kilocalories during yoga, 937 during the rest of the day">
            <i style="width:17%;background:#CC4B11">17%</i><i style="width:83%;background:#CFC6BE;color:#2A1C33">Rest of day, 83%</i></div>
          <div class="ui-keys"><span><i style="background:#CC4B11"></i>During yoga, 186</span><span><i style="background:#CFC6BE"></i>Rest of day, 937</span></div></div>
        <div class="ui-card"><div class="ui-metric-top"><span>Heart rate in class</span></div><div class="ui-metric-val">122 <small>bpm peak</small></div>
          ${columns([78, 86, 94, 104, 112, 122, 118, 108, 96, 88, 76, 70], { h: 100, max: 140, hi: () => true, ticks: [0, 70, 140], labels: [[0, '0m'], [4, '20m'], [8, '40m'], [11, '60m']] })}</div>
        <div class="ui-h">Know more about your sessions</div>
        <div class="ui-card"><div class="ui-row"><span>This week</span><b>5 of 4 sessions</b></div><div class="ui-row"><span>Time on the mat</span><b>4h</b></div></div>
      </div>` + tabs('health');
    },
    scrub() {
      return STATUS + `<div class="ui" style="padding-top:2px">${'<div class="ui-bar"><span class="ui-back">' + icon.back + '</span><h4>Health Trends</h4><span style="min-width:56px"></span></div>'}
        <div class="scrub-tabs" id="scrubTabs" role="group" aria-label="Choose a metric"></div>
        <div class="scrub-stat" id="scrubStat" aria-live="off"></div>
        <div class="scrub-chart" id="scrubChart" tabindex="0" role="slider" aria-orientation="horizontal"></div>
        <p class="scrub-note" id="scrubNote"></p>
        <div class="scrub-table" id="scrubTable"></div>
      </div>`;
    }
  };

  /* ---------- Device frames ---------- */
  function phone(name, label) {
    const dark = name === 'scrub';
    return `<div class="phone"><div class="screen ${dark ? 'dark-ui' : ''}" ${dark ? '' : 'aria-hidden="true"'}><div class="island"></div>${SCREENS[name]()}<div class="home-bar"></div></div></div>`;
  }

  /* ---------- Hand-drawn PRD sketches ---------- */
  function seeded(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

  function Sketch(seed) {
    const rand = seeded(seed || 7);
    const j = (a) => (rand() - .5) * 2 * a;
    const self = {
      // A slightly bowed pencil stroke between two points.
      line(x1, y1, x2, y2, wobble) {
        const a = wobble === undefined ? 2.2 : wobble, len = Math.hypot(x2 - x1, y2 - y1), bow = Math.min(a * 1.6, len * .03);
        const mx = (x1 + x2) / 2 + j(bow), my = (y1 + y2) / 2 + j(bow);
        return `M${(x1 + j(a * .4)).toFixed(1)} ${(y1 + j(a * .4)).toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${(x2 + j(a * .4)).toFixed(1)} ${(y2 + j(a * .4)).toFixed(1)}`;
      },
      rect(x, y, w, h) { return [self.line(x, y, x + w, y), self.line(x + w, y, x + w, y + h), self.line(x + w, y + h, x, y + h), self.line(x, y + h, x, y)].join(''); },
      arrow(x1, y1, x2, y2) {
        const ang = Math.atan2(y2 - y1, x2 - x1), s = 11;
        return self.line(x1, y1, x2, y2, 1.4) + self.line(x2, y2, x2 - s * Math.cos(ang - .45), y2 - s * Math.sin(ang - .45), .4) + self.line(x2, y2, x2 - s * Math.cos(ang + .45), y2 - s * Math.sin(ang + .45), .4);
      },
      poly(points) { return points.slice(1).map((p, i) => self.line(points[i][0], points[i][1], p[0], p[1], 1)).join(''); },
      scribble(x, y, w, rows, gap) {
        let d = '';
        for (let r = 0; r < rows; r++) d += self.line(x, y + r * gap, x + w * (r === rows - 1 ? .62 : 1), y + r * gap, .9);
        return d;
      }
    };
    return self;
  }

  const draw = (d, cls) => `<path class="ink draw ${cls || ''}" pathLength="1" d="${d}"/>`;
  const label = (x, y, t, cls, anchor) => `<text class="${cls || 'hand'} fade" x="${x}" y="${y}" text-anchor="${anchor || 'middle'}">${t}</text>`;

  function flowArt(narrow) {
    const k = Sketch(11);
    const node = (x, y, w, h, t, sub, hot) => (hot ? `<rect class="fill-wash fade" x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/>` : '') + draw(k.rect(x, y, w, h), hot ? 'ink-hot' : '') + label(x + w / 2, y + (sub ? h / 2 - 1 : h / 2 + 7), t) + (sub ? label(x + w / 2, y + h / 2 + 18, sub, 'hand-sm') : '');
    if (narrow) {
      const W = 330, h = 50, x = 75, w = 180, ys = [8, 88, 168, 248, 328, 408];
      let s = `<svg viewBox="0 0 ${W} 468" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`;
      s += node(x, ys[0], w, h, 'Apple Watch');
      s += node(x, ys[1], w, h, 'Apple Health');
      s += node(x, ys[2], w, h, 'Our app', null, true);
      s += node(x, ys[3], w, h, 'Saved on phone', null, true);
      s += node(x, ys[4], w, h, 'Sync when online');
      s += node(x, ys[5], w, h, 'Server + graphs');
      ys.slice(0, -1).forEach((y) => { s += draw(k.arrow(165, y + h + 2, 165, y + 78), y === ys[1] ? 'ink-hot' : ''); });
      s += label(263, ys[1] + h + 21, 'new data?', 'hand-hot', 'start') + label(263, ys[1] + h + 38, 'wake app', 'hand-hot', 'start');
      s += label(66, ys[3] + h + 21, 'no signal?', 'hand-hot', 'end') + label(66, ys[3] + h + 38, 'keep it', 'hand-hot', 'end');
      s += label(263, ys[4] + h + 21, 'twice?', 'hand-hot', 'start') + label(263, ys[4] + h + 38, 'keep one', 'hand-hot', 'start');
      return s + '</svg>';
    }
    let s = '<svg viewBox="0 0 860 430" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
    s += node(16, 66, 170, 80, 'Apple Watch', 'heart rate, HRV, sleep');
    s += node(268, 66, 170, 80, 'Apple Health', 'the source of truth');
    s += node(520, 66, 170, 80, 'Our app', 'reads what is new', true);
    s += node(520, 266, 170, 80, 'Saved on phone', 'first, always', true);
    s += node(268, 266, 170, 80, 'Sync', 'batches, with retries');
    s += node(16, 266, 170, 80, 'Server', 'time-series store');
    s += draw(k.arrow(190, 106, 262, 106));
    s += draw(k.arrow(442, 106, 514, 106), 'ink-hot');
    s += draw(k.arrow(605, 150, 605, 260));
    s += draw(k.arrow(514, 306, 444, 306));
    s += draw(k.arrow(262, 306, 192, 306));
    s += draw(k.arrow(694, 106, 770, 106)) + draw(k.rect(774, 72, 74, 66));
    s += draw(k.poly([[782, 124], [796, 104], [810, 114], [826, 88], [840, 96]]), 'ink-hot');
    s += label(811, 62, 'graphs');
    s += label(478, 92, 'new data?', 'hand-hot') + label(478, 56, 'wakes the app', 'hand-sm');
    s += label(479, 376, 'no signal?', 'hand-hot') + label(479, 397, 'keep it, send later', 'hand-sm');
    s += label(227, 376, 'same reading', 'hand-hot') + label(227, 397, 'twice? keep one', 'hand-sm');
    s += draw(k.line(612, 200, 668, 200, 1), 'ink-soft') + label(674, 206, 'no waiting on the network', 'hand-sm', 'start');
    return s + '</svg>';
  }

  function graphArt(narrow) {
    const k = Sketch(23);
    const bars = (x, y, w, h, vals) => vals.map((v, i) => { const bw = w / vals.length; return draw(k.line(x + bw * i + bw / 2, y + h - h * v[0], x + bw * i + bw / 2, y + h - h * v[1], .5), 'ink-hot'); }).join('');
    const box = (x, y, w, h, t) => draw(k.rect(x, y, w, h), 'ink-soft') + label(x + 8, y - 8, t, 'hand', 'start');
    const hr = [[.2, .4], [.15, .35], [.3, .55], [.5, .95], [.35, .7], [.3, .6], [.35, .65], [.25, .5]];
    if (narrow) {
      let s = '<svg viewBox="0 0 330 468" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
      s += box(10, 30, 310, 112, 'Heart rate: low to high') + bars(20, 42, 290, 90, hr);
      s += box(10, 182, 310, 96, 'HRV vs your own 28 days');
      s += draw(k.line(20, 240, 310, 236, 1), 'ink-soft') + draw(k.poly([[20, 256], [70, 232], [120, 244], [170, 210], [220, 222], [270, 200], [310, 212]]), 'ink-hot');
      s += box(10, 318, 310, 54, 'Sleep: one bar, three stages');
      s += draw(k.line(120, 332, 120, 362, .4)) + draw(k.line(218, 332, 218, 362, .4));
      s += label(165, 412, 'press + hold', 'hand-hot') + label(165, 436, 'read the exact value, feel a tick', 'hand-sm');
      return s + '</svg>';
    }
    let s = '<svg viewBox="0 0 860 430" preserveAspectRatio="xMidYMid meet" aria-hidden="true">';
    s += box(14, 42, 400, 170, 'Heart rate: each hour, low to high');
    s += bars(26, 54, 376, 146, [[.2, .36], [.16, .3], [.14, .3], [.28, .5], [.5, .96], [.4, .7], [.34, .6], [.36, .64], [.3, .56], [.4, .72], [.24, .44], [.2, .34]]);
    s += draw(k.line(214, 50, 214, 204, .6)) + `<circle class="fill-hot fade" cx="214" cy="84" r="6"/>`;
    s += draw(k.rect(226, 58, 96, 44), 'ink-hot') + label(274, 86, '122 bpm', 'hand-hot');
    s += label(214, 240, 'press + hold', 'hand-hot') + label(214, 262, 'read the exact value, feel a tick', 'hand-sm');
    s += box(456, 42, 390, 170, 'HRV vs your own last 28 days');
    s += draw(k.line(468, 132, 834, 126, 1), 'ink-soft') + label(838, 118, 'your normal', 'hand-sm', 'end');
    s += draw(k.poly([[468, 170], [530, 118], [590, 148], [650, 92], [710, 118], [770, 84], [830, 102]]), 'ink-hot');
    s += box(14, 322, 400, 76, 'Sleep: one bar, three stages');
    s += draw(k.line(102, 336, 102, 386, .4)) + draw(k.line(278, 336, 278, 386, .4));
    s += label(58, 368, 'light', 'hand-sm') + label(190, 368, 'deep', 'hand-sm') + label(346, 368, 'REM', 'hand-sm');
    s += box(456, 322, 390, 76, 'Calories: yoga vs rest of day');
    s += `<rect class="fill-hot fade" x="468" y="340" width="70" height="42" rx="5"/>` + draw(k.line(548, 336, 548, 386, .4)) + label(503, 367, '17%', 'hand-sm') + label(696, 368, 'the rest of the day', 'hand-sm');
    return s + '</svg>';
  }

  function wireframe() {
    const k = Sketch(37), W = 390, H = 844;
    let s = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%">`;
    s += draw(k.rect(16, 62, 358, 40), 'ink-soft') + label(195, 90, 'My Activity');
    s += draw(k.rect(16, 116, 358, 36), 'ink-soft') + draw(k.line(135, 118, 135, 150, .4), 'ink-soft') + draw(k.line(254, 118, 254, 150, .4), 'ink-soft') + label(76, 141, 'daily', 'hand-sm') + `<rect class="fill-wash fade" x="138" y="120" width="114" height="28"/>` + label(195, 141, 'weekly', 'hand-sm') + label(314, 141, 'monthly', 'hand-sm');
    s += draw(k.rect(16, 166, 358, 200));
    for (let i = 0; i < 7; i++) { s += draw(k.rect(28 + i * 48.5, 186, 40, 52), i === 4 ? 'ink-hot' : 'ink-soft'); }
    s += label(195, 272, 'week: booked / done / none', 'hand-sm');
    for (let i = 0; i < 3; i++) { s += draw(k.line(36 + i * 116, 310, 110 + i * 116, 310, .8)) + label(72 + i * 116, 340, ['booked', 'done', 'next'][i], 'hand-sm'); }
    s += label(40, 402, 'Goal', 'hand', 'start');
    s += draw(k.rect(16, 412, 358, 104));
    s += `<circle class="ink draw" pathLength="1" cx="76" cy="464" r="36"/>` + label(76, 472, '5/4', 'hand-hot');
    s += draw(k.scribble(136, 442, 210, 3, 22), 'ink-soft');
    s += label(40, 554, 'Health trends', 'hand', 'start');
    s += draw(k.rect(16, 566, 358, 170));
    s += draw(k.poly([[34, 712], [90, 672], [150, 690], [210, 626], [270, 656], [352, 604]]), 'ink-hot');
    s += draw(k.line(34, 720, 352, 720, .8), 'ink-soft') + label(350, 596, 'hold = value', 'hand-hot', 'end');
    return s + '</svg>';
  }

  function paper(title, sub, art, tag, meta) {
    const row = meta ? `<dl class="paper-meta">${meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '';
    return `<article class="paper"><header class="paper-top"><div><h3>${title}</h3><p>${sub}</p></div><span class="paper-tag">${tag}</span></header>${row}<div class="paper-art">${art}</div></article>`;
  }

  function buildDoc(narrow, fitPhone) {
    const third = narrow
      ? '<div class="ui-compare" id="uiCompare" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"></div>'
      : '<div class="ui-compare" id="uiCompare" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:32px"></div>';
    return paper('PRD: My Activity &amp; Health', 'Goal: connect a smartwatch and see the impact of every yoga session.', flowArt(narrow), 'Draft', narrow ? null : [['Who', 'Students with a smartwatch'], ['First version', 'Heart rate, HRV, SpO₂, sleep, steps, calories'], ['Must hold up', 'Patchy networks, without losing a reading']])
      + paper('Showing the graphs', 'Every reading stays readable at a glance, and exact on touch.', graphArt(narrow), 'Page 2')
      + paper('Rough UI', 'A wireframe, so everyone could picture it before it was built.', third, 'Page 3');
  }

  window.MYT = { phone, buildDoc, wireframe, SCREENS, hrPairs };
})();
