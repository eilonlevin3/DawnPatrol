/* Data from Open-Meteo (free, no key, CORS open). Answers are kept in localStorage so the app
 * still shows the last forecast offline. All times are Israel time (timezone=Asia/Jerusalem). */
window.DP = window.DP || {};
(function () {
  const PLACES = {
    // Ben Shemen forest, on the west side of Modiin, where the bike is kept.
    forest: { name: 'Ben Shemen forest (Modiin)', lat: 31.925, lon: 34.975 },
    spots: [
      { id: 'hilton', name: 'Hilton Beach', lat: 32.0905, lon: 34.7700 },
      { id: 'dolphinarium', name: 'Dolphinarium', lat: 32.0705, lon: 34.7620 },
    ],
  };
  const MAX_AGE = 30 * 60 * 1000; // refetch after 30 minutes

  async function getJSON(key, url, force) {
    const k = 'dp-cache:' + key;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(k)); } catch (e) {}
    if (cached && !force && Date.now() - cached.at < MAX_AGE) return cached;
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      const out = { at: Date.now(), data };
      try { localStorage.setItem(k, JSON.stringify(out)); } catch (e) {}
      return out;
    } catch (err) {
      if (cached) return Object.assign({ stale: true }, cached);
      throw err;
    }
  }

  function forest(force) {
    const p = PLACES.forest;
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + p.lat + '&longitude=' + p.lon +
      '&hourly=precipitation,precipitation_probability,temperature_2m,soil_moisture_0_to_1cm,soil_moisture_1_to_3cm' +
      '&daily=precipitation_sum,sunshine_duration,sunrise,temperature_2m_min' +
      '&past_days=21&forecast_days=8&timezone=Asia%2FJerusalem';
    return getJSON('forest2', url, force);
  }

  async function spot(s, force) {
    const marine = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + s.lat + '&longitude=' + s.lon +
      '&hourly=wave_height,wave_period,wave_direction,swell_wave_height,swell_wave_period,swell_wave_direction,sea_surface_temperature' +
      '&forecast_days=8&cell_selection=sea&timezone=Asia%2FJerusalem';
    const wind = 'https://api.open-meteo.com/v1/forecast?latitude=' + s.lat + '&longitude=' + s.lon +
      '&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,temperature_2m' +
      '&daily=sunrise,sunset&forecast_days=8&timezone=Asia%2FJerusalem';
    const [m, w] = await Promise.all([getJSON('marine-' + s.id, marine, force), getJSON('wind-' + s.id, wind, force)]);
    return { marine: m.data, wind: w.data, at: Math.min(m.at, w.at), stale: m.stale || w.stale };
  }

  // Daily mean sea temperature from late 2022 (start of the marine archive) to a week ahead.
  function sstYear(s, force) {
    const end = new Date(parse(today()).getTime() + 7 * 864e5);
    const endStr = end.getFullYear() + '-' + String(end.getMonth() + 1).padStart(2, '0') + '-' + String(end.getDate()).padStart(2, '0');
    const url = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + s.lat + '&longitude=' + s.lon +
      '&daily=sea_surface_temperature_mean&start_date=2022-11-23&end_date=' + endStr + '&cell_selection=sea&timezone=Asia%2FJerusalem';
    return getJSON('sst-' + s.id, url, force);
  }

  // Helpers shared by the tabs.
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parse(t) { // 'YYYY-MM-DDTHH:MM' or 'YYYY-MM-DD', local time
    const [d, h] = t.split('T');
    const [y, mo, da] = d.split('-').map(Number);
    const [hh, mm] = (h || '00:00').split(':').map(Number);
    return new Date(y, mo - 1, da, hh, mm);
  }
  function dayLabel(dateStr) {
    const d = parse(dateStr);
    return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()];
  }
  function today() { // Israel date string; the phone is in Israel time
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function compass(deg) {
    const n = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return n[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
  }
  function ago(ms) {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    return h < 48 ? h + ' h ago' : Math.round(h / 24) + ' days ago';
  }
  function settings() {
    try { return Object.assign({ limit: 'normal', rideHour: 6, spot: 'hilton' }, JSON.parse(localStorage.getItem('dp-settings'))); }
    catch (e) { return { limit: 'normal', rideHour: 6, spot: 'hilton' }; }
  }
  function saveSettings(s) { try { localStorage.setItem('dp-settings', JSON.stringify(s)); } catch (e) {} }

  // Tooltip shared by the charts: tap or hover a mark.
  function tip(html, x, y) {
    const t = document.getElementById('tip');
    if (!html) {
      t.hidden = true;
      document.querySelectorAll('#mdot, #cross, #scross').forEach((e) => e.setAttribute('visibility', 'hidden'));
      return;
    }
    t.innerHTML = '<button class="tip-x" type="button" aria-label="Close">×</button>' + html; t.hidden = false;
    t.querySelector('.tip-x').onclick = (e) => { e.stopPropagation(); tip(null); };
    const w = t.offsetWidth, h = t.offsetHeight;
    t.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, x - w / 2)) + 'px';
    t.style.top = Math.max(6, y - h - 12) + 'px';
  }

  DP.weather = { PLACES, forest, spot, sstYear };
  DP.util = { parse, dayLabel, today, esc, compass, ago, settings, saveSettings, tip };
})();
