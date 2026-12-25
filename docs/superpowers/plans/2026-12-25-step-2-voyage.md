# Step 2: Voyage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app shows the owner's ship in 3D in the sea of the forecast, draws a likely route to the next port with arrival time and weather on the way, keeps a logbook by itself, and warns when GPS looks fake.

**Architecture:** Ship view is a second canvas with its own engine (three.js), loaded when it is first needed. The map stands still behind it. The sea is thousands of waves added up on the graphics chip from the forecast's wave numbers. The sky with its clouds is painted into one picture, which also lights the sea and the ship. The tanker is made in code. Routes come from a small network of sea lanes built into the app, searched in a worker. The logbook is worked out from the recorded track by plain functions. Kotlin decides about fake GPS, because the recorder must know it too, and writes and reads the backup file.

**Tech Stack:** As step 1, plus three.js 0.188 (WebGL 2), `searoute-ts` 2.3.2 (build step only), `@photostructure/tz-lookup` 11.8. Tests: Vitest, Chromium, JUnit, Robolectric.

**Spec:** `docs/superpowers/specs/2026-12-24-ship-globe-design.md` (sections 3, 4, 8, 9, 10, 12, 13 step 2)

## Global Constraints

- "It has failed, even if it works, if it shows a wrong position as if it were certain, gives away the ship's position, looks like a toy, drains the battery or needs a paid plan."
- "The ship's name, its position and any keys stay on the owner's phone and never go in here." No names or positions in requests, notifications, problem reports, tests or commits. "Requests to outside services never contain the ship's name, its numbers or the owner's name."
- "Only the phone's GPS chip is used, never WiFi or mobile-network location."
- "Knots, nautical miles, metres, °C and hPa." English. Times in UTC. Arrival also in ship time and the port's local time. Positions in degrees and decimal minutes.
- "Android 10 or newer", id `app.shipglobe`. Screens 360 x 800, 412 x 915, 800 x 1280 and 1280 x 800. Touch targets at least 48 px. The red screen shows nothing green or blue.
- "Quality drops by itself (fewer wind lines, simpler sea) to stay above 30 frames a second." "The app opens on the planet, with the ship on it, within 5 seconds." "With no internet, every page still opens and says how old its data is."
- Saving: "7-day forecast around the ship and route, twice a day, up to 25 MB each time", "about 1.5 GB a month at most", never over a SIM card. The app file stays under 25 MB.
- The tanker is "our own model with no company logo".
- "The app says plainly that this is an estimate and that the bridge has the real route." Fake GPS warning: "It can miss a careful fake, and the app says so."

## Review Focus

1. GPS comes back after days in the cabin, with the ship where it can well be, or the owner has typed a wrong position before: this is not called fake. (Task 11)
2. The ship anchors off a port for days, shifts berth, waits for a canal or loses GPS on the way: the logbook does not make extra voyages of it. (Task 8)
3. Route, track, logbook or replay cross 180°: no line runs back around the planet, and the miles are right. (Tasks 4, 6, 8)
4. The app comes back from the background, or the graphics chip was reset, while Ship view is open: the picture returns and the map still works. (Task 3)
5. There is no forecast for the time on the slider, or the ship is not known: Ship view says so and does not show a made-up sea as if it were the forecast. (Task 3)

## Files

```
tools/build-lanes.mjs                 sea lanes, deep water, land -> public/data/lanes.json
src/ship3d/heavens.ts                 sun, Moon and stars as seen from a place
src/ship3d/sea-state.ts, waves.ts     forecast -> wave systems -> moving surface on the chip
src/ship3d/atmosphere.ts, sky.ts      colour of the air, clouds, one picture of the sky
src/ship3d/water.ts, wake.ts          how the sea looks, foam, wake, the ship's mirror image
src/ship3d/hull.ts, tanker.ts, paint.ts  shape, details and look of the ship
src/ship3d/orbit.ts, view.ts          camera under a finger, everything together
src/route/{lanes,find,way,arrival,clocks}.ts, route.worker.ts
src/map/handles.ts                    rings that move the route
src/log/{voyages,book}.ts             voyages out of the track, what is kept of them
src/native/backup.ts                  bridge, with a browser stand-in
src/ui/{bow,ship-sheet,route-sheet,ahead-sheet,log-sheet,replay,backup-sheet}.ts
tests/visual/{scene.html,scene.mjs}   Ship view alone, in any weather
android/.../position/Doubt.kt         does GPS make sense?
android/.../backup/BackupPlugin.kt    the backup file
```

