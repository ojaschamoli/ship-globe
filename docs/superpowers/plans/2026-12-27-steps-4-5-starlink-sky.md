# Steps 4 and 5: Starlink and Sky — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The tabs Starlink and Sky become real pages: every Starlink satellite moving around the planet with the next ones the owner can see, and the constellations wherever the owner points the device.

**Architecture:** A worker holds the satellite list and works out orbits (SGP4) and passes; the graphics chip moves the satellites between two answers of the worker. Starlink is a mode of the existing planet, like the replay. Sky is a canvas of its own with our own WebGL drawing, a second canvas for names, and a video behind both in Camera.

**Tech Stack:** TypeScript, WebGL 2, MapLibre custom layer, satellite.js 7.2.0, astronomy-engine, d3-celestial data, Kotlin for the alert and the lens.

**Spec:** docs/superpowers/specs/2026-12-24-ship-globe-design.md, sections 6 (Starlink) and 7 (Sky). The owner asked for these two steps before step 3, and for less depth than before.

## Global Constraints

- "The ship's name, its position and any keys stay on the owner's phone and never go in here." No names or positions in requests, notifications, problem reports, tests or commits.
- "With no internet, every page still opens and says how old its data is." Never over a SIM card.
- Times in UTC, with ship time beside them once it is set. Knots, nautical miles, degrees. Heights of satellites in km.
- Screens 360×800, 412×915, 800×1280, 1280×800; touch targets at least 48 px; the red screen shows nothing green or blue.
- App file at most 25 MB (22.97 now).
- CelesTrak: one download a day at most, CSV (`FORMAT=csv`), stop at any answer but 200 and wait, keep the last good list.
- "A satellite counts only if the sky is dark (sun at least 6° below the horizon), the satellite is in sunlight, and it climbs at least 20° high." "Easy means a train or brighter than magnitude 4. Binoculars means magnitude 4 to 7." "A train is ten or more satellites from one recent launch following the same path within 10 minutes." "After 5 days without an update, times are marked approximate."
- No compass anywhere. "Before the first Align the sky is marked 'direction not set'. A reminder to align again appears after 15 minutes."

## Review Focus

1. The list has never been loaded, or CelesTrak refuses: the page says so and still shows the planet; no quick retry.
2. Nights that never get dark (high summer in the north): the list says that nothing can be seen, not an empty panel.
3. No position yet, or ashore: Starlink and Sky use the owner's own place, or say that they need a position.
4. No gyroscope, no camera, or the owner refuses the camera: Sky still works by finger.
5. The device is turned (portrait, landscape) in Camera: stars and picture stay together.

---

### Task 1: The satellite list

**Files:** Create `src/starlink/list.ts`, `src/starlink/launches.ts`, `src/starlink/supply.ts`; test `tests/unit/starlink-list.test.ts`, data `tests/unit/starlink-sample.csv` (24 real rows).

**Interfaces — Produces:**
- `interface Sat { name: string; id: number; launch: string /* '2026-292' */; omm: OMMJsonObjectV3-like record }`, `readList(csv: string): Sat[]` (columns by name; throws on a wrong header or fewer than half good rows)
- `launchDay(launch: string): { ms: number; about: boolean }`, `standard(sat: Sat, now: number): number` (magnitude at 1,000 km)
- `class Supply { constructor(vault, get, wifi, now); list: { at: number; text: string } | null; read(); look(): Promise<boolean>; trouble }`, `listAge(at, now): { text: string; approximate: boolean }`

- [ ] Tests: reads the 24 rows; a column more or in another order does no harm; a web page instead of a list throws; `launchDay('2026-292')` is 21 December 2026 and not about; `launchDay('2027-010')` is about 12 January 2027; standard magnitudes 5.17 when launched less than 30 days ago, 7.22 later for numbers from 30000, 6.65 from 40000; `look()` asks once in 20 hours, not without WiFi, not again for 12 hours after a 403, again after 30 minutes when the connection broke; approximate after 5 days.
- [ ] Implement, run, commit.

### Task 2: Orbits

**Files:** Create `src/starlink/orbit.ts`; test `tests/unit/orbit.test.ts`. Install `satellite.js@7.2.0`.

**Interfaces — Produces:** map axes as in `src/astro/sun.ts`, lengths in Earth radii (6371 km), not turned with the Earth.
- `class Orbits { constructor(sats: Sat[]); states(ms): Float32Array /* x y z vx vy vz per satellite, per second; NaN when decayed */; around(i, ms): Float32Array }`
- `moved(states, i, seconds): Vec3` (with gravity), `eyeAt(lon, lat, ms): Eye { at, up, north, east }`, `lookAt(eye, sat): { azimuth, altitude, range /* km */ }`, `sunlit(sat, sun): boolean`

- [ ] Tests: the SGP4 answer equals satellite.js's own look angles for one satellite, time and place within 0.02°; `moved` after 30 s is within 0.1 km of a new answer; a satellite behind the Earth is dark, one before it is lit.
- [ ] Implement, run, commit.

### Task 3: Passes and their words

