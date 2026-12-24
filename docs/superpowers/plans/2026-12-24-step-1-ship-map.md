# Step 1: Ship Map Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The preview becomes an installed Android app that shows the owner's own ship on live weather, keeps working without internet, and never shows a guess as if it were certain.

**Architecture:** The page from step 0 runs inside a thin Capacitor app. Kotlin owns everything that must survive a closed screen: GPS, the recorder, whether the phone is on board or ashore, and the scheduled saver. The page owns everything that is seen, and works out the estimated position between fixes. Weather comes straight from the public forecast files as small byte ranges. What was read is kept in one store on the device, so viewed and saved weather take the same path. A hidden page runs the same reader for the scheduled saver.

**Tech Stack:** As step 0, plus Capacitor 9, Kotlin, WorkManager, SQLite, `@openmeteo/file-reader` in a web worker. Tests: Vitest, Chromium, JUnit, Robolectric, and a slow simulated tablet for the Android parts. Web pages crash on it, so page and app meet only on the owner's device.

**Spec:** `docs/superpowers/specs/2026-12-24-ship-globe-design.md` (sections 3, 4 Position and Weather, 8, 9, 10, 12, 13 step 1, 14)

## Global Constraints

- "Only the phone's GPS chip is used, never WiFi or mobile-network location."
- "It has failed, even if it works, if it shows a wrong position as if it were certain, gives away the ship's position, looks like a toy, drains the battery or needs a paid plan."
- "The ship's name, its position and any keys stay on the owner's phone and never go in here." No names or positions in requests, notifications on the lock screen, problem reports, tests or commits. The signing key lives outside the repository.
- "Knots, nautical miles, metres, °C and hPa." English. Times in UTC, positions in degrees and decimal minutes.
- "Android 10 or newer", application id `app.shipglobe`. It must work on a 10.9-inch tablet and a mid-range phone, upright and sideways, at 360 x 800, 412 x 915, 800 x 1280 and 1280 x 800. Touch targets at least 48 px. "Above 30 frames a second."
- "The app opens on the planet, with the ship on it, within 5 seconds." "With no internet, every page still opens and says how old its data is."
- Saving: "7-day forecast around the ship and route, twice a day, up to 25 MB each time", "about 1.5 GB a month at most", never over a SIM card.
- Everything except the native parts also runs in a browser with the sample ship, for tests.

## Review Focus

1. The device's clock was set to ship's time by hand, so its UTC is hours wrong: fix ages, the estimate and "now" on the slider are still right. (Task 2)
2. In deep sleep Android repeats an old place with a new time: it is not taken for a fix, and the app goes to Estimated. (Task 2)
3. The WiFi is up but has no internet, or answers with a login page: the saved forecast stays, the status says so, and the page is never read as weather. (Tasks 4, 6)
4. The ship sails through a narrow river or canal, or lies at a quay with land all around: the app does not decide that the owner went ashore. (Task 7)
5. Android stops the app or the tablet restarts while recording: the gap shows as a gap, and the owner is told to start again. (Task 3)

## Files

```
capacitor.config.json, android/       the app around the page
  .../shipglobe/MainActivity.kt       plugins, crashed-page recovery
  .../position/Fix.kt, TrueTime.kt    what counts as a fix, and the right time
  .../position/GpsChip.kt             Android's GPS and satellite counts
  .../position/Track.kt               SQLite: positions, recordings
  .../position/Recorder.kt            one position every 5 minutes, screen off
  .../position/ShipLog.kt, Water.kt   on board, ashore or left; water or land
  .../position/PositionPlugin.kt      bridge to the page
  .../saver/SaveJob.kt, SaverPlugin.kt  scheduled saver with a hidden page
  .../device/DevicePlugin.kt          facts for the phone check
tools/build-app.mjs                   page + Android project -> one signed file
tools/build-ports.mjs                 ports and cities for Find, water around ports
src/native/{app,position,saver,device}.ts  bridges, each with a browser stand-in
src/ship/estimate.ts, track.ts        where the ship is at any time, its line on the map
src/weather/{sources,catalogue,vault,om-file,shape,source,plan}.ts  live weather, no screen
src/weather/source.worker.ts          runs it in the background
src/saver.ts, saver.html              the hidden page
src/ui/{sheets,find,phone-check,position-sheet,settings,light}.ts
```

Removed at the end of Task 5: `src/data/pack.ts`, `src/data/png.ts`, `src/weather/{reader,worker-reader,reader.worker}.ts`, `tools/build-weather.mjs`.

