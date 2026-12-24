# Step 0: Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A private web page the owner opens on their tablet or phone, where a realistic planet turns into a Windy-style weather screen on zooming in, with real forecast data and a sample ship under way.

**Architecture:** One MapLibre map does everything. Photos, coastlines and names are ordinary map layers. Sky, daylight, weather colours and moving lines are our own WebGL layers inside that map, so they stay correct while the planet flattens. Two build tools turn public data into small files; the page reads only its own files.

**Tech Stack:** TypeScript, Vite, Vitest, MapLibre GL JS 6, astronomy-engine, Playwright (installed on the machine) for screenshots. Build tools only: @openmeteo/file-reader, searoute-ts, shapefile, geojson-vt, vt-pbf, sharp.

**Spec:** `docs/superpowers/specs/2026-12-24-ship-globe-design.md` (sections 3, 4 Weather, 8, 13 step 0)

## Global Constraints

- "No Windy name, logo, icons or code."
- "Knots, nautical miles, metres, °C and hPa." English. Position as degrees and decimal minutes.
- "stay above 30 frames a second", by lowering quality automatically.
- "The ship's name, its position and any keys stay on the owner's phone and never go in here." The page shows a made-up ship called SAMPLE SHIP.
- Wind colours "run from blue (calm) through green, yellow and red to purple (storm)"; the colour key is always visible in the weather view.
- Works at 360 x 800, 412 x 915, 800 x 1280 and 1280 x 800. Touch targets at least 48 px. Fade zooms scale with the screen, because a planet that fills a phone is small on a tablet.
- The page makes no request to any other site. At most 250 files and 60 MB in all; first view under 8 MB.
- Generated data (`public/data/`) is not committed. The tools that make it are.

## Review Focus

1. The view crosses 180° longitude (mid Pacific): colours, lines and routes carry on without a seam or a line across the world. (Tasks 3, 6, 7)
2. The connection drops or crawls while the owner drags the time: the last loaded weather stays, a "loading" note shows, nothing goes blank. (Task 3)
3. The tablet is turned or the window resized: panels re-flow and the fade still happens at the right point. (Tasks 5, 8)
4. The link is opened days later: "now" is held inside the saved forecast and the page says how old it is. (Task 3)
5. Android drops the graphics context while the page is in the background, or the browser has no WebGL 2: the map comes back, or a plain message shows. (Task 9)

## Files

```
tools/build-weather.mjs   forecast -> public/data/weather/
tools/build-planet.mjs    photos, lights, coastlines, names, stars, voyage -> public/data/planet/
src/data/pack.ts          weather file format: encode, decode
src/data/tilepack.ts      many tiles in one file, served to MapLibre
src/weather/grid.ts       read a value at a place
src/weather/store.ts      load frames when needed, blend between two times
src/weather/layers.ts     the seven layers: names, units, colour ramps, line style
src/map/journey.ts        zoom -> how much planet, how much weather
src/map/style.ts          MapLibre style: photo, land, coast, names, track, ship
src/map/gl.ts             shader and mesh helpers shared by our layers
src/map/sky-layer.ts      stars and the blue halo behind the planet
src/map/light-layer.ts    night, city lights, clouds, sun glint, haze
src/map/field-layer.ts    weather colours and pressure lines
src/map/flow-layer.ts     draws the moving lines
src/flow/particles.ts     moves them
src/astro/sun.ts          where the sun is overhead, sky rotation
src/ship/voyage.ts        where the sample ship is at any time
src/ui/*.ts, src/ui/ui.css  panels
src/quality.ts            picks and adjusts quality; smoothness test
src/main.ts               wires it together
tests/unit/*.test.ts, tests/visual/shots.mjs
```

---

### Task 1: Project and weather file format

