/* Surf tab: hourly waves for Hilton Beach and the Dolphinarium, 7 days ahead.
 * Waves = significant wave height (average of the biggest third), from the Open-Meteo marine model a few km
 * offshore. Both spots sit in nearly the same model cell, so their forecasts are close; what differs on the day
 * is how each beach picks up the swell. Wind comes from the weather model at the beach itself.
 * The Tel Aviv coast faces west: wind from the east is offshore (clean waves), from the west onshore (choppy). */
(function () {
  const { parse, dayLabel, today, esc, compass, ago, settings, saveSettings, tip } = DP.util;
  const RATING = ['Flat', 'Poor', 'Fair', 'Good', 'Very good', 'Epic'];

  // Body-height size of the breaking wave face (owner, 2026-12-20), for an adult of about 1.75 m standing.
  // The forecast height is the open-sea average of the bigger waves; a longer-period swell stands up taller
  // when it breaks, so the face is taken as height × 1.0 (under 7 s), × 1.3 (7-10 s), × 1.5 (10 s+).
  function face(h, p) { return h * (p >= 10 ? 1.5 : p >= 7 ? 1.3 : 1.0); }
  function size(h, p) {
    const f = face(h, p || 0);
    if (f < 0.25) return 'ankle high';
    if (f < 0.45) return 'knee high';
    if (f < 0.65) return 'thigh high';
    if (f < 0.9) return 'waist high';
    if (f < 1.2) return 'chest high';
    if (f < 1.45) return 'shoulder high';
    if (f < 1.75) return 'head high';
    if (f < 2.4) return 'overhead';
    return 'double overhead';
  }
  function windKind(dir, kmh) {
    if (kmh < 8) return 'calm';
    if (dir >= 30 && dir <= 150) return 'offshore';
    if (dir >= 210 && dir <= 330) return 'onshore';
    return 'cross-shore';
  }
  // 0..5. Waves set the base, period and wind move it.
  function rate(h, period, wind, dir) {
    let r;
    if (h < 0.3) return 0;
    else if (h < 0.5) r = 1;
    else if (h < 0.8) r = 2;
    else if (h < 1.3) r = 3;
    else if (h < 2.0) r = 4;
    else if (h < 2.8) r = 3;
    else r = 2;
    if (period >= 8) r += 1;
    else if (period < 5) r -= 1;
    const k = windKind(dir, wind);
    if (k === 'onshore') r -= wind > 20 ? 2 : wind > 12 ? 1 : 0;
    else if (k === 'cross-shore' && wind > 20) r -= 1;
    else if ((k === 'offshore' || k === 'calm') && wind < 25 && h >= 0.5) r += 0.5;
    return Math.max(h >= 0.3 ? 1 : 0, Math.min(5, Math.round(r)));
  }
  function cls(r) { return r >= 3 ? 'good' : r === 2 ? 'warn' : 'none'; }

  function hours(res) {
    const m = res.marine.hourly, w = res.wind.hourly;
    const wi = {};
    w.time.forEach((t, i) => { wi[t] = i; });
    return m.time.map((t, i) => {
      const j = wi[t];
      const h = m.wave_height[i], p = m.wave_period[i];
      const ws = j == null ? 0 : w.wind_speed_10m[j], wd = j == null ? 0 : w.wind_direction_10m[j];
      return {
        t, h, p, dir: m.wave_direction[i], swell: m.swell_wave_height[i], swellP: m.swell_wave_period[i],
        sst: m.sea_surface_temperature[i], wind: ws, windDir: wd, gust: j == null ? 0 : w.wind_gusts_10m[j],
        air: j == null ? null : w.temperature_2m[j],
        r: h == null ? null : rate(h, p || 0, ws || 0, wd || 0),
      };
    }).filter((x) => x.h != null);
  }

  function render(root, res, spot, onSpot) {
    const s = settings();
    const H = hours(res);
    const sun = {};
    res.wind.daily.time.forEach((d, i) => { sun[d] = { rise: res.wind.daily.sunrise[i].slice(11), set: res.wind.daily.sunset[i].slice(11) }; });
    const light = (x) => { const d = sun[x.t.slice(0, 10)]; const hh = x.t.slice(11); return d && hh >= d.rise.slice(0, 2) + ':00' && hh <= d.set; };
    const now = new Date();
    const nowKey = today() + 'T' + String(now.getHours()).padStart(2, '0') + ':00';
    const cur = H.find((x) => x.t === nowKey) || H[0];
    const ahead = H.filter((x) => x.t >= nowKey);

    // Best window per day in daylight, and the dawn session (sunrise to 09:00, before work).
    const days = [...new Set(ahead.map((x) => x.t.slice(0, 10)))].slice(0, 7);
    const perDay = days.map((d) => {
      const lit = ahead.filter((x) => x.t.startsWith(d) && light(x));
      const dawn = lit.filter((x) => x.t.slice(11) <= '09:00');
      const best = lit.reduce((a, b) => (b.r > a.r || (b.r === a.r && b.h > a.h) ? b : a), lit[0] || null);
      const dawnBest = dawn.reduce((a, b) => (b.r > a.r || (b.r === a.r && b.h > a.h) ? b : a), dawn[0] || null);
      return { d, lit, best, dawnBest };
    });

    const wk = windKind(cur.windDir, cur.wind);
    root.innerHTML =
      '<div class="seg" role="group" aria-label="Spot">' + DP.weather.PLACES.spots.map((p) => '<button data-s="' + p.id + '"' + (p.id === spot.id ? ' class="on"' : '') + '>' + esc(p.name) + '</button>').join('') + '</div>' +
      '<section class="card verdict ' + cls(cur.r) + '">' +
        '<div class="when">Now at ' + esc(spot.name) + ' · ' + cur.t.slice(11) + '</div>' +
        '<div class="big">' + cur.h.toFixed(1) + ' m <span class="sub">' + size(cur.h, cur.p) + '</span></div>' +
        '<p><b>' + RATING[cur.r] + '</b> · ' + stars(cur.r) + '</p>' +
        '<div class="facts">' +
          fact('Period', Math.round(cur.p) + ' s') +
          fact('Swell', (cur.swell != null ? cur.swell.toFixed(1) + ' m · ' : '') + Math.round(cur.swellP || 0) + ' s from ' + compass(cur.dir)) +
          fact('Wind', Math.round(cur.wind) + ' km/h ' + compass(cur.windDir) + ' (' + wk + ')') +
          fact('Water', cur.sst != null ? Math.round(cur.sst) + '°C' : '–') +
        '</div>' +
      '</section>' +
      '<section class="card"><h2>Before work (sunrise to 09:00)</h2><div class="dawn">' +
        perDay.map((x) => {
          const b = x.dawnBest;
          if (!b) return '<div class="drow"><span class="dd">' + dayLabel(x.d) + '</span><span class="muted">dark or past</span></div>';
          return '<div class="drow ' + cls(b.r) + '"><span class="dd">' + dayLabel(x.d) + '</span><span class="dh">' + b.h.toFixed(1) + ' m <span class="size">' + size(b.h, b.p).replace(' high', '') + '</span> · ' + Math.round(b.p) + ' s</span>' +
            '<span class="dr"><span class="dot"></span>' + RATING[b.r] + ' at ' + b.t.slice(11) + '</span></div>';
        }).join('') +
      '</div><p class="small muted">Sunrise ' + (sun[days[0]] ? sun[days[0]].rise : '') + '. Best hour of the day: ' +
        perDay.filter((x) => x.best).map((x) => '<b>' + dayLabel(x.d).split(' ')[0] + '</b> ' + x.best.t.slice(11) + ' (' + x.best.h.toFixed(1) + ' m)').join(', ') + '.</p></section>' +
      '<section class="card"><h2>Waves, hour by hour</h2><p class="small muted">Wave height for 7 days. Night is shaded; the strip below shows the rating. Tap a bar.</p>' +
        '<div class="chart" id="wave-chart"></div>' +
        '<div class="legend"><span><span class="sw good"></span>Good+</span><span><span class="sw warn"></span>Fair</span><span><span class="sw none"></span>Poor / flat</span></div>' +
      '</section>' +
      '<section class="card"><h2>Day by day</h2>' +
        perDay.map((x, i) => '<details' + (i === 0 ? ' open' : '') + '><summary>' + dayLabel(x.d) + (x.best ? ' · up to ' + Math.max(...x.lit.map((y) => y.h)).toFixed(1) + ' m · ' + RATING[x.best.r] : '') + '</summary>' +
          '<div class="table-wrap"><table><thead><tr><th>Time</th><th class="num">Waves</th><th>Size</th><th class="num">Period</th><th>Wind</th><th>Rating</th></tr></thead><tbody>' +
          x.lit.map((y) => '<tr><td>' + y.t.slice(11) + '</td><td class="num">' + y.h.toFixed(1) + ' m</td><td>' + size(y.h, y.p) + '</td><td class="num">' + Math.round(y.p) + ' s</td><td>' + Math.round(y.wind) + ' ' + compass(y.windDir) + ' <span class="muted small">' + windKind(y.windDir, y.wind) + '</span></td><td><span class="dot ' + cls(y.r) + '"></span>' + RATING[y.r] + '</td></tr>').join('') +
          '</tbody></table></div></details>').join('') +
        '<p class="small muted">Ratings are a rule of thumb for a Tel Aviv beach break: waist to overhead waves, a longer period (8 s+) and offshore or light wind are best; onshore wind over 12 km/h makes it choppy.</p>' +
      '</section>';

    root.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { s.spot = b.dataset.s; saveSettings(s); onSpot(b.dataset.s); }; });
    drawWaves(root.querySelector('#wave-chart'), ahead.filter((x) => x.t.slice(0, 10) <= days[days.length - 1]), light);
    document.getElementById('updated').textContent = 'Updated ' + ago(res.at) + (res.stale ? ' (offline copy)' : '') + '.';
  }

  function fact(k, v) { return '<div><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }
  function stars(r) { return '<span class="stars" aria-label="' + r + ' of 5">' + '★'.repeat(r) + '<span class="off">' + '★'.repeat(5 - r) + '</span></span>'; }

  function drawWaves(box, H, light) {
    const W = Math.max(320, box.clientWidth || 340), Ht = 190, L = 30, B = 34, T = 8, strip = 6;
    const n = H.length;
    const top = Math.max(1, Math.ceil(Math.max(...H.map((x) => x.h)) * 2) / 2);
    const bw = (W - L) / n;
    const y = (v) => T + (Ht - T - B - strip - 4) * (1 - v / top);
    const base = y(0);
    let svg = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="100%" height="' + Ht + '" role="img" aria-label="Hourly wave height in metres">';
    H.forEach((x, i) => { if (!light(x)) svg += '<rect class="night" x="' + (L + i * bw) + '" y="' + T + '" width="' + (bw + 0.5) + '" height="' + (base - T) + '"/>'; });
    for (let g = 0; g <= top + 1e-9; g += top > 2 ? 1 : 0.5) {
      svg += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text class="ax" x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + (g === 0 ? '' : 'm') + '</text>';
    }
    H.forEach((x, i) => {
      const X = L + i * bw;
      const hgt = Math.max(1, base - y(x.h));
      svg += '<path class="wbar" d="' + DP.bike.roundTop(X + 0.25, base - hgt, Math.max(0.6, bw - 0.5), hgt) + '"/>';
      svg += '<rect class="rs ' + cls(x.r) + '" x="' + X + '" y="' + (base + 4) + '" width="' + (bw + 0.3) + '" height="' + strip + '"/>';
      if (x.t.endsWith('T00:00') && i > 0) svg += '<line class="midnight" x1="' + X + '" x2="' + X + '" y1="' + T + '" y2="' + (base + 4 + strip) + '"/>';
      if (x.t.endsWith('T12:00')) svg += '<text class="ax" x="' + X + '" y="' + (Ht - 8) + '" text-anchor="middle">' + dayLabel(x.t.slice(0, 10)).split(' ').slice(0, 2).join(' ') + '</text>';
    });
    svg += '<line class="base" x1="' + L + '" x2="' + W + '" y1="' + base + '" y2="' + base + '"/>';
    svg += '<line class="cross" id="cross" x1="0" x2="0" y1="' + T + '" y2="' + base + '" visibility="hidden"/>';
    svg += '<rect class="hit" x="' + L + '" y="' + T + '" width="' + (W - L) + '" height="' + (Ht - T - 14) + '"/></svg>';
    box.innerHTML = svg;
    const svgEl = box.querySelector('svg'), hit = box.querySelector('.hit'), cross = box.querySelector('#cross');
    const move = (e) => {
      const pt = e.touches ? e.touches[0] : e;
      const r = svgEl.getBoundingClientRect();
      const vx = (pt.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(n - 1, Math.floor((vx - L) / bw)));
      const x = H[i];
      const cx = L + i * bw + bw / 2;
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      tip('<b>' + dayLabel(x.t.slice(0, 10)) + ' ' + x.t.slice(11) + '</b><br>' + x.h.toFixed(1) + ' m (' + size(x.h, x.p) + ') · ' + Math.round(x.p) + ' s<br>Wind ' + Math.round(x.wind) + ' km/h ' + compass(x.windDir) + ' · ' + RATING[x.r],
        r.left + cx * (r.width / W), r.top + y(x.h) * (r.height / Ht));
    };
    hit.addEventListener('mousemove', move);
    hit.addEventListener('touchstart', move, { passive: true });
    hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('click', (e) => { move(e); e.stopPropagation(); });
    hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); tip(null); });
  }

  DP.surf = { render, rate, hours };
})();