---

### Task 1: The app around the page

**Files:** Create `capacitor.config.json`, `android/`, `tools/build-app.mjs`, `src/native/app.ts`; modify `index.html`, `src/ui/ui.css`, `src/globe.ts`, `src/app.ts`; tests `tests/unit/back.test.ts`, `android/app/src/test/.../ShellTest.kt`

**Interfaces:**
- Produces `npm run app`: builds the page and the release app, signed with the key named in `~/.ship-globe/signing.properties` (`file`, `password`, `alias`), writes `out/ship-globe-<version>.apk` and prints its size and certificate fingerprint. Version code is the number of commits.
- Produces `inApp: boolean`, `onBack(handler: () => boolean): void` (false from the handler sends the app to the background), `Globe.out(): boolean` (one view out; false on the planet).

- [ ] Test `back.test.ts`: from the closest view, `out()` steps through `VIEWS` in reverse, then to the planet, then returns false; an open sheet closes first.
- [ ] Generate the project, move it to Kotlin, set the id, name, icon (our own drawing), dark splash and edge-to-edge insets as CSS variables. `MainActivity` answers `onRenderProcessGone` with `recreate()` and true.
- [ ] Make the signing key once, outside the repository. `ShellTest`: the merged manifest asks only for the permissions this plan names, and `allowBackup` is off, so Android never copies the ship's position to a cloud.
- [ ] Run `npm run app`; expect a signed file under 25 MB. Install it on the simulated tablet; expect it to start. Commit.

### Task 2: A position you can trust

**Files:** Create `Fix.kt`, `TrueTime.kt`, `GpsChip.kt`, `PositionPlugin.kt`, `src/native/position.ts`, `src/ship/estimate.ts`, `src/ui/position-sheet.ts`; modify `src/map/markers.ts`, `src/map/style.ts`, `src/app.ts`, `src/ui/panels.ts`; tests `FixTest.kt`, `TrueTimeTest.kt`, `estimate.test.ts`, `position-sheet.test.ts`

**Interfaces:**
- Kotlin: `data class Fix(time: Long, lat: Double, lon: Double, accuracy: Float, speed: Float?, course: Float?, source: Source)`, `class FixFilter { fun satellites(used: Int, at: Long); fun accepts(fix: Fix, at: Long): Boolean }`, `class TrueTime(elapsed, device, network) { fun gps(time: Long, elapsed: Long); fun now(): Long }`.
- TypeScript: `interface Fix { time; lat; lon; accuracy; speedKn: number | null; course: number | null; source: 'gps' | 'typed' }`, `interface Status { mode: 'aboard' | 'ashore' | 'left'; ship: Fix | null; me: Fix | null; heading: number | null; recording: boolean; clockOffset: number; gps: 'ok' | 'searching' | 'off' | 'denied' | 'missing' }`, `interface PositionSource { watch(tell: (s: Status) => void): void; allow(): Promise<void>; type(fix): Promise<void>; choose(mode); record(on); track(since): Promise<Fix[]>; cabin(): Promise<Cabin> }`, `shipAt(status: Status, now: number, at: number): ShipNow | null` with `ShipNow { lon; lat; course; speedKn; sure: 'gps' | 'typed' | 'estimated' | 'last-known'; since: number; radiusNm: number }`, `parsePosition(fields): { lat; lon } | string`.

- [ ] `FixTest`: no fix without 4 satellites in use during the last 10 s; the same place with a newer time and no speed is refused (Review Focus 2); accuracy worse than 1,000 m is refused; speed and course are dropped below 1 knot.
- [ ] `TrueTimeTest`: with the device 5 h 30 min fast, `now()` follows GPS time and keeps running between fixes; a later change of the device's clock changes nothing; without GPS it takes network time, then the device's (Review Focus 1).
- [ ] `estimate.test.ts`: 90 s after a fix it is still `gps`; from 2 min on `estimated`; 6 h at 12 kn on course 090 from 0°N 0°E is 1°12' east; it stops moving at 24 h and says `last-known`; a stopped ship stays put; below 1 knot the bow keeps its last heading; crossing 180° stays continuous; `radiusNm` grows from the accuracy by `hours * (0.5 + 0.12 * speedKn)`; a typed position counts as a fix; asking for a time ahead gives an estimate, never `gps`.
- [ ] `position-sheet.test.ts`: `18 42.1 N 065 10.4 E` parses; 60 minutes, 91 degrees and empty fields each give their own message.
- [ ] Implement. GPS request: every second while the page is visible, high accuracy, provider `gps` only. The card says `GPS ok`, `Estimated, no GPS for 2 h 10 min`, `Typed 14:05` or `Last known, 26 h ago`. The circle is drawn when it is larger than the ship on screen.
- [ ] First start: the ship's name (kept on the device), "not for navigating the ship", then Android's own question for the position. Refused or without a chip: the card offers **Type position**.
- [ ] On the simulated tablet, `adb emu geo fix` moves the ship. Commit.