---

### Task 1: The sea and the sky of the forecast

**Files:** Create `heavens.ts`, `sea-state.ts`, `waves.ts`, `atmosphere.ts`, `sky.ts`, `water.ts` in `src/ship3d/`, `tests/visual/scene.html`, `tests/visual/scene.mjs`; tests `heavens.test.ts`, `sea-state.test.ts`, `atmosphere.test.ts`

**Interfaces:**
- Produces `heavensAt(ms, lon, lat): Heavens` = `{ sun: Seen, moon: Seen & { lit: number }, stars: number[9] }`, `Seen = { azimuth, altitude }` in degrees; `stars` turns the star file's directions into east, up, south.
- Produces `SeaState = { windKn, windFrom, waves, swell: { metres, from, seconds } | null }`, `systemsOf(sea: SeaState): WaveSystem[]`, `WaveSystem = { height, period, towards, peak, spread }`, and `measure(systems, windKn): { height, slopes, foam }`.
- Produces `class Waves(renderer, size: 256 | 128)` with `set(systems, windKn)`, `update(seconds)`, `heights(points): Promise<Float32Array>`; `class Sky(renderer, stars)` with `set(heavens, clouds: { low, mid, high }, rain, wind)`, `paint(share)`, `light(): Promise<{ brightness, sunShare }>`; `class Water(waves, sky)` with a `mesh`.