**Files:** Create `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `src/data/pack.ts`, `tests/unit/pack.test.ts`

**Interfaces:**
- Produces: `interface Band { min: number; max: number; wrap?: boolean }`, `encodeFrames(frames: Float32Array[][], width: number, height: number, bands: Band[]): Uint8Array`, `decodeFrames(bytes: Uint8Array, width: number, height: number, bands: Band[], steps: number): Float32Array[][]` (outer index step, inner index band), `gunzip(bytes: ArrayBuffer): Promise<Uint8Array>`. Byte 0 means no data (decoded as `NaN`) except in `wrap` bands, which use all 256 values for 0 to 360. Each byte is stored as the difference from a median predictor of its left and upper neighbours, modulo 256.

- [ ] Write `pack.test.ts`: a 5 x 4, two-band, two-step round trip returns every value within `(max - min) / 254 / 2`; `NaN` returns `NaN`; values outside the range are held at its ends; a wrap band returns 359 within 1.5 of 359.
- [ ] Run `npx vitest run tests/unit/pack.test.ts`; expect failure, module missing.
- [ ] Implement `pack.ts`; run again; expect pass. Commit.

### Task 2: Real data

**Files:** Create `tools/build-weather.mjs`, `tools/build-planet.mjs`, `tests/unit/data.test.ts`

**Interfaces:**
- Consumes: `encodeFrames`.
- Produces `public/data/weather/manifest.json`: `{ made: string, layers: { [id]: { source: string, run: string, width, height, lat0, latStep, lon0, lonStep, bands: Band[], times: string[], perFile: number, files: string[] } } }` for ids `wind` (u, v m/s), `waves` and `swell` (height m, direction from in degrees, period s), `currents` (u, v m/s), `rain` (mm/h), `clouds` (%), `pressure` (hPa).
- Produces `public/data/planet/`: `photo.pack` and `photo-detail.pack` (512 px WebP tiles, levels 0 to 3 and 4), `land.pack` (vector tiles, levels 0 to 6, layers `land`, `coast`, `border`, `place`), `lights.webp` (4096 x 2048: red = city lights, green = water), `stars.json` (`[ra, dec, mag, bv][]`), `voyage.json` (`{ from, to, departed, speedKn, line: [lon, lat][] }`).

- [ ] Write `data.test.ts` (skipped when the data has not been built): every file in the manifest exists; decoded wind stays under 100 m/s; global mean rain is between 0.05 and 0.25 mm/h; at least 25 % of wave cells are land; times are 6 hours apart (24 for currents) and cover 10 days.
- [ ] Implement both tools. Weather: newest complete 00Z or 12Z ECMWF run, half-degree grid, quarter-degree for currents, 41 six-hourly steps, four steps to a file. Planet: Blue Marble tiles from the public S3 copy, night lights from `three-globe`, shapes from Natural Earth, a Singapore to Fujairah route from `searoute-ts`.
- [ ] Run both tools, then the test; expect pass. Print total size; expect under 55 MB. Commit the tools.

### Task 3: Reading the weather

**Files:** Create `src/weather/grid.ts`, `src/weather/store.ts`, `tests/unit/grid.test.ts`, `tests/unit/store.test.ts`

**Interfaces:**
- Produces: `interface Grid { width; height; lat0; latStep; lon0; lonStep }`, `sampleGrid(g: Grid, a: Float32Array, lon: number, lat: number): number` (bilinear, any longitude, `NaN` only when the nearest cell has no data), `class WeatherStore` with `static open(base: string, fetcher?: typeof fetch): Promise<WeatherStore>`, `range(layer): [number, number]`, `clampTime(ms: number): number`, `ageHours(now: number): number`, `pair(layer: LayerId, ms: number): { a: Frame; b: Frame; mix: number; exact: boolean } | null`, `prefetch(layer, ms): void`, `onChange(cb): void`; `interface Frame { time: number; value: Float32Array; u?: Float32Array; v?: Float32Array }`. `value` is what gets coloured (speed, height, rain, cover, pressure). `u`, `v` point where the thing moves to.

- [ ] Write `grid.test.ts`: exact at a cell; halfway is the mean; longitude 180.25, -179.75 and 540.25 agree; between the last and first column blends both (Review Focus 1); one missing neighbour is ignored, missing nearest gives `NaN`.
- [ ] Write `store.test.ts` with a fake fetcher: `pair` before loading is `null` and starts one request; after loading it brackets the time with the right `mix`; a failed request keeps returning the last good pair with `exact: false` and is retried on the next call after 3 s (Review Focus 2); `clampTime` holds a date after the end at the end and `ageHours` grows (Review Focus 4); wave direction 270 (from the west) gives `u > 0`.
- [ ] Implement; run; expect pass. Commit.

### Task 4: Sun, stars and voyage

**Files:** Create `src/astro/sun.ts`, `src/ship/voyage.ts`, `tests/unit/sun.test.ts`, `tests/unit/voyage.test.ts`

**Interfaces:**
- Produces: `sunDirection(ms: number): Vec3` and `skyRotation(ms: number): number` in MapLibre's planet axes (x = 90° E, y = north, z = 0° E); `class Voyage { constructor(data); at(ms): { lon; lat; course; speedKn; done: number }; track(ms): [number, number][]; route(ms): [number, number][]; eta: number; distanceNm: number }`; `formatPosition(lat, lon): [string, string]` such as `18°42.1'N`, `065°10.4'E`.

- [ ] Write the tests: at 2026-12-21T20:50Z the sun's latitude is -23.44 within 0.02; at 12:00 UTC on 2026-04-15 its longitude is within 0.2° of 0; `at(departed)` is the start; after 24 h at 12.5 kn it has covered 300 nm within 1; past the end it stays at the port; course on a due-west leg is 270; a route crossing 180° never jumps more than 1° between points (Review Focus 1); `formatPosition(-0.5, -65.1733)` is `00°30.0'S`, `065°10.4'W`.
- [ ] Implement; run; expect pass. Commit.

### Task 5: The planet

**Files:** Create `src/data/tilepack.ts`, `src/map/journey.ts`, `src/map/gl.ts`, `src/map/style.ts`, `src/map/sky-layer.ts`, `src/map/light-layer.ts`, `src/main.ts`, `tests/unit/journey.test.ts`, `tests/unit/tilepack.test.ts`, `tests/visual/shots.mjs`

**Interfaces:**
- Produces: `readPack(buf: ArrayBuffer): Map<string, Uint8Array>` keyed `z/x/y`; `journeyFor(width: number, height: number): { fit: number; fadeStart: number; fadeEnd: number; flatStart: number; flatEnd: number }` with `fit = log2(min(width, height) * 0.86 * PI / 512)`, `fadeStart = fit + 1.3`, `fadeEnd = fit + 2.2`, `flatStart = fit + 3`, `flatEnd = fit + 4`; `weatherAmount(zoom, journey): number` (smooth 0 to 1); `SkyLayer`, `LightLayer` implementing `CustomLayerInterface` with `setTime(ms)` and `setAmount(planet: number)`; `buildStyle(journey, …): StyleSpecification`.

- [ ] Write `journey.test.ts`: phone 360 x 800 gives `fit` 0.92 and tablet 800 x 1280 gives 2.07 (within 0.02); turning the tablet changes nothing; `weatherAmount` is 0 at `fadeStart`, 1 at `fadeEnd` and never decreases. `tilepack.test.ts`: write then read returns the same bytes.
- [ ] Implement. Sky: real star positions at infinity through the planet matrix, halo from the closest distance of each view ray to the planet, bright only where the sun shines. Light: night at 6 to 12° below the horizon, lights only at night and dimmed by cloud, clouds from the forecast with fine noise for texture, glint on water only, haze towards the edge.
- [ ] `shots.mjs` opens the built page at the four sizes, waits for `window.__ready`, saves screenshots, and fails on any console error or any request to another host.
- [ ] Look at the screenshots: day side, night side, terminator, no holes at the poles. Commit.

### Task 6: Weather colours

**Files:** Create `src/weather/layers.ts`, `src/map/field-layer.ts`, `tests/unit/layers.test.ts`

**Interfaces:**
- Produces: `LAYERS: Record<LayerId, { label; unit; toUnit(v): number; ramp: [number, string][]; ticks: number[]; line: 'streak' | 'crest' | 'none'; seaOnly: boolean }>`, `rampColors(id): Uint8Array` (256 x RGBA), `beaufort(kn: number): number`, `class FieldLayer { setFrames(pair, grid); setLayer(id); setAmount(n); setPressure(pair | null, grid) }`.

- [ ] Write `layers.test.ts`: every ramp ascends and covers its ticks; wind hue goes blue, green, yellow, red, purple at 4, 14, 24, 34 and 55 kn; 10 m/s is 19.4 kn; `beaufort` gives 0, 5, 8, 12 at 0.5, 20, 36, 70 kn.
- [ ] Implement: values in half-float textures, smooth (cubic) sampling, blend between two times, longitude wraps, sea-only layers covered by the dark land fill. Pressure lines every 4 hPa drawn in the same shader.
- [ ] Screenshots of each layer at zoom `fadeEnd` over the Indian Ocean and centred on 180° (Review Focus 1). Commit.

### Task 7: Moving lines

**Files:** Create `src/flow/particles.ts`, `src/map/flow-layer.ts`, `tests/unit/particles.test.ts`

**Interfaces:**
- Produces: `class Particles { constructor(max: number, random?: () => number); setCount(n); step(dt: number, sample: (lon, lat, out: [number, number]) => boolean, spawn: (out: [number, number]) => boolean, degPerMs: number): void; readonly row: Float32Array }`. `row` holds x, y (Mercator 0 to 1, longitude not wrapped), opacity and speed for each particle. `FlowLayer` keeps the last 20 rows in a float texture and draws each line as one ribbon.

- [ ] Write `particles.test.ts`: 10 m/s eastward for 1 s at the equator moves `10 * degPerMs` degrees east; at 60° N it moves twice as many degrees; opacity is 0 at birth and at death; a particle over no data is reborn; crossing 180° keeps x continuous (Review Focus 1).
- [ ] Implement: 20 steps a second with drawing blended between steps, about one line per 330 square px, same speed on screen at every zoom, birth points picked on the screen and kept only where they land on the planet. Waves and swell use short curved crests at right angles to their travel.
- [ ] Two screenshots 0.5 s apart differ inside the map; no line spans more than 25 % of the screen. Commit.

### Task 8: Ship and controls

**Files:** Create `src/ui/ui.css`, `src/ui/panels.ts`, `src/ui/timeline.ts`, `src/ui/icons.ts`; modify `src/map/style.ts`, `src/main.ts`; create `tests/unit/timeline.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces: `timeToX(ms, range, width)`, `xToTime(x, range, width)`, `dayTicks(range): { ms; label }[]`; panels listed below, each taking plain values and callbacks.