### Task 3: Recording, the track and the phone check

**Files:** Create `Track.kt`, `Recorder.kt`, `DevicePlugin.kt`, `src/native/device.ts`, `src/ship/track.ts`, `src/ui/phone-check.ts`; modify `src/map/route-layer.ts`; tests `TrackTest.kt`, `RecorderTest.kt`, `track.test.ts`

**Interfaces:**
- Consumes: `Fix`, `FixFilter`, `TrueTime`.
- Produces: `enum class Who { SHIP, ME }`, `class Track(context) { fun add(fix: Fix, who: Who); fun since(time: Long): List<Fix>; fun reassign(from: Long, who: Who); fun cabin(from: Long, to: Long): Cabin }` with `Cabin(tries: Int, found: Int, longestGapMin: Int)`; `RouteLayer.setPath(path: [lon, lat, miles][])`; `thin(track: Fix[], degrees: number): Fix[]`; `DevicePlugin.facts(): { model, android, memoryGb, webView, gps, gyroscope, rotation, camera, battery }`.

- [ ] `TrackTest` (Robolectric): positions survive a restart; `cabin` counts a try for every 5 minutes of recording and a find for each that brought a position; time when Android had stopped the recorder counts as neither (Review Focus 5).
- [ ] `RecorderTest`: starting shows a silent notification without the ship's name; after a restart of the device or an update of the app, a notification offers to start again (Review Focus 5); stopping ends the service.
- [ ] `track.test.ts`: `thin` keeps the ends and every point more than the given distance off the line; a gap over 6 hours is not joined with a full line; 180° is crossed the short way.
- [ ] Implement. Location service with a 5-minute high-accuracy request. Ask for notifications and for unrestricted battery use when the owner first turns recording on, each with one sentence why.
- [ ] **Phone check** in the menu: GPS (satellites seen and used, time to the first fix), gyroscope moving as the device turns, camera, web engine, smoothness test, how often GPS worked while recording, and one button that copies it all without the position.
- [ ] On the simulated tablet: recording saves positions with the screen off. Commit.

### Task 4: Weather straight from the source

**Files:** Create `src/weather/{sources,catalogue,vault,om-file,shape,source,plan}.ts`, `source.worker.ts`, `tests/fixtures/weather/` with its generator; modify `src/weather/grid.ts`; tests `catalogue.test.ts`, `vault.test.ts`, `shape.test.ts`, `source.test.ts`, `plan.test.ts`, `grid.test.ts`

**Interfaces:**
- `type LayerId = 'wind' | 'gusts' | 'waves' | 'swell' | 'currents' | 'rain' | 'clouds' | 'air' | 'sea' | 'pressure' | 'deck'` (`deck`: clouds as seen from space). `type Opinion = 'first' | 'second'`.
- `RECIPES: Record<LayerId, { first: Recipe; second?: Recipe }>`, `interface Recipe { model: ModelId; vars: string[]; cell: number; sea?: true }`. First: ECMWF for wind, rain, clouds, air, pressure and waves; NOAA for gusts and swell; Météo-France for currents and sea temperature; JMA for the deck. Second: NOAA for everything it has.
- `interface Box { west; south; east; north }` (east may pass 180), `wantedBox(view: Box, had?: Box): Box` on whole 8-degree tiles. `Grid` keeps its shape; one narrower than 360 degrees does not go round.
- `class Catalogue { steps(layer, opinion): number[]; file(layer, opinion, time): { url; run; hours } }`, made by `newest(get, now)`. Later days that the newest run lacks come from the last long run.
- `interface Vault { read(file, from, to): Promise<Uint8Array | null>; write(file, from, bytes, kept): Promise<void>; forget(files): Promise<void> }` (IndexedDB, and in memory for tests).
- `class WeatherSource { constructor(get, vault, now); open(tell): Promise<void>; frame(ask: Ask): Promise<Frame>; save(plan: SavePlan, tell): Promise<Saved>; used(month): number }`, `interface Ask { layer; opinion; time; box; }`, `interface Frame { time; grid: Grid; run: number; saved: boolean; value; u?; v?; period?; seen? }`.
- `planFor(place, level: 'normal' | 'low', now): SavePlan`.

