/* Bike tab: how muddy is Ben Shemen for a ride before work? A percentage, not yes/no (owner, 2026-12-20).
 *
 * Mud % comes from modelled soil moisture of the top 3 cm (Open-Meteo, average of the 0-1 cm and 1-3 cm layers,
 * m³/m³), scaled between two values measured for this spot in the ERA5 reanalysis, Oct 2025 - Dec 2026:
 *   DRY_SM = 0.20  summer floor (Jun-Sep 2026 stayed at 0.18-0.22): 0% mud
 *   WET_SM = 0.50  saturated after big winter storms (peaks 0.50-0.53): 100% mud
 * So 0% happens only in summer-dry ground, and after rain the number falls slowly day by day, as clay does.
 * Bands: under 20 dry, 20-40 tacky (good riding), 40-60 soft (muddy patches), 60-80 muddy, 80+ soaked.
 * The "your limit" setting moves where Go / Maybe / No sit. Tune it with the owner's trail reports. */
(function () {
  const { parse, dayLabel, today, esc, ago, settings, saveSettings, tip } = DP.util;
  const DRY_SM = 0.20, WET_SM = 0.50;
  const LIMIT = { careful: 30, normal: 40, relaxed: 50 }; // Go below this %, Maybe up to +20, then No
  const BANDS = [[20, 'Dry'], [40, 'Tacky'], [60, 'Soft'], [80, 'Muddy'], [101, 'Soaked']];
  const STATUS = {
    go: { icon: '✅', label: 'Go', cls: 'good' },
    maybe: { icon: '⚠️', label: 'Maybe', cls: 'warn' },
    no: { icon: '⛔', label: 'Too wet', cls: 'bad' },
    rain: { icon: '🌧️', label: 'Raining', cls: 'bad' },
  };
  const BAND_TEXT = {
    Dry: 'Dry and dusty, summer-like.',
    Tacky: 'Damp below a dry top: the best grip.',
    Soft: 'Rideable, with soft and muddy patches in the shade and low spots.',
    Muddy: 'Muddy: tyres clog and you will leave ruts.',
    Soaked: 'Soaked: puddles and deep mud.',
  };

  function mudPct(h, i) {
    const a = h.soil_moisture_0_to_1cm[i], b = h.soil_moisture_1_to_3cm[i];
    const sm = a == null ? b : b == null ? a : (a + b) / 2;
    if (sm == null) return null;
    return Math.max(0, Math.min(100, Math.round(((sm - DRY_SM) / (WET_SM - DRY_SM)) * 100)));
  }
  function band(p) { return BANDS.find((b) => p < b[0])[1]; }
  function statusAt(h, i, lim) {
    if ((h.precipitation[i] || 0) >= 0.3 || (h.precipitation_probability[i] || 0) >= 60) return 'rain';
    const p = mudPct(h, i);
    if (p == null) return 'maybe';
    return p < lim ? 'go' : p < lim + 20 ? 'maybe' : 'no';
  }

  function lastRain(data, uptoDay) {
    const d = data.daily;
    for (let i = d.time.length - 1; i >= 0; i--) {
      if (d.time[i] > uptoDay) continue;
      if ((d.precipitation_sum[i] || 0) >= 1) {
        const since = d.time.filter((t, j) => j > i && t < uptoDay);
        const sunny = since.filter((t) => d.sunshine_duration[d.time.indexOf(t)] >= 6 * 3600).length;
        return { day: d.time[i], mm: d.precipitation_sum[i], dryDays: since.length, sunny };
      }
    }
    return null;
  }

  function render(root, res) {
    const s = settings();
    const lim = LIMIT[s.limit] || LIMIT.normal;
    const data = res.data;
    const h = data.hourly;
    const now = new Date();
    const t0 = today();
    const rideHH = String(s.rideHour).padStart(2, '0') + ':00';
    const mornings = h.time.map((t, i) => ({ t, i })).filter((x) => x.t.endsWith('T' + rideHH) && x.t.slice(0, 10) >= t0 && mudPct(h, x.i) != null);
    let next = mornings[0];
    if (next && next.t.slice(0, 10) === t0 && now.getHours() >= s.rideHour + 2) next = mornings[1];
    if (!next) { root.innerHTML = '<p class="muted">No forecast yet.</p>'; return; }
    const pct = mudPct(h, next.i);
    const stKey = statusAt(h, next.i, lim);
    const st = STATUS[stKey];
    const b = band(pct);
    const lr = lastRain(data, next.t.slice(0, 10));
    const isToday = next.t.slice(0, 10) === t0;

    let nextGo = '';
    if (stKey !== 'go') {
      const g = mornings.find((x) => x.i > next.i && statusAt(h, x.i, lim) === 'go');
      nextGo = g ? '<p class="next-go">First morning under ' + lim + '%: <b>' + dayLabel(g.t) + '</b> (' + mudPct(h, g.i) + '%)</p>' : '<p class="next-go muted">No morning under ' + lim + '% in the next 7 days.</p>';
    }
    const rainLine = lr
      ? 'Last rain: <b>' + dayLabel(lr.day) + '</b>, ' + lr.mm.toFixed(1) + ' mm. ' +
        (lr.dryDays === 0 ? 'No dry day since.' : '<b>' + lr.dryDays + '</b> dry day' + (lr.dryDays > 1 ? 's' : '') + ' since (' + lr.sunny + ' sunny).')
      : 'No rain in the last 3 weeks.';

    root.innerHTML =
      '<section class="card verdict ' + st.cls + '">' +
        '<div class="when">' + (isToday ? 'This morning' : 'Tomorrow morning') + ' · ' + dayLabel(next.t) + ' · ' + rideHH + ' · ' + Math.round(h.temperature_2m[next.i]) + '°C</div>' +
        '<div class="big">' + pct + '% mud <span class="sub">' + b + '</span></div>' +
        '<p><span class="ic">' + st.icon + '</span> <b>' + st.label + '</b> · ' + (stKey === 'rain' ? 'Rain is likely at ride time.' : BAND_TEXT[b]) + '</p>' +
        '<p>' + rainLine + '</p>' +
        '<div class="gauge" aria-hidden="true"><span style="width:' + pct + '%"></span>' + [20, 40, 60, 80].map((v) => '<i style="left:' + v + '%"></i>').join('') + '</div>' +
        '<div class="gauge-legend five"><span>dry</span><span>tacky</span><span>soft</span><span>muddy</span><span>soaked</span></div>' +
        nextGo +
      '</section>' +
      '<section class="card"><h2>Next 7 mornings at ' + rideHH + '</h2><div class="strip">' +
        mornings.slice(0, 7).map((x) => {
          const k2 = statusAt(h, x.i, lim), s2 = STATUS[k2], p2 = mudPct(h, x.i);
          return '<div class="day ' + s2.cls + '"><div class="d">' + dayLabel(x.t).split(' ').slice(0, 2).join('<br>') + '</div><div class="pct">' + p2 + '%</div>' +
            '<div class="l">' + (k2 === 'rain' ? 'Rain' : band(p2)) + '</div><div class="small muted">' + Math.round(h.temperature_2m[x.i]) + '° · ' + (h.precipitation_probability[x.i] || 0) + '% rain</div></div>';
        }).join('') +
      '</div></section>' +
      '<section class="card"><h2>Mud, last 3 weeks and the week ahead</h2><p class="small muted">Mud % at ' + rideHH + ' each day. Dashed: forecast. Green and yellow bands: Go and Maybe at your limit. Tap the chart.</p><div class="chart" id="mud-chart"></div></section>' +
      '<section class="card"><h2>Rain, day by day</h2><p class="small muted">Lighter bars are the forecast. Tap a bar.</p><div class="chart" id="rain-chart"></div>' +
        '<details class="table-view"><summary>Table</summary><div id="rain-table"></div></details></section>' +
      '<section class="card"><h2>Settings</h2>' +
        '<label class="row">Ride time <select id="ride-hour">' + [5, 6, 7, 8].map((v) => '<option value="' + v + '"' + (v === s.rideHour ? ' selected' : '') + '>0' + v + ':00</option>').join('') + '</select></label>' +
        '<label class="row">Your limit <select id="limit">' + Object.keys(LIMIT).map((v) => '<option value="' + v + '"' + (v === (s.limit in LIMIT ? s.limit : 'normal') ? ' selected' : '') + '>' + v + ' (Go under ' + LIMIT[v] + '%)</option>').join('') + '</select></label>' +
        '<p class="small muted">If you find mud on a Go day, choose "careful". If it was fine on a Maybe day, choose "relaxed".</p>' +
        '<details><summary>How the mud % works</summary><p class="small">It is the moisture of the top 3 cm of soil, from the Open-Meteo model for ' + esc(DP.weather.PLACES.forest.name) + '. ' +
        '0% is the summer-dry soil there (measured June to September), 100% is the soil soaked by the big winter storms. Rain pushes it up at once; it then falls a few % a day as the clay dries, faster in sun and wind. ' +
        'Ben Shemen is clay-rich soil, which stays slick for days after rain. A rule riders use: if your tyres leave ruts, it is too wet. A model, not a trail report.</p></details>' +
      '</section>';

    drawMud(root.querySelector('#mud-chart'), h, rideHH, t0, lim);
    drawRain(root.querySelector('#rain-chart'), data, t0);
    root.querySelector('#rain-table').innerHTML = '<table><thead><tr><th>Day</th><th class="num">Rain</th><th class="num">Sun</th><th class="num">Mud at ' + rideHH + '</th></tr></thead><tbody>' +
      data.daily.time.map((t, i) => { const j = h.time.indexOf(t + 'T' + rideHH); const p = j < 0 ? null : mudPct(h, j);
        return '<tr><td>' + dayLabel(t) + (t > t0 ? ' <span class="muted">(forecast)</span>' : '') + '</td><td class="num">' + (data.daily.precipitation_sum[i] || 0).toFixed(1) + ' mm</td><td class="num">' + Math.round((data.daily.sunshine_duration[i] || 0) / 3600) + ' h</td><td class="num">' + (p == null ? '–' : p + '%') + '</td></tr>'; }).reverse().join('') + '</tbody></table>';
    root.querySelector('#ride-hour').onchange = (e) => { s.rideHour = +e.target.value; saveSettings(s); render(root, res); };
    root.querySelector('#limit').onchange = (e) => { s.limit = e.target.value; saveSettings(s); render(root, res); };
    document.getElementById('updated').textContent = 'Updated ' + ago(res.at) + (res.stale ? ' (offline copy)' : '') + '.';
  }

  function drawMud(box, h, rideHH, t0, lim) {
    const pts = h.time.map((t, i) => ({ t, i })).filter((x) => x.t.endsWith('T' + rideHH)).map((x) => ({ d: x.t.slice(0, 10), p: mudPct(h, x.i) })).filter((x) => x.p != null);
    const n = pts.length;
    if (!n) { box.innerHTML = ''; return; }
    const W = Math.max(300, box.clientWidth || 340), H = 160, L = 34, R = 8, B = 22, T = 8;
    const x = (i) => L + (W - L - R) * (n === 1 ? 0.5 : i / (n - 1));
    const y = (p) => T + (H - T - B) * (1 - p / 100);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Mud percent by day">';
    svg += '<rect class="zone good" x="' + L + '" width="' + (W - L - R) + '" y="' + y(lim) + '" height="' + (y(0) - y(lim)) + '"/>';
    svg += '<rect class="zone warn" x="' + L + '" width="' + (W - L - R) + '" y="' + y(Math.min(100, lim + 20)) + '" height="' + (y(lim) - y(Math.min(100, lim + 20))) + '"/>';
    for (const g of [0, 25, 50, 75, 100]) svg += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '%</text>';
    const ti = pts.findIndex((q) => q.d >= t0);
    const past = pts.slice(0, ti < 0 ? n : ti + 1), fut = ti < 0 ? [] : pts.slice(ti);
    const path = (arr, off) => arr.map((q, k) => (k ? 'L' : 'M') + x(off + k).toFixed(1) + ',' + y(q.p).toFixed(1)).join('');
    if (ti >= 0) svg += '<line class="today" x1="' + x(ti) + '" x2="' + x(ti) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
    svg += '<path class="mline" d="' + path(past, 0) + '"/>';
    if (fut.length > 1) svg += '<path class="mline fut" d="' + path(fut, ti) + '"/>';
    pts.forEach((q, k) => { const dt = parse(q.d); if (dt.getDay() === 0 || k === ti) svg += '<text class="ax' + (k === ti ? ' now' : '') + '" x="' + x(k) + '" y="' + (H - 6) + '" text-anchor="middle">' + (k === ti ? 'today' : dt.getDate() + '/' + (dt.getMonth() + 1)) + '</text>'; });
    svg += '<circle class="mdot" id="mdot" r="4" cx="0" cy="0" visibility="hidden"/><rect class="hit" x="' + L + '" y="' + T + '" width="' + (W - L - R) + '" height="' + (H - T - B) + '"/></svg>';
    box.innerHTML = svg;
    const svgEl = box.querySelector('svg'), dot = box.querySelector('#mdot');
    const move = (e) => {
      const pt = e.touches ? e.touches[0] : e;
      const r = svgEl.getBoundingClientRect();
      const vx = (pt.clientX - r.left) * (W / r.width);
      const k = Math.max(0, Math.min(n - 1, Math.round(((vx - L) / (W - L - R)) * (n - 1))));
      const q = pts[k];
      dot.setAttribute('cx', x(k)); dot.setAttribute('cy', y(q.p)); dot.setAttribute('visibility', 'visible');
      tip('<b>' + dayLabel(q.d) + '</b> ' + rideHH + (q.d > t0 ? ' (forecast)' : '') + '<br>' + q.p + '% mud · ' + band(q.p), r.left + x(k) * (r.width / W), r.top + y(q.p) * (r.height / H));
      if (e.type === 'click') e.stopPropagation();
    };
    const hit = box.querySelector('.hit');
    hit.addEventListener('mousemove', move); hit.addEventListener('click', move);
    hit.addEventListener('touchstart', move, { passive: true }); hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('mouseleave', () => { dot.setAttribute('visibility', 'hidden'); tip(null); });
  }

  function drawRain(box, data, t0) {
    const d = data.daily;
    const n = d.time.length;
    const W = Math.max(300, box.clientWidth || 340), H = 150, L = 34, B = 22, T = 8;
    const max = Math.max(4, ...d.precipitation_sum.map((v) => v || 0));
    const step = [1, 2, 5, 10, 20, 50].find((s) => max / s <= 4);
    const top = Math.ceil(max / step) * step;
    const bw = (W - L) / n;
    const y = (v) => T + (H - T - B) * (1 - v / top);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Daily rain in mm">';
    for (let g = 0; g <= top; g += step) {
      svg += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + (g ? '' : ' mm') + '</text>';
    }
    d.time.forEach((t, i) => {
      const v = d.precipitation_sum[i] || 0;
      const x = L + i * bw;
      const fut = t > t0;
      if (t === t0) svg += '<line class="today" x1="' + (x + bw / 2) + '" x2="' + (x + bw / 2) + '" y1="' + T + '" y2="' + (H - B) + '"/>';
      if (v > 0) {
        const hgt = Math.max(2, y(0) - y(v));
        svg += '<path class="bar' + (fut ? ' fut' : '') + '" d="' + roundTop(x + 1, y(0) - hgt, bw - 2, hgt) + '"/>';
      }
      svg += '<rect class="hit" x="' + x + '" y="' + T + '" width="' + bw + '" height="' + (H - T - B) + '" data-i="' + i + '"/>';
      const dt = parse(t);
      if (dt.getDay() === 0 || t === t0) svg += '<text class="ax' + (t === t0 ? ' now' : '') + '" x="' + (x + bw / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + (t === t0 ? 'today' : dt.getDate() + '/' + (dt.getMonth() + 1)) + '</text>';
    });
    svg += '<line class="base" x1="' + L + '" x2="' + W + '" y1="' + y(0) + '" y2="' + y(0) + '"/></svg>';
    box.innerHTML = svg;
    box.querySelectorAll('.hit').forEach((r) => {
      const show = (e) => {
        const i = +r.dataset.i;
        const bb = r.getBoundingClientRect();
        tip('<b>' + dayLabel(d.time[i]) + '</b>' + (d.time[i] > t0 ? ' (forecast)' : '') + '<br>Rain ' + (d.precipitation_sum[i] || 0).toFixed(1) + ' mm · sun ' + Math.round((d.sunshine_duration[i] || 0) / 3600) + ' h', bb.left + bb.width / 2, bb.top + 20);
        e.stopPropagation();
      };
      r.addEventListener('mouseenter', show); r.addEventListener('click', show);
      r.addEventListener('mouseleave', () => tip(null));
    });
  }
  function roundTop(x, y, w, h) { // bar with 4px rounded data end, square at the baseline
    const r = Math.min(4, w / 2, h);
    return 'M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y + 'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z';
  }

  DP.bike = { render, mudPct, STATUS, roundTop };
})();
