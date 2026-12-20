/* Tabs (#/bike, #/surf), loading and refresh. */
(function () {
  const view = document.getElementById('view');
  const { settings } = DP.util;

  function tab() { return (location.hash.match(/^#\/(bike|surf)/) || [])[1] || localStorage.getItem('dp-tab') || 'bike'; }

  async function show(force) {
    const t = tab();
    try { localStorage.setItem('dp-tab', t); } catch (e) {}
    document.querySelectorAll('.tabs a').forEach((a) => a.classList.toggle('on', a.dataset.tab === t));
    if (!view.firstChild || force !== 'quiet') view.innerHTML = '<p class="muted loading">Loading the forecast…</p>';
    try {
      if (t === 'bike') {
        const res = await DP.weather.forest(force === true);
        if (tab() === 'bike') DP.bike.render(view, res);
      } else {
        const s = settings();
        const spot = DP.weather.PLACES.spots.find((p) => p.id === s.spot) || DP.weather.PLACES.spots[0];
        const res = await DP.weather.spot(spot, force === true);
        if (tab() === 'surf') DP.surf.render(view, res, spot, () => show());
      }
    } catch (err) {
      view.innerHTML = '<section class="card"><h2>No forecast</h2><p>Could not reach Open-Meteo (' + DP.util.esc(err.message) + '). Check the connection and tap ↻.</p></section>';
    }
  }

  window.addEventListener('hashchange', () => show());
  document.getElementById('refresh').onclick = () => show(true);
  document.addEventListener('click', (e) => { if (!e.target.closest('#tip')) DP.util.tip(null); }); // tap outside closes; inside, only the × does
  // Back to the app after a while (the home-screen app stays in memory): refresh old data.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) show('quiet'); });
  if (!location.hash) history.replaceState(null, '', '#/' + tab());
  show();
})();