- [ ] Fixtures: tiny forecast files made with the public `omfiles` package, in which each value is its own longitude or latitude, so a wrong cell shows at once.
- [ ] `grid.test.ts`: outside a window is no data; a window from 170 to 200 answers for -170 (step 0's Review Focus 1 stays green).
- [ ] `catalogue.test.ts`: a 6-day run is continued by the last long run; steps are 3 hours for 3 days, then 6; a login page instead of a list throws (Review Focus 3); a run still being written is not used.
- [ ] `vault.test.ts`: part of a kept range is found; `forget` leaves other files alone; a full disk does not stop the reading.
- [ ] `source.test.ts` against a fake server with ranges: a window gives the right value in every cell, also across 180° and at the poles; the second read of the same window makes no request; without a connection the kept window still answers with `saved: true`, and a place outside it is no data; a cut-off or wrong-sized answer is refused and asked again.
- [ ] `shape.test.ts`: moved over from the tool of step 0 with the same numbers, now also for windows that do not go round.
- [ ] `plan.test.ts`: normal is 48 x 48 degrees, shifted ahead of a moving ship, 7 days, 40 steps; low is 32 x 32 degrees, 5 days.
- [ ] Measure on real files in Chromium with 300 ms delay: wind for a 48-degree view within 1.5 s and under 0.6 MB a step; a normal save at most 25 MB. Commit.

### Task 5: Weather on the screen

**Files:** Modify `src/weather/{store,conditions,layers,pressure}.ts`, `src/map/{field-layer,flow-layer,light-layer}.ts`, `src/globe.ts`, `src/clock.ts`, `src/app.ts`, `src/ui/{panels,readings,status,loading}.ts`; tests alongside

**Interfaces:**
- `class WeatherStore { constructor(ask: (a: Ask) => Promise<Frame>); look(view: Box): void; pair(layer, ms): Pair | null; near(lon, lat): PairSource; opinion: Opinion; range: Range }`, `interface PairSource { pair(layer, ms): Pair | null }`. Both frames of a pair share one grid: `pair.a.grid`.
- `Clock.setRange(range)`, `Ui.setRange(range, days)`, `LAYERS` gains `gusts`, `air`, `sea` and a scale that may start below zero.

- [ ] `store.test.ts`: the old window stays while the new one loads; moving inside the window asks for nothing; a window is never mixed with another in one pair; the step after next is asked for while playing.
- [ ] `clock.test.ts`: when the range moves on, a live clock stays live and a picked time stays where it was.
- [ ] `pressure.test.ts`: no high or low is marked at the edge of a window.
- [ ] The two faults left from step 0, each with a test first: in Clouds the flag reads the clouds and not the rain; "No connection" stays until every waiting download is through.
- [ ] Implement. Gusts are drawn with the lines of the wind. Layer buttons on a phone: Wind, Waves, Swell, Currents, Rain, More; a tablet shows all. The name of the source is a button that changes to the second opinion. Tapping the card shows gusts, clouds, air and sea temperature too.
- [ ] Tests on the built page use real files recorded on the first run and played back after that. Screens at all four sizes, for all nine layers, across 180° and with the connection cut. Commit.

### Task 6: Saved for when there is no internet

**Files:** Create `saver.html`, `src/saver.ts`, `SaveJob.kt`, `SaverPlugin.kt`, `src/native/saver.ts`, `src/ui/settings.ts`; tests `saver.test.ts`, `SaveJobTest.kt`

**Interfaces:**
- `runSave(source, place, level, tell): Promise<Saved>` with `Saved { at; bytes; complete; until; box }`; one at a time across all pages (Web Locks).
- `SaverPlugin`: `plan({ level })`, `last(): { at, ok, bytes, closed }`; `SaveJob` runs every 6 hours, skips when the last save is under 10 hours old or the network is not WiFi, and stops after 9 minutes to go on next time.

- [ ] `saver.test.ts`: a save cut off half way goes on without loading anything twice; the last complete save stays until the new one is complete; saves and views both count towards the month; a login page leaves the old save alone (Review Focus 3).
- [ ] `SaveJobTest`: over a SIM card it does nothing; **Only when I press Save** cancels the job; a hidden page that crashes ends the job as failed and does not take the app down.
- [ ] Implement. Settings show Normal, Low, Only when I press Save, **Save now** with progress, what is saved and until when, and this month's use.
- [ ] The simulated tablet cannot run web pages, so the owner's device proves the hidden page: the settings and the phone check show "saved at 06:12 with the app closed" or why not. Commit.
- [ ] **First app file to the owner**, with the signing key, how to install it, and what to check: the phone check, GPS in the cabin, and whether saving works with the app closed.

### Task 7: On board, ashore, left

**Files:** Create `tools/build-ports.mjs` (water part), `Water.kt`, `ShipLog.kt`, `src/ui/whereabouts.ts`; modify `Recorder.kt`, `PositionPlugin.kt`; tests `WaterTest.kt`, `ShipLogTest.kt`

**Interfaces:**
- `class Water(tiles) { fun at(lat: Double, lon: Double): Ground }`, `Ground { WATER, LAND, UNKNOWN }`. 40 m cells around ports that take tankers, from ESA WorldCover. Land only when the cell and its eight neighbours are land. Without a port map, only open sea is known.
- `class ShipLog(water, saved) { fun add(fix: Fix): News?; fun choose(mode: Mode, now: Long); val eager: Boolean; val state: State }`, `News { WentAshore, Sailed, BackAboard, NotSure, StillAway }`.

- [ ] `WaterTest`: in Houston, Rotterdam, Singapore, Antwerp and Fujairah known berths and channels are water or unknown and known streets are land.
- [ ] `ShipLogTest` with made-up but realistic tracks: a taxi from the berth gives `WentAshore` within 1.5 km and the ship stays at the berth; sailing down the Houston channel and through the Kiel Canal never does (Review Focus 4); leaving over water gives `Sailed`; a launch from the anchorage and then a taxi puts the ship back at its anchorage; swinging at anchor changes nothing; back within 300 m of the berth for 10 min gives `BackAboard`; out at sea while ashore gives `Sailed`; unclear after 5 km gives `NotSure`, and until answered the ship shows as last known; 24 hours ashore gives `StillAway` once.
- [ ] One tap on the notification takes back the decision and moves the positions since then to the ship or the owner.
- [ ] Implement. While `eager`, the recorder asks for a position every 20 s for at most 10 minutes; ashore every 10 minutes and nothing goes into the track. The menu switches by hand and has **I've left this ship**.
- [ ] On the simulated tablet: a track played with `geo fix` shows the notification and both answers. Commit.

### Task 8: Day, night, red, Find and the rest of the menu

**Files:** Create `tools/build-ports.mjs` (names part), `src/ui/{light,find,sheets}.ts`; modify `src/ui/ui.css`, `src/ui/panels.ts`, `src/ui/about.ts`, `src/map/field-layer.ts`; tests `light.test.ts`, `find.test.ts`, `data.test.ts`

**Interfaces:**
- `screenFor(sunAltitude: number): 'day' | 'night' | 'red'` (day above 0°, red below -12°), `class Finder { search(text: string, near?: Place): Hit[] }`, `interface Hit { name; country; kind: 'port' | 'city'; lon; lat }`.

- [ ] `light.test.ts`: the three screens at 10°, -6° and -20°; a locked screen stays; in red nothing on the page has green or blue in it, checked on a real screenshot.
- [ ] `find.test.ts`: every port of the owner's trade that section 16 of the design names is found by name; `yosu` and `yeosu` both work; accents do not matter; ports come before cities, and near ones before far ones of the same name.
- [ ] Implement. The colours of the weather become one rising red scale in red. Ports from the World Port Index plus our own list of tanker ports it lacks; cities from Natural Earth.
- [ ] Settings > Data sources: each service, reachable or not, last update, and a problem report without the position. Settings > Credits: every source that asks for it. Commit.

### Task 9: Check and hand over

- [ ] All unit, Kotlin and picture tests, type check, both builds. Start-up to the planet with the ship within 5 s with the processor slowed four times.
- [ ] Airplane run in Chromium: save, cut the connection, reload: planet, ship, all layers and Find work and state their age.
- [ ] Search the built app file and the repository for anything private.
- [ ] Send the app file with what to check: "Position against the bridge, how often GPS works in the cabin, battery."
- [ ] Write the decisions down like in step 0. Commit and push.