- [ ] Write `timeline.test.ts`: `xToTime(timeToX(t)) === t` within a minute; 10 days give 10 or 11 ticks labelled like `Fri 25`.
- [ ] Implement the panels: ship card (name, speed, course, position, wind and waves where it is), layer buttons on the right, pressure switch, colour key, time slider with Play, tabs (Starlink and Sky say which step they arrive in), planet button, ship button, menu.
- [ ] Playing or dragging the time moves the weather, the daylight and the ship along its route together. Tapping the ship flies one view closer. Tapping elsewhere drops a pin with the values there.
- [ ] Screenshots at all four sizes, planet and weather, and again after turning the tablet without reloading (Review Focus 3): nothing overlaps, nothing is cut off, targets at least 48 px. Commit.

### Task 9: Smoothness

**Files:** Create `src/quality.ts`, `tests/unit/quality.test.ts`; modify `src/main.ts`, `src/ui/panels.ts`

**Interfaces:**
- Produces: `LEVELS: { pixelRatio: number; lines: number; cloudDetail: number }[]`, `nextLevel(level: number, fps: number, secondsAtLevel: number): number`, `runSmoothnessTest(map, …): Promise<{ average: number; slowest: number; level: number }>`.

- [ ] Write `quality.test.ts`: under 32 fps for 1.5 s drops one level; over 55 fps for 10 s raises one; between them nothing changes; levels never leave the list.
- [ ] Implement, plus a 12 s automatic flight in the menu that reports average and slowest frames, screen size and graphics chip, with a Copy button. Recover from a lost graphics context, and show a plain message when WebGL 2 is missing (Review Focus 5). Check both with a forced context loss and with WebGL disabled.
- [ ] Commit.

### Task 10: Check and publish

- [ ] Run all unit tests, type check, build, and the screenshots on the built page.
- [ ] Open the build under the same rules as the published page (own files only, sandboxed frame).
- [ ] Publish as a private page. Give the owner the link and the two questions from the spec: "Is this the look? Is it smooth on this phone?"
- [ ] Commit and push.
