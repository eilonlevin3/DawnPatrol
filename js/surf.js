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
      '<section class="card"><div class="chart-head"><h2>Waves, hour by hour</h2><div class="zoom"><button type="button" data-z="-1" aria-label="Zoom out">−</button><button type="button" data-z="1" aria-label="Zoom in">+</button></div></div><p class="small muted">Pinch or − / + to zoom, swipe to scroll. Night is shaded; the strip shows the rating. Tap a bar.</p>' +
        '<div class="chart" id="wave-chart"></div>' +
        '<div class="legend"><span><span class="sw good"></span>Good+</span><span><span class="sw warn"></span>Fair</span><span><span class="sw none"></span>Poor / flat</span></div>' +
      '</section>' +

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
      '<section class="card"><h2>Day by day</h2>' +
        perDay.map((x, i) => '<details' + (i === 0 ? ' open' : '') + '><summary>' + dayLabel(x.d) + (x.best ? ' · up to ' + Math.max(...x.lit.map((y) => y.h)).toFixed(1) + ' m · ' + RATING[x.best.r] : '') + '</summary>' +
          '<div class="table-wrap"><table><thead><tr><th>Time</th><th class="num">Waves</th><th>Size</th><th class="num">Period</th><th>Wind</th><th>Rating</th></tr></thead><tbody>' +
          x.lit.map((y) => '<tr><td>' + y.t.slice(11) + '</td><td class="num">' + y.h.toFixed(1) + ' m</td><td>' + size(y.h, y.p) + '</td><td class="num">' + Math.round(y.p) + ' s</td><td>' + Math.round(y.wind) + ' ' + compass(y.windDir) + ' <span class="muted small">' + windKind(y.windDir, y.wind) + '</span></td><td><span class="dot ' + cls(y.r) + '"></span>' + RATING[y.r] + '</td></tr>').join('') +
          '</tbody></table></div></details>').join('') +
        '<p class="small muted">Ratings are a rule of thumb for a Tel Aviv beach break: waist to overhead waves, a longer period (8 s+) and offshore or light wind are best; onshore wind over 12 km/h makes it choppy.</p>' +
      '</section>' +
      '<section class="card" id="sst"><h2>Water temperature through the year</h2><p class="muted small">Loading…</p></section>';

    root.querySelectorAll('.seg button').forEach((b) => { b.onclick = () => { s.spot = b.dataset.s; saveSettings(s); onSpot(b.dataset.s); }; });
    drawWaves(root.querySelector('#wave-chart'), ahead.filter((x) => x.t.slice(0, 10) <= days[days.length - 1]), light);
    sstSection(root.querySelector('#sst'), spot);
    document.getElementById('updated').textContent = 'Updated ' + ago(res.at) + (res.stale ? ' (offline copy)' : '') + '.';
  }

  function fact(k, v) { return '<div><span class="k">' + k + '</span><span class="v">' + v + '</span></div>'; }
  function stars(r) { return '<span class="stars" aria-label="' + r + ' of 5">' + '★'.repeat(r) + '<span class="off">' + '★'.repeat(5 - r) + '</span></span>'; }

  // Zoom = pixels per hour. The smallest fits the whole week on screen; saved between visits.
  function drawWaves(box, H, light) {
    const card = box.closest('.card');
    const Ht = 200, L = 30, B = 34, T = 8, strip = 6, n = H.length;
    const top = Math.max(1, Math.ceil(Math.max(...H.map((x) => x.h)) * 2) / 2);
    const y = (v) => T + (Ht - T - B - strip - 4) * (1 - v / top);
    const base = y(0);
    const view = () => Math.max(280, (box.clientWidth || 340) - L);
    const fit = () => view() / n;
    const MAXZ = 44; // fully zoomed in: every hour labelled
    let pph = Math.min(MAXZ, Math.max(fit(), +(localStorage.getItem('dp-wave-zoom') || 0) || 4)); // first time: about 3 days on screen

    // Fixed y axis on the left, scrolling plot on the right.
    let ax = '<svg class="yax" width="' + L + '" height="' + Ht + '" aria-hidden="true">';
    for (let g = 0; g <= top + 1e-9; g += top > 2 ? 1 : 0.5) ax += '<text class="ax" x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + (g === 0 ? '' : 'm') + '</text>';
    ax += '</svg>';
    box.innerHTML = '<div class="wchart">' + ax + '<div class="wscroll"></div></div>';
    const sc = box.querySelector('.wscroll');

    function draw(keepHour) {
      const W = Math.round(pph * n), bw = pph;
      let svg = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="' + W + '" height="' + Ht + '" preserveAspectRatio="none" role="img" aria-label="Hourly wave height in metres">';
      H.forEach((x, i) => { if (!light(x)) svg += '<rect class="night" x="' + (i * bw) + '" y="' + T + '" width="' + (bw + 0.5) + '" height="' + (base - T) + '"/>'; });
      for (let g = 0; g <= top + 1e-9; g += top > 2 ? 1 : 0.5) svg += '<line class="grid" x1="0" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/>';
      const hourStep = bw >= 18 ? 1 : bw >= 9 ? 2 : bw >= 6 ? 3 : bw >= 3 ? 6 : bw >= 1.8 ? 12 : 0;
      H.forEach((x, i) => {
        const X = i * bw, hh = +x.t.slice(11, 13);
        const hgt = Math.max(1, base - y(x.h));
        svg += '<path class="wbar" d="' + DP.bike.roundTop(X + (bw > 4 ? 0.5 : 0.25), base - hgt, Math.max(0.6, bw - (bw > 4 ? 1 : 0.5)), hgt) + '"/>';
        svg += '<rect class="rs ' + cls(x.r) + '" x="' + X + '" y="' + (base + 4) + '" width="' + (bw + 0.3) + '" height="' + strip + '"/>';
        if (hh === 0 && i > 0) svg += '<line class="midnight" x1="' + X + '" x2="' + X + '" y1="' + T + '" y2="' + (base + 4 + strip) + '"/>';
        if (hourStep && hh % hourStep === 0) svg += '<text class="ax hr" x="' + (X + bw / 2) + '" y="' + (base + strip + 16) + '" text-anchor="middle">' + String(hh).padStart(2, '0') + '</text>';
        // Day name at noon; zoomed in, also at 06 and 18 so a day is named on every screen.
        if (hh === 12 || (bw >= 9 && (hh === 6 || hh === 18))) svg += '<text class="ax' + (hourStep ? ' day' : '') + '" x="' + (X + bw / 2) + '" y="' + (Ht - 4) + '" text-anchor="middle">' + dayLabel(x.t.slice(0, 10)).split(' ').slice(0, 2).join(' ') + '</text>';
      });
      svg += '<line class="base" x1="0" x2="' + W + '" y1="' + base + '" y2="' + base + '"/>';
      svg += '<line class="cross" id="cross" x1="0" x2="0" y1="' + T + '" y2="' + base + '" visibility="hidden"/>';
      svg += '<rect class="hit" x="0" y="' + T + '" width="' + W + '" height="' + (Ht - T - 14) + '"/></svg>';
      sc.innerHTML = svg;
      if (keepHour != null) sc.scrollLeft = keepHour * pph - sc.clientWidth / 2;
      const hit = sc.querySelector('.hit'), cross = sc.querySelector('#cross');
      const show = (clientX) => {
        const r = sc.querySelector('svg').getBoundingClientRect();
        const i = Math.max(0, Math.min(n - 1, Math.floor((clientX - r.left) / bw)));
        const x = H[i], cx = i * bw + bw / 2;
        cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
        tip('<b>' + dayLabel(x.t.slice(0, 10)) + ' ' + x.t.slice(11) + '</b><br>' + x.h.toFixed(1) + ' m (' + size(x.h, x.p) + ') · ' + Math.round(x.p) + ' s<br>Wind ' + Math.round(x.wind) + ' km/h ' + compass(x.windDir) + ' · ' + RATING[x.r],
          r.left + cx, r.top + y(x.h));
      };
      hit.addEventListener('mousemove', (e) => show(e.clientX));
      hit.addEventListener('click', (e) => { show(e.clientX); e.stopPropagation(); });
      hit.addEventListener('mouseleave', (e) => { if (!(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('#tip'))) tip(null); });
    }
    // Smooth zoom: while zooming, stretch the drawn chart (cheap, every frame), then redraw it crisp at the end.
    const clampZ = (z) => Math.min(MAXZ, Math.max(fit(), z));
    const save = () => { try { localStorage.setItem('dp-wave-zoom', String(pph)); } catch (e) {} };
    function stretch(z, hour, off) {
      pph = z;
      const s = sc.querySelector('svg'); if (s) s.setAttribute('width', Math.round(pph * n));
      sc.scrollLeft = hour * pph - off;
    }
    function settle(hour, off) { draw(null); sc.scrollLeft = hour * pph - off; save(); }
    let anim = 0;
    function zoomTo(z) {
      const to = clampZ(z), from = pph;
      if (Math.abs(to - from) < 0.01) return;
      const atStart = sc.scrollLeft < 2, off = atStart ? 0 : sc.clientWidth / 2; // at the start (now), zoom keeps the start
      const hour = (sc.scrollLeft + off) / pph;
      tip(null); cancelAnimationFrame(anim);
      const t0 = performance.now(), dur = 220;
      const step = (t) => {
        const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        stretch(from * Math.pow(to / from, e), hour, off); // geometric, so ×2 feels even all the way
        if (k < 1) anim = requestAnimationFrame(step); else settle(hour, off);
      };
      anim = requestAnimationFrame(step);
    }
    draw(null);
    card.querySelectorAll('.zoom button').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); zoomTo(pph * (b.dataset.z > 0 ? 2 : 0.5)); }; });
    // Pinch with two fingers: zoom around the point between them, and pan with it.
    let pinch = null, frame = 0;
    const mid = (e) => (e.touches[0].clientX + e.touches[1].clientX) / 2 - sc.getBoundingClientRect().left;
    const gap = (e) => Math.abs(e.touches[0].clientX - e.touches[1].clientX) || 1;
    sc.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2) return;
      cancelAnimationFrame(anim); tip(null);
      const off = mid(e);
      pinch = { d: gap(e), z: pph, hour: (sc.scrollLeft + off) / pph, off };
    }, { passive: true });
    sc.addEventListener('touchmove', (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      pinch.nz = clampZ(pinch.z * gap(e) / pinch.d); pinch.off = mid(e);
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (pinch && pinch.nz) stretch(pinch.nz, pinch.hour, pinch.off); });
    }, { passive: false });
    const endPinch = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      cancelAnimationFrame(frame); frame = 0;
      const p = pinch; pinch = null;
      if (p.nz) { pph = p.nz; settle(p.hour, p.off); }
    };
    sc.addEventListener('touchend', endPinch);
    sc.addEventListener('touchcancel', endPinch);
    // Trackpad pinch on a computer (arrives as ctrl + wheel).
    let wheelT = 0, wheel = null;
    sc.addEventListener('wheel', (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault(); tip(null);
      const off = e.clientX - sc.getBoundingClientRect().left;
      if (!wheel) wheel = { hour: (sc.scrollLeft + off) / pph };
      stretch(clampZ(pph * Math.exp(-e.deltaY * 0.01)), wheel.hour, off);
      clearTimeout(wheelT); wheelT = setTimeout(() => { settle(wheel.hour, off); wheel = null; }, 150);
    }, { passive: false });
  }

  // ---- Water temperature through the year ----
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MSTART = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
  function doy(d) { const m = +d.slice(5, 7), da = +d.slice(8, 10); return Math.min(364, MSTART[m - 1] + da - 1); } // Feb 29 shares Mar 1
  function doyLabel(i) { let m = 0; while (MSTART[m + 1] <= i) m++; return (i - MSTART[m] + 1) + ' ' + MON[m]; }
  // Common wetsuit guide for surfing (water temperature only; wind makes it feel colder).
  function suit(t) { return t >= 24 ? 'Boardshorts' : t >= 21 ? 'Shorty / 2 mm' : t >= 18 ? '3/2 mm full' : t >= 15 ? '4/3 mm full' : '5/4 mm + boots'; }
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;

  async function sstSection(box, spot) {
    let r;
    try { r = await DP.weather.sstYear(spot); } catch (e) { box.querySelector('p').textContent = 'Could not load the sea-temperature history. Tap ↻ to try again.'; return; }
    if (!box.isConnected) return;
    const T = r.data.daily.time, V = r.data.daily.sea_surface_temperature_mean;
    const now = today(), year = now.slice(0, 4);
    const past = Array.from({ length: 365 }, () => []), pastYears = new Set();
    const cur = [];
    T.forEach((d, i) => {
      if (V[i] == null) return;
      if (d.slice(0, 4) < year) { past[doy(d)].push(V[i]); pastYears.add(d.slice(0, 4)); }
      else if (d.slice(0, 4) === year) cur.push({ d, i: doy(d), v: V[i], fut: d > now });
    });
    // Usual temperature per day: mean of past years, smoothed over a week; band = coldest to warmest year.
    const raw = past.map((a) => a.length ? { m: avg(a), lo: Math.min(...a), hi: Math.max(...a) } : null);
    const usual = raw.map((_, i) => {
      const w = []; for (let k = -3; k <= 3; k++) { const x = raw[(i + k + 365) % 365]; if (x) w.push(x); }
      return w.length ? { m: avg(w.map((x) => x.m)), lo: avg(w.map((x) => x.lo)), hi: avg(w.map((x) => x.hi)) } : null;
    });
    const today_ = cur.filter((x) => !x.fut).pop();
    const u = today_ && usual[today_.i];
    const diff = today_ && u ? today_.v - u.m : null;
    const yrs = [...pastYears].sort();
    const months = MON.map((name, m) => {
      const p = [], c = [];
      for (let i = MSTART[m]; i < MSTART[m + 1]; i++) p.push(...past[i]);
      cur.forEach((x) => { if (!x.fut && x.i >= MSTART[m] && x.i < MSTART[m + 1]) c.push(x.v); });
      return { name, m: p.length ? avg(p) : null, lo: p.length ? Math.min(...p) : null, hi: p.length ? Math.max(...p) : null, c: c.length ? avg(c) : null };
    });
    box.innerHTML = '<h2>Water temperature through the year</h2>' +
      (today_ ? '<p><b>' + today_.v.toFixed(1) + '°C now</b>' + (diff != null ? ' · ' + (Math.abs(diff) < 0.3 ? 'about usual for ' + doyLabel(today_.i) : Math.abs(diff).toFixed(1) + '° ' + (diff > 0 ? 'warmer' : 'colder') + ' than usual for ' + doyLabel(today_.i)) : '') + ' · suit: <b>' + suit(today_.v) + '</b></p>' : '') +
      '<div class="chart" id="sst-chart"></div>' +
      '<div class="legend"><span><span class="ln"></span>' + year + '</span><span><span class="ln avg"></span>Usual (' + (yrs[0] === '2022' ? 'late 2022' : yrs[0]) + '–' + yrs[yrs.length - 1] + ' average)</span><span><span class="sw band"></span>Coldest to warmest year</span></div>' +
      '<details><summary>Month by month</summary><div class="table-wrap"><table><thead><tr><th>Month</th><th class="num">Usual</th><th class="num">Range</th><th class="num">' + year + '</th><th>Suit</th></tr></thead><tbody>' +
        months.map((x) => '<tr><td>' + x.name + '</td><td class="num">' + (x.m != null ? x.m.toFixed(1) + '°' : '–') + '</td><td class="num">' + (x.lo != null ? Math.round(x.lo) + '–' + Math.round(x.hi) + '°' : '–') + '</td><td class="num">' + (x.c != null ? x.c.toFixed(1) + '°' : '–') + '</td><td>' + (x.m != null ? suit(x.m) : '–') + '</td></tr>').join('') +
      '</tbody></table></div></details>' +
      '<p class="small muted">Daily mean sea-surface temperature off ' + esc(spot.name) + ' (Open-Meteo marine model, from late 2022). Dashed = the week ahead. Suit guide: 24°+ boardshorts, 21–24 shorty or 2 mm, 18–21 3/2 mm, 15–18 4/3 mm.</p>';
    drawSst(box.querySelector('#sst-chart'), usual, cur, today_, year);
  }

  function drawSst(box, usual, cur, today_, year) {
    const W = Math.max(320, box.clientWidth || 340), Ht = 200, L = 30, B = 22, T = 10;
    const vals = usual.filter(Boolean).flatMap((x) => [x.lo, x.hi]).concat(cur.map((x) => x.v));
    const lo = Math.floor(Math.min(...vals) / 5) * 5, hi = Math.ceil(Math.max(...vals) / 5) * 5;
    const x = (i) => L + (W - L - 4) * i / 364;
    const y = (v) => T + (Ht - T - B) * (1 - (v - lo) / (hi - lo));
    let svg = '<svg viewBox="0 0 ' + W + ' ' + Ht + '" width="100%" height="' + Ht + '" role="img" aria-label="Sea temperature through the year, this year against the usual">';
    for (let g = lo; g <= hi; g += 5) svg += '<line class="grid" x1="' + L + '" x2="' + W + '" y1="' + y(g) + '" y2="' + y(g) + '"/><text x="' + (L - 4) + '" y="' + (y(g) + 4) + '" text-anchor="end">' + g + '°</text>';
    MON.forEach((m, k) => { svg += '<text x="' + x((MSTART[k] + MSTART[k + 1]) / 2) + '" y="' + (Ht - 6) + '" text-anchor="middle">' + (W < 360 ? m[0] : m) + '</text>'; });
    const pts = usual.map((u, i) => (u ? i : null)).filter((i) => i != null);
    svg += '<path class="sband" d="M' + pts.map((i) => x(i).toFixed(1) + ',' + y(usual[i].hi).toFixed(1)).join('L') + 'L' + pts.slice().reverse().map((i) => x(i).toFixed(1) + ',' + y(usual[i].lo).toFixed(1)).join('L') + 'Z"/>';
    svg += '<path class="aline" d="M' + pts.map((i) => x(i).toFixed(1) + ',' + y(usual[i].m).toFixed(1)).join('L') + '"/>';
    const line = (a, c) => a.length > 1 ? '<path class="mline' + c + '" d="M' + a.map((p) => x(p.i).toFixed(1) + ',' + y(p.v).toFixed(1)).join('L') + '"/>' : '';
    const done = cur.filter((p) => !p.fut), fut = cur.filter((p) => p.fut);
    svg += line(done, '') + line((today_ ? [today_] : []).concat(fut), ' fut');
    if (today_) svg += '<circle class="mdot" cx="' + x(today_.i) + '" cy="' + y(today_.v) + '" r="5"/>';
    svg += '<line class="cross" id="scross" x1="0" x2="0" y1="' + T + '" y2="' + (Ht - B) + '" visibility="hidden"/>';
    svg += '<rect class="hit" x="' + L + '" y="' + T + '" width="' + (W - L) + '" height="' + (Ht - T - B) + '"/></svg>';
    box.innerHTML = svg;
    const svgEl = box.querySelector('svg'), hit = box.querySelector('.hit'), cross = box.querySelector('#scross');
    const byDay = {}; cur.forEach((p) => { byDay[p.i] = p; });
    const move = (e) => {
      const pt = e.touches ? e.touches[0] : e;
      const r = svgEl.getBoundingClientRect();
      const vx = (pt.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(364, Math.round((vx - L) / (W - L - 4) * 364)));
      const u = usual[i], c = byDay[i];
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
      tip('<b>' + doyLabel(i) + '</b>' + (c ? '<br>' + year + ': ' + c.v.toFixed(1) + '°C' + (c.fut ? ' (forecast)' : '') : '') +
        (u ? '<br>Usual ' + u.m.toFixed(1) + '°C (' + u.lo.toFixed(0) + '–' + u.hi.toFixed(0) + ')<br>Suit: ' + suit(c ? c.v : u.m) : ''),
        r.left + x(i) * (r.width / W), r.top + y(c ? c.v : u ? u.m : lo) * (r.height / Ht));
    };
    hit.addEventListener('mousemove', move);
    hit.addEventListener('touchstart', move, { passive: true });
    hit.addEventListener('touchmove', move, { passive: true });
    hit.addEventListener('click', (e) => { move(e); e.stopPropagation(); });
    hit.addEventListener('mouseleave', () => { cross.setAttribute('visibility', 'hidden'); tip(null); });
  }

  DP.surf = { render, rate, hours };
})();
