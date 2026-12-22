# Dawn Patrol: instructions for Claude (including the Telegram bot session)

Dawn Patrol is the owner's "can I go before work?" app (started 2026-12-20; name chosen by the owner the same day).
Two tabs:

- **Bike** (`#/bike`): is Ben Shemen forest (Modiin, where the owner keeps the mountain bike) dry enough to ride
  in the morning before work? The owner's rule: after rain it needs a couple of dry, sunny days, or it is mud.
- **Surf** (`#/surf`): waves hour by hour for 7 days at Tel Aviv: Hilton Beach and the Dolphinarium (the owner's
  two spots). The owner has a wetsuit; wave height is what matters, plus wind.

- Repo: `C:\Repos\DawnPatrol`, GitHub `eilonlevin3/DawnPatrol` (public), branch `main`.
- Live: https://eilonlevin3.github.io/DawnPatrol/ (GitHub Pages from `main`, root).
- No build step, no Node in the app. Vanilla JS, classic `<script>` tags. Local run: `start.bat` (http://localhost:8772/).
- Data: Open-Meteo (free, no key, CORS open): `api.open-meteo.com` (rain, ET0, wind, sunrise) and
  `marine-api.open-meteo.com` (waves, swell, water temperature). Kept in localStorage 30 min (`dp-cache:*`) and used
  offline. Attribution (CC BY 4.0) is in the footer: keep it.

## If you are the Telegram bot

Same flow as Hangar: confirm what you understood in one line, do it, then bump `?v=N` on changed assets in
`index.html` and `CACHE` in `sw.js` (`dawnpatrol-v1` -> `v2`...), commit, push to `main`, reply with what changed and
the link. Tell the owner to swipe the home-screen app away and reopen it. Check layout at 390 px width.

Home-screen setup: Safari → https://eilonlevin3.github.io/DawnPatrol/ → Share → Add to Home Screen → Add.

## Files

| File | What it is |
|---|---|
| `js/weather.js` | Places (forest, the two spots), Open-Meteo fetches with cache, shared helpers (dates, tooltip, settings). |
| `js/bike.js` | Mud model and the Bike tab. |
| `js/surf.js` | Surf rating and the Surf tab. |
| `js/app.js` | Tabs, loading, refresh (↻ forces a refetch; coming back to the app refreshes if older than 30 min). |
| `css/app.css` | All styles, dark only. Data blue `#338ced`; status green/yellow/red always with an icon or label. |
| `icons/` | `icon.svg` (dawn over hills and waves); PNGs rendered from it. |

## Decisions so far

- **Mud %** (bike.js, owner 2026-12-20: "I want percentages", 0% only in summer-dry ground): top-3-cm soil
  moisture from Open-Meteo (mean of 0-1 cm and 1-3 cm, m³/m³) scaled 0.20 → 0% (Ben Shemen summer floor in ERA5,
  Jun-Sep 2026) to 0.50 → 100% (winter-storm saturation, peaks 0.50-0.53). Bands: <20 Dry, <40 Tacky, <60 Soft,
  <80 Muddy, else Soaked. Verdict from "Your limit" (careful 30 / normal 40 / relaxed 50): Go under it, Maybe up to
  +20, then Too wet; Raining if rain ≥ 0.3 mm or chance ≥ 60% at ride time. Replaced the first yes/no bucket model,
  which read 0% three days after rain. Tune DRY_SM/WET_SM or the limits from the owner's trail reports.
- **Ride time** setting (05–08, default 06:00). The verdict is for this morning until two hours after ride time,
  then for tomorrow.
- **Surf rating** (surf.js, 0 Flat … 5 Epic): base from wave height (0.3 / 0.5 / 0.8 / 1.3 / 2.0 / 2.8 m steps),
  +1 for period ≥ 8 s, −1 under 5 s, onshore wind (from 210–330°) −1 over 12 km/h and −2 over 20, offshore or
  calm +0.5 only when waves ≥ 0.5 m. A rule of thumb for a Tel Aviv beach break, to be tuned with the owner.
- Both spots share nearly the same offshore model cell, so their wave numbers are close. Say so if asked.
- "Before work" = sunrise to 09:00.
- **Wave size in body heights** (owner, 2026-12-20): ankle / knee / thigh / waist / chest / shoulder / head high /
  overhead / double overhead, for a ~1.75 m adult, on the breaking face = forecast height × 1.0 (<7 s), × 1.3
  (7-10 s), × 1.5 (10 s+). Shown in the Now card, the before-work rows, the day tables and the chart tooltip.
- **Water temperature through the year** (owner, 2026-12-20: "a yearly water temperature in the Mediterranean"),
  last section of Surf: daily mean SST from the marine API (start 2022-11-23, the archive start, to a week ahead),
  this year (blue) vs usual = mean of past years, smoothed ±3 days, with a coldest-to-warmest band; month table and a
  common wetsuit guide (24+ boardshorts, 21-24 shorty/2 mm, 18-21 3/2, 15-18 4/3, else 5/4).

- **Waves, hour by hour, on top of Surf** (owner, 2026-12-22): fixed y axis plus a horizontally scrolling plot;
  zoom = px per hour (fit-the-week to 44, saved in `dp-wave-zoom`, first time 4 = about 3 days). Pinch, ctrl+wheel and
  −/+ (animated ×2) stretch the drawn SVG every frame and redraw it crisp when the gesture ends (smoothness). Hour
  labels every 1/2/3/6/12 h by zoom; zoomed in, the day is named at 06, 12 and 18. Tooltip has a × to close.

## Ideas not built yet (ask the owner first)

- Other spots or trails; a notification the evening before a good morning; Israeli Meteorological Service data.