- [ ] Test `heavens.test.ts`: Greenwich, 21 December 2026, 12:00 UTC: sun azimuth 180° ± 1°, altitude 15.1° ± 0.3°. The Moon is more than 98 % lit at its published full Moon and less than 2 % at new Moon. Polaris stands at the latitude, in the north, at any hour.
- [ ] Test `sea-state.test.ts`: waves of 8.0 m and swell of 3 m give a total height of 8.0 m ± 2 %. Swell higher than all waves together gives swell only. No wind and no waves give a flat sea without foam. Foam covers 0.2 % ± 0.1 at 12 kn, 0.8 % ± 0.3 at 18 kn and 17 % ± 5 at 45 kn (Monahan's rule, 3.84e-6 · U^3.41).
- [ ] Test `atmosphere.test.ts`: the sun at the zenith keeps more than 65 % of its blue light, at the horizon red is more than ten times blue, and below it nothing comes through.
- [ ] Write the wave sum: three patches of 1250, 137 and 15.7 m (size 256) or 1250, 227 and 41 m (size 128), JONSWAP shape, deep-water speed, each wave in one patch only, time wraps after 600 s without a jump. The spectrum itself is worked out on the chip, so that playing the forecast costs the processor nothing.
- [ ] Write the sky: light scattered by air, dust and ozone for every height of the sun in one table, clouds marched through a noise volume in slices of 1/16 a frame, the new picture blending over the old one. The sun, the Moon with its phase and the stars go in front, dimmed by the clouds.
- [ ] `scene.mjs` asks the chip: the drawn sea is as high as asked within 5 %, and its waves travel to where the forecast says. Look at noon, sunset, moonlit night, overcast with rain, calm and storm. Commit.

### Task 2: The tanker

**Files:** Create `hull.ts`, `tanker.ts`, `paint.ts`, `wake.ts` in `src/ship3d/`; tests `hull.test.ts`, `tanker.test.ts`

**Interfaces:**
- Consumes the picture of the sky and the light from Task 1.
- Produces `hullOf({ length, beam }): Hull` with `half(share, height)` in metres, `depth`, `draught: { laden, ballast }`; `buildTanker(hull, paint: HullPaint): Model` = `{ points, normals, colours, kinds, index, wires, lamps }`; `HULL_PAINTS` (navy, black, red, green, grey, blue).
- Produces `class Tanker(renderer, model, sky)` with `group`, `light(sun)`, `lamps(on)`; `WAKE` (shader part: bow wave, foam along the side, wash, smooth water astern, Kelvin's waves).

- [ ] Test `hull.test.ts`: 183 x 32 m gives a hull exactly that long and wide, the same on both sides, closed at bow and stern. So do 100 x 16 m and 333 x 60 m.
- [ ] Test `tanker.test.ts`: fewer than 70,000 triangles. Every part lies inside the length and beam. Lights as the collision rules ask: masthead lights over 225° with the after one higher, red to port and green to starboard over 112.5° each, stern light over 135°.
- [ ] Write the model with the details that give scale: pipes, manifold, hose crane, vents, hatches, rails, winches, foremast, house with windows, bridge wings, radars, funnel, free-fall lifeboat. Lines thinner than a pixel fade instead of flickering. Soft shadows are worked out once by the chip, the sun's shadow anew when the sun has moved.
- [ ] The ship heaves, pitches and rolls with the drawn waves, read back along the hull. The water shows the hull's mirror image and shadow, and never stands inside the ship.
- [ ] Look at the ship from the bow, the stern, above and close by, at day and at night, laden and in ballast, at all three sizes. Commit.

### Task 3: Ship view in the app

**Files:** Create `orbit.ts`, `view.ts`, `src/ui/bow.ts`, `src/ui/ship-sheet.ts` (replaces the name sheet of `welcome.ts` for renaming); modify `src/app.ts`, `src/globe.ts`, `src/map/journey.ts`, `src/quality.ts`, `src/settings.ts`, `src/ui/panels.ts`, `src/ui/ui.css`, `src/ui/phone-check.ts`; tests `orbit.test.ts`, `bow.test.ts`, `journey.test.ts`, `settings.test.ts`, pictures

**Interfaces:**
- Produces `class ShipView(host, stars)` with `open`, `enter()`, `leave()`, `update(moment: Moment)`, `Moment = { ms, lon, lat, course, speedKn, sea: SeaState | null, clouds, rain }`, `setQuality(level)`.
- Produces `offBow(from, course): { angle: number; side: 'port' | 'starboard' | ''; text }`, `Settings.size: { length, beam }` (183 x 32 until the owner says otherwise), `Settings.paint`, `Settings.laden`.

- [ ] Test `bow.test.ts`: wind from 254° on course 284° is "30° off port bow", 3° is "dead ahead", 88° "on the starboard beam", 150° "150° from the bow, port side", 178° "dead astern". Works across north.
- [ ] Test `orbit.test.ts`: one finger moves the camera around and up and down, never under water or under the deck line of sight; two fingers move it in and out; further out than the last distance asks to leave.
- [ ] Test `journey.test.ts`: tapping the ship in the closest map view asks for Ship view. Pinching closer than size 7 with the ship on the screen does too, but not while the ship lies still. Back leads to the closest map view around the ship.
- [ ] Test `settings.test.ts`: a new ship starts with its own size, and the former one keeps its own.
- [ ] Join it to the app: the picture flies down to the ship in a second, the map rests meanwhile, slider and Play go on. Top left course, speed and waves, above the slider "Wind 18 kn, 30° off port bow", always how sure the position is. Without a forecast it says "No forecast for this time" over a calm sea. Prepared in quiet moments after the start, so the start stays under 5 seconds. At most 45 pictures a second, its own four quality levels.
- [ ] `shots.mjs`: Ship view on all four screens, layout checks, red screen without green or blue, a time without a forecast, a ship whose place is not known, back from the background and from a lost graphics context, nothing drawn on the map while it is open. The start is not slower than before.
- [ ] Build the app and send it to the owner to judge look and smoothness. Commit.

### Task 4: Sea lanes and the search for a route

**Files:** Create `tools/build-lanes.mjs`, `src/route/lanes.ts`, `find.ts`, `way.ts`, `route.worker.ts`; modify `src/ui/about.ts` (credit for Eurostat's sea routes); tests `find.test.ts`, `way.test.ts`

**Interfaces:**
- Produces `public/data/lanes.json` under 0.6 MB: nodes, edges with their passage (suez, babelmandeb, panama), land and deep water.
- Produces `findRoute({ from, to, via, avoid: { suez, panama } }): { line: [lon, lat][], miles, passes } | null` in the worker as `Router.find(...)`; a newer question makes an older one worthless.
- Produces `class Way(line)` with `miles`, `at(miles): Place & { course }`, `nearest(place, after?): { miles, off }`, `from(place): Way` (joins the way ahead of the ship).

- [ ] Test `find.test.ts` against published tables, each within 4 %: Shanghai to Rotterdam 10,661 nm and without Suez 13,490; Singapore to Rotterdam 8,398; Fujairah to Singapore 3,313; Norfolk to Rotterdam 3,575; Busan to Los Angeles 5,270; Vancouver to Qingdao 5,128; Santos to Rotterdam 5,500; Jubail to Rotterdam 6,550 and without Suez 11,340. Houston to Yokohama goes through Panama, and not when that is avoided. Between the ends no point lies on land. From a berth up a river it leaves by water.
- [ ] Test `way.test.ts`: across 180° the miles and the course are right. A place 3 nm beside the way is found 3 nm off. A way that comes near itself is not cut short.
- [ ] Write the build step: the 20 km network without Kiel, Corinth, the polar passages and the Sound (7.7 m draught), a mesh every 3° over deep water, land costs 20 times the distance. Run it, commit the data's recipe, not the data, as with the other data files.
- [ ] Look at twelve routes on the map. A search takes under a second on the device, so it runs when a point is let go. Commit.

### Task 5: A route with an arrival time

**Files:** Create `arrival.ts`, `clocks.ts` in `src/route/`, `src/map/handles.ts`, `src/ui/route-sheet.ts`; modify `src/app.ts`, `src/globe.ts`, `src/settings.ts`, `src/ui/panels.ts`, `src/ui/find-sheet.ts`; tests `arrival.test.ts`, `clocks.test.ts`, `route-sheet.test.ts`, pictures

**Interfaces:**
- Consumes `Router`, `Way`.
- Produces `Settings.route: { to: Place & { name, country }, via: [lon, lat][], avoid, speedKn: number | null, line: [lon, lat][] } | null`, `Settings.shipTime: number | null` (minutes from UTC).
- Produces `averageSpeed(track: Point[], now): number | null`, `arrivalAt(miles, speedKn, now): number | null`, `localTime(ms, place): { text, zone }`, `shipTime(ms, minutes): { text, zone }`.

- [ ] Test `arrival.test.ts`: the average counts the last 24 hours, or since the ship last lay still, and needs an hour of track. Without it the present speed counts, and a typed speed goes before both. At 0 knots there is no arrival time.
- [ ] Test `clocks.test.ts`: Rotterdam on 2 January is one hour ahead of UTC and on 2 July two. Ship time UTC−3:30 and across midnight. Without a choice, ship time is proposed from the longitude.
- [ ] The place card and Find offer **Sail here**. The route sheet has the destination, miles left, arrival in ship time and port time, speed, both switches, **Move the route**, **Remove the route** and the plain word that the bridge has the real route. The ship's card says "To ROTTERDAM, 2,310 nm, Sat 2 Jan 14:00".
- [ ] **Move the route** shows rings on the points that were moved and one on every stretch in sight. Dragging a ring moves the route when it is let go, a tap on a moved point removes it, and **Undo** takes back one step. The map itself still moves under a finger beside the rings.
- [ ] `shots.mjs`: set a route from Find, avoid Suez, drag a ring, remove it. The route curves over the planet. Commit.

### Task 6: The ship follows its route

**Files:** Modify `src/ship/estimate.ts`, `src/ship/watch.ts`, `src/ui/ship-text.ts`, `src/weather/plan.ts`, `src/weather/save.ts`, `src/weather/keeper.ts`, `src/saver.ts`, `src/app.ts`; tests `estimate.test.ts`, `watch.test.ts`, `plan.test.ts`, `ship-text.test.ts`

**Interfaces:**
- Produces `Ahead = { room, longest, at(miles): Place & { course }, speedKn }`, from a steady course as before or from a route; `shipAt(status, now, at, ahead)`; `ShipWatch.route: { way: Way, speedKn } | null`.
- `planFor(ship, level, catalogue, now, way?)` keeps the number of blocks (36 normal, 16 low) and shapes the box around the way of the next 7 (5) days.

- [ ] Test `estimate.test.ts`: with a route the estimate follows its bends, stops after 72 hours without GPS (24 without a route) and shows Last known. On the slider the ship reaches the port at the arrival time and stays there. A ship that lies still stays, route or not.
- [ ] Test `watch.test.ts`: more than 5 nm off the route asks for a new one from here through the points still ahead. A moved point counts as passed when the ship is nearer to what follows. In the destination port the route ends by itself and the app says so.
- [ ] Test `plan.test.ts`: sailing east along a parallel gives a wide, low box, and round the Cape a tall one. The box always holds the ship with 8° around it, also across 180°. The hidden saver reads the same route. A save is due when the way of the next 24 hours leaves the box.
- [ ] The line ahead on the map is the route. Pictures at day 0, 3 and after arrival. Commit.

### Task 7: My ship's weather

**Files:** Create `src/ui/ahead-sheet.ts`, `src/weather/ahead.ts`; modify `src/weather/store.ts`, `src/app.ts`, `src/ui/panels.ts`; tests `ahead.test.ts`, pictures

**Interfaces:**
- Produces `rowsAhead(range, watch): { ms, place: ShipNow }[]` every 6 hours at 00, 06, 12 and 18 UTC; `worst(rows): number | null`.

- [ ] Test `ahead.test.ts`: rows stop at arrival or at the end of the forecast. The worst moment is the row with the highest of wave height / 4 m and wind / 34 kn, and none is marked below 2 m and 17 kn. Values that are missing do not count as calm.
- [ ] The sheet: time, wind with an arrow against the bow and its side, gusts, waves, swell. It fills row by row, says which rows have no forecast, and works from the saved one. Tapping a row takes slider and Ship view there. Opened from the menu and the ship's card.
- [ ] Measure what it loads with nothing saved; under 5 MB. Without internet and with a save: complete for 7 days. Pictures. Commit.

### Task 8: The logbook

**Files:** Create `src/log/voyages.ts`, `book.ts`, `src/ui/log-sheet.ts`; modify `src/app.ts`, `src/ui/panels.ts`; tests `voyages.test.ts`, `book.test.ts`, pictures

**Interfaces:**
- Produces `voyagesIn(track: Point[], portNear: (place) => string | null): Voyage[]`, `Voyage = { from, to: string | null, departed, arrived: number | null, miles, hours, averageKn, crossings: { what: 'equator' | 'date line', ms }[] }`.
- Produces `class Book(storage)`: closed voyages of every ship with the owner's changes, the open one worked out anew; `totals(ship)`.

- [ ] Test `voyages.test.ts`: starts after 30 minutes above 3 kn, dated to the first of them. Ends after 2 hours stopped within 10 km of a port, dated to the stop. Days at anchor far from a port, a canal wait, a shift of berth in the same port and a gap in the track do not end or start one. Equator and date line are dated between two positions, once each, also when the ship drifts on the line.
- [ ] Test `book.test.ts`: changed names and times stay when the track grows. Leaving a ship closes its voyage, and its logbook stays readable under the ship's name.
- [ ] The sheet: voyages newest first with ports, dates, miles, days and average, totals of the ship, **Change** and **Replay**, former ships below. Pictures. Commit.

### Task 9: Replay

**Files:** Create `src/ui/replay.ts`; modify `src/app.ts`, `src/globe.ts`, `src/ui/ui.css`; tests `replay.test.ts`, pictures

- [ ] Test `replay.test.ts`: a voyage of any length runs for 15 to 40 seconds, faster through days in port. Across 180° it goes on the short way. Pause, dragging and the end work, and closing brings back the present, the map and the slider as they were.
- [ ] The planet follows the ship by day, the line grows behind it, the panel shows date, miles and speed. Pictures. Commit.

### Task 10: Backup

**Files:** Create `BackupPlugin.kt`, `src/native/backup.ts`, `src/ui/backup-sheet.ts`; modify `MainActivity.kt`, `Track.kt`, `Navigator.kt`, `src/settings.ts`, `src/app.ts`; tests `BackupTest.kt`, `backup.test.ts`, pictures

**Interfaces:**
- Produces `Backup.save(page: string): { rows } | null`, `Backup.open(): { made, rows, first, last, page } | null`, `Backup.restore()`. One gzip file `ship-globe-<date>.backup` through Android's own file picker, with a version number.

- [ ] Test `BackupTest.kt`: what is saved and restored is the same, for a year of positions in under 5 seconds. A cut off or foreign file changes nothing and says so. A newer version is refused.
- [ ] Test `backup.test.ts`: before restoring, the sheet says what the file and the device hold. The reminder comes 30 days after the last backup or the first voyage, on the ship's card, and **Later** puts it off for a week.
- [ ] Join it to the menu. In a browser it saves and reads an ordinary file. Commit.

### Task 11: The fake GPS warning

**Files:** Create `Doubt.kt`; modify `Navigator.kt`, `PositionPlugin.kt`, `Recorder.kt`, `src/native/position.ts`, `src/ui/ship-text.ts`, `src/ui/panels.ts`, `src/ui/ui.css`, `src/ship/sample.ts`; tests `DoubtTest.kt`, `NavigatorTest.kt`, `ship-text.test.ts`, pictures

**Interfaces:**
- Produces `Doubt.check(fix, gpsTime, internetTime, elapsed): Reason?`, `Reason = JUMP | SPEED | TIME`, `Status.doubt: { why: 'jump' | 'speed' | 'time'; since: number; miles?: number } | null`, `PositionSource.trust()`.

- [ ] Test `DoubtTest.kt`: a jump of 40 nm in ten minutes, 35 knots for 10 seconds, and GPS time 70 seconds off internet time each raise a doubt. 60 nm after three hours without GPS, one wild second, 59 seconds and no internet time do not. Compared is the last good GPS position, never a typed one. It clears after a minute of positions that fit the last good one. Trust GPS takes the present position as good.
- [ ] Test `NavigatorTest.kt`: while in doubt the ship keeps its last good position, nothing is saved as the ship's, and the clock is not set from GPS. Ashore and without a ship there is no doubt.
- [ ] A red banner over every page: "GPS looks fake: the ship would have jumped 140 nm", **Trust GPS**, **I'm ashore**, and a line that a careful fake can go unnoticed. The ship moves on by estimate. The recorder's notice says that GPS looks wrong. Pictures. Commit.

### Task 12: Everything together

- [ ] All unit tests, all pictures, both Android test sets. A day without internet: route, table, Ship view, logbook, replay and backup work and say how old the forecast is. An update over the step 1 file keeps track and settings.
- [ ] App file under 25 MB, the page starts within 5 seconds, no request to a new site, no name or position in the repository. Send the app file with what the owner should check: "Arrival time over a few days".