**Files:** Create `src/starlink/passes.ts`, `src/starlink/fleet.worker.ts`, `src/starlink/fleet.ts`, `src/ui/starlink-text.ts`; test `tests/unit/passes.test.ts`, `tests/unit/starlink-text.test.ts`.

**Interfaces — Produces:**
- `interface Pass { count: number; from, top, to: Spot { ms, azimuth, altitude }; until: number; magnitude: number; easy: boolean; satellites: number[] }`
- `findPasses(sats, orbits, track: { from, step, lon[], lat[] }, from, until): Pass[]`
- `class Fleet { load(text): Promise<number>; states(ms); passes(...); orbit(i, ms); sats }`
- `whereText(spot, course)`, `passTitle(pass)`, `skyText(cloud)`

- [ ] Tests: every pass found agrees with a slow search that asks SGP4 every 10 s; none with the sun above −6°, the satellite in the shadow or below 20°; 12 satellites in a row are one train, 9 are not; the best six for binoculars, ten minutes apart; polar summer gives none; words for port, starboard, ahead and astern.
- [ ] Implement, run, commit.

### Task 4: The Starlink page

**Files:** Create `src/map/satellite-layer.ts`, `src/starlink-desk.ts`, `src/ui/starlink-panel.ts`; modify `src/app.ts`, `src/globe.ts`, `src/ui/panels.ts`, `src/ui/ui.css`, `src/ui/about.ts`, `src/ui/sources-sheet.ts`; test `tests/unit/satellite-layer.test.ts`, picture test `starlink`.

- [ ] Tabs change the page; the planet without weather or clouds, all satellites moving, those above the horizon lit; count, list, tapped satellite with name, launch date, height, speed and distance, and its orbit; age of the list; Back leaves the page.
- [ ] Picture tests on all four screens, with a made-up CelesTrak; commit.

### Task 5: The alert

**Files:** Create `src/native/alert.ts`, `android/.../alert/AlertPlugin.kt`, `Alerts.kt`; modify manifest, `src/saver.ts`, `SaveJob.kt`; test `AlertsTest.kt`, `tests/unit/alerts.test.ts`.

**Interfaces:** `alertsFor(passes, course, now): { at: number; title: string; text: string }[]`; plugin `Alert.set({ alerts })`, `Alert.allow()`.

- [ ] Off by default; ten minutes before each Easy one of the next 24 hours; set again whenever the list of passes changes, by the job that saves the forecast while the app is closed, and after a restart of the device. The words name no ship and no position.

### Task 6: What is in the sky

**Files:** Create `tools/build-sky.mjs`, `src/sky/chart.ts`, `src/sky/stories.ts`; test `tests/unit/chart.test.ts`.

**Interfaces:** `loadChart(): Promise<Chart { constellations: { id, name, english, at: Vec3, lines: Vec3[][] }[]; names: { name, at, magnitude }[] }>`, Milky Way picture `milky.webp`; `STORIES: Record<id, string>`; `bestMonths(ra, dec, lat): string`.

- [ ] Tests: 88 constellations with lines, name, English name and story; Orion is best in January and February evenings; never up at a latitude that cannot see it.

### Task 7: Dark sky

**Files:** Create `src/sky/look.ts`, `src/sky/paint.ts`, `src/sky/names.ts`, `src/sky/bodies.ts`, `src/sky-desk.ts`, `src/ui/sky-panel.ts`; test `tests/unit/look.test.ts`, `tests/unit/bodies.test.ts`, picture test `sky`.

**Interfaces:** `interface Aim { azimuth, altitude, roll }`, `basis(aim): [right, up, back]`, `aimOf(basis)`, `project(basis, fov, size, to)`, `drag(aim, dx, dy, perPixel)`.

- [ ] Stars, Milky Way, lines, names, planets, Moon with its phase, Sun, horizon with compass points and the bow, satellites that can be seen now; turn with a finger, pinch; tap a constellation for story and best months; a pass from the Starlink page drawn at its own time.

### Task 8: Motion and Align

**Files:** Create `src/sky/motion.ts`; modify `src/sky-desk.ts`; test `tests/unit/motion.test.ts`.

**Interfaces:** `basisOf(alpha, beta, gamma, screenAngle)`, `class Motion { tell(event); basis; whole /* knows how it is turned */ }`, `turnFor(target, seen): number`.

- [ ] Align by Moon, star and ship; "direction not set"; a target whose height does not fit is refused; reminder after 15 minutes; without a gyroscope only the tilt follows.

### Task 9: Camera

**Files:** Create `src/sky/lens.ts`; modify `DevicePlugin.kt` (field of view of the main camera), manifest; test `LensTest.kt`, `tests/unit/lens.test.ts`.

**Interfaces:** `Facts.lens: number | null` (degrees along the long side of a 4:3 picture), `coverFov(lens, video, box): number`.

- [ ] Live picture behind lines and names, the same angle for both; refused or missing camera leads to Dark sky with a line that says why.

### Task 10: Check and hand over

- [ ] All unit tests, all Android tests, picture tests of the two pages and of `open`, `planet`, `weather`, `controls`; privacy check; decisions file; ask for celestrak.org and compare the real list; signed app file.
