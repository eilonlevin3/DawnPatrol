/* Bike tab: is Ben Shemen dry enough to ride before work?
 * Mud model, run hour by hour over the last 21 days and the next 7:
 *   mud += rain (mm), capped at CAP (a soaked trail is not muddier after more rain)
 *   mud -= drying = evapotranspiration (ET0, mm, from sun, wind, warmth and humidity) × K
 * K is the owner's "how fast the trails dry" setting. With K = 2.5, a soaking rain needs about two
 * dry, sunny days before it reads Go, which is the owner's rule of thumb (2026-12-20); in grey, cool
 * weather (low ET0) it takes longer, as on the real clay trails. */
(function () {
  const { parse, dayLabel, today, esc, ago, settings, saveSettings, tip } = DP.util;
  const CAP = 12;
  const DRY = { slow: 1.8, normal: 2.5, fast: 3.5 };
  const GO = 2, MAYBE = 5; // mud thresholds, mm of water left in the top of the trail
  const STATUS = {
    go: { icon: '✅', label: 'Go: dry', cls: 'good', text: 'Trails should be dry.' },
    maybe: { icon: '⚠️', label: 'Maybe: soft', cls: 'warn', text: 'Mostly rideable, expect soft and muddy spots in the shade.' },
    mud: { icon: '⛔', label: 'Muddy', cls: 'bad', text: 'Too wet. Riding now leaves ruts and clogs the bike.' },
    rain: { icon: '🌧️', label: 'Raining', cls: 'bad', text: 'Rain is likely at ride time.' },
  };

  function model(data, k) {
    const h = data.hourly;
    const mud = [];
    let m = 0;
    for (let i = 0; i < h.time.length; i++) {
      m = Math.min(CAP, m + (h.precipitation[i] || 0));
      m = Math.max(0, m - (h.et0_fao_evapotranspiration[i] || 0) * k);
      mud.push(m);
    }
    return mud;
  }
  function statusAt(data, mud, i) {
    const h = data.hourly;
    const rainNow = (h.precipitation[i] || 0) >= 0.3 || (h.precipitation_probability[i] || 0) >= 60;
    if (rainNow) return 'rain';
    return mud[i] <= GO ? 'go' : mud[i] <= MAYBE ? 'maybe' : 'mud';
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
    const data = res.data;
    const k = DRY[s.dry] || DRY.normal;
    const mud = model(data, k);
    const h = data.hourly;
    const now = new Date();
    const t0 = today();
    // The next ride: today if it is not yet two hours past ride time, otherwise tomorrow.
    const rideHH = String(s.rideHour).padStart(2, '0') + ':00';
    const mornings = h.time.map((t, i) => ({ t, i })).filter((x) => x.t.endsWith('T' + rideHH) && x.t.slice(0, 10) >= t0);
    let next = mornings[0];
    if (next && next.t.slice(0, 10) === t0 && now.getHours() >= s.rideHour + 2) next = mornings[1];
    if (!next) { root.innerHTML = '<p class="muted">No forecast yet.</p>'; return; }
    const st = STATUS[statusAt(data, mud, next.i)];
    const lr = lastRain(data, next.t.slice(0, 10));
    const isToday = next.t.slice(0, 10) === t0;

    // Next dry morning, if this one is not.
    let nextGo = '';
    if (statusAt(data, mud, next.i) !== 'go') {
      const g = mornings.find((x) => x.i > next.i && statusAt(data, mud, x.i) === 'go');
      nextGo = g ? '<p class="next-go">First dry morning: <b>' + dayLabel(g.t) + '</b></p>' : '<p class="next-go muted">No dry morning in the next 7 days.</p>';
    }

    const rainLine = lr
      ? 'Last rain: <b>' + dayLabel(lr.day) + '</b>, ' + lr.mm.toFixed(1) + ' mm. ' +
        (lr.dryDays === 0 ? 'No dry day since.' : '<b>' + lr.dryDays + '</b> dry day' + (lr.dryDays > 1 ? 's' : '') + ' since (' + lr.sunny + ' sunny).')
      : 'No rain in the last 3 weeks.';
    const pctMud = Math.min(100, (mud[next.i] / CAP) * 100);

    root.innerHTML =
      '<section class="card verdict ' + st.cls + '">' +
        '<div class="when">' + (isToday ? 'This morning' : 'Tomorrow morning') + ' · ' + dayLabel(next.t) + ' · ' + rideHH + ' · ' + Math.round(h.temperature_2m[next.i]) + '°C</div>' +
        '<div class="big"><span class="ic">' + st.icon + '</span> ' + st.label + '</div>' +
        '<p>' + st.text + '</p>' +
        '<p>' + rainLine + '</p>' +
        '<div class="gauge" aria-label="Mud level ' + mud[next.i].toFixed(1) + ' of ' + CAP + '"><span style="width:' + pctMud + '%"></span>' +
          '<i style="left:' + (GO / CAP * 100) + '%"></i><i style="left:' + (MAYBE / CAP * 100) + '%"></i></div>' +
        '<div class="gauge-legend"><span>dry</span><span>soft</span><span>muddy</span></div>' +
        nextGo +
      '</section>' +
      '<section class="card"><h2>Next 7 mornings at ' + rideHH + '</h2><div class="strip">' +
        mornings.slice(0, 7).map((x) => {
          const k2 = statusAt(data, mud, x.i), s2 = STATUS[k2];
          return '<div class="day ' + s2.cls + '"><div class="d">' + dayLabel(x.t).split(' ').slice(0, 2).join('<br>') + '</div><div class="ic">' + s2.icon + '</div>' +
            '<div class="l">' + s2.label.split(':')[0] + '</div><div class="small muted">' + Math.round(h.temperature_2m[x.i]) + '° · ' + (h.precipitation_probability[x.i] || 0) + '% rain</div></div>';
        }).join('') +
      '</div></section>' +
      '<section class="card"><h2>Rain, day by day</h2><p class="small muted">Last 3 weeks and the next 7 days (lighter). Tap a bar.</p><div class="chart" id="rain-chart"></div>' +
        '<details class="table-view"><summary>Table</summary><div id="rain-table"></div></details></section>' +
      '<section class="card"><h2>Settings</h2>' +
        '<label class="row">Ride time <select id="ride-hour">' + [5, 6, 7, 8].map((v) => '<option value="' + v + '"' + (v === s.rideHour ? ' selected' : '') + '>0' + v + ':00</option>').join('') + '</select></label>' +
        '<label class="row">How fast the trails dry <select id="dry">' + Object.keys(DRY).map((v) => '<option' + (v === s.dry ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>' +
        '<p class="small muted">If the app says Go but you find mud, choose "slow". If it is too careful, choose "fast".</p>' +
        '<details><summary>How the verdict works</summary><p class="small">Every hour, rain adds water to the trail and drying (sun, wind, warmth) removes it. ' +
        'After a soaking rain it takes about two dry, sunny days to read Go; grey cool days dry slower. ' +
        'It is a model from the forecast for ' + esc(DP.weather.PLACES.forest.name) + ', not a trail report.</p></details>' +
      '</section>';

    drawRain(root.querySelector('#rain-chart'), data, t0);
    root.querySelector('#rain-table').innerHTML = '<table><thead><tr><th>Day</th><th class="num">Rain</th><th class="num">Sun</th></tr></thead><tbody>' +
      data.daily.time.map((t, i) => '<tr><td>' + dayLabel(t) + (t > t0 ? ' <span class="muted">(forecast)</span>' : '') + '</td><td class="num">' + (data.daily.precipitation_sum[i] || 0).toFixed(1) + ' mm</td><td class="num">' + Math.round((data.daily.sunshine_duration[i] || 0) / 3600) + ' h</td></tr>').reverse().join('') + '</tbody></table>';
    root.querySelector('#ride-hour').onchange = (e) => { s.rideHour = +e.target.value; saveSettings(s); render(root, res); };
    root.querySelector('#dry').onchange = (e) => { s.dry = e.target.value; saveSettings(s); render(root, res); };
    document.getElementById('updated').textContent = 'Updated ' + ago(res.at) + (res.stale ? ' (offline copy)' : '') + '.';
  }

  function drawRain(box, data, t0) {
    const d = data.daily;
    const n = d.time.length;
    const W = Math.max(300, box.clientWidth || 340), H = 150, L = 28, B = 22, T = 8;
    const max = Math.max(4, ...d.precipitation_sum.map((v) => v || 0));
    const step = [1, 2, 5, 10, 20, 50].find((s) => max / s <= 4);
    const top = Math.ceil(max / step) * step;
    const bw = (W - L) / n;
    const y = (v) => T + (H - T - B) * (1 - v / top);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Daily rain in mm">';
    for (let g = 0; g <= top; g += step) {
      svg += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + Math.round(g) + '</text>';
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
        const b = r.getBoundingClientRect();
        tip('<b>' + dayLabel(d.time[i]) + '</b>' + (d.time[i] > t0 ? ' (forecast)' : '') + '<br>Rain ' + (d.precipitation_sum[i] || 0).toFixed(1) + ' mm · sun ' + Math.round((d.sunshine_duration[i] || 0) / 3600) + ' h', b.left + b.width / 2, b.top + 20);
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

  DP.bike = { render, model, STATUS, roundTop };
})();
