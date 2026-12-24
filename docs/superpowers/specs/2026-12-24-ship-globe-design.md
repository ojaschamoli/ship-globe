# Ship Globe: app design

24 December 2026. Approved by the owner on the same day.

> This repository is public. The ship's name, its position and any keys stay on the owner's phone and never go in here.
>
> Building the preview settled some details differently from this document: see [the decisions](../plans/2026-12-24-step-0-decisions.md).

## 1. What it is and why

Ship Globe is a personal Android app for one sailor on an oil/chemical tanker. At sea there is no mobile network, only the ship's Starlink WiFi. From anywhere on board where a phone is allowed, the app answers:

- Where are we, and when do we arrive?
- What wind and sea are coming?
- What can I do ashore here, and how do I get back on time?
- Which satellites are above me, and which stars are those?

The owner wants a planet like Google Earth that turns into a Windy-style screen on zooming in, the most realistic 3D possible, and nothing to pay.

## 2. What success looks like

- The app opens on the planet, with the ship on it, within 5 seconds.
- Pinching in turns the planet into the weather screen with no jump and no loading wall.
- With no internet, every page still opens and says how old its data is.
- Ashore with no internet, the owner can find a restaurant, show a taxi driver the gate address and get back on time.
- It costs nothing to run.

**Not goals:** navigating the ship, a Play Store release, an iPhone version, showing other ships, sharing with other people.

**It has failed, even if it works, if it** shows a wrong position as if it were certain, gives away the ship's position, looks like a toy, drains the battery or needs a paid plan.

## 3. The main idea: one zoom, three views

The Ship page is one continuous pinch from space down to the ship, then a short automatic fly-in to its deck. All numbers in the sketches are examples.

**Earth view**, the whole planet. Real satellite photos, day and night where they really are now, city lights on the dark side, clouds from the current forecast, a thin blue atmosphere and stars behind. The ship glows, with its past track and planned route curving over the planet. One finger spins it.

```
+--------------------------------+
| [=]                     [Find] |
|            .-'''''-.           |
|         .'  night :  '.        |
|        /  * city  :    \       |
|       |  * lights : day |      |
|       |       ~clouds~  |      |
|       |  - - -(SHIP)... |      |
|        \          :    /       |
|         '.        :  .'        |
|            '-.....-'           |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

**Weather view**, from one ocean down to one port. The Windy-style screen: coloured weather, moving wind lines, layer buttons on the right, a time slider with Play at the bottom. Tapping anywhere shows the values there.

```
+--------------------------------+
| SHIP NAME        12.6 kn  284° |
| 18°42.1'N  065°10.4'E   GPS ok |
|--------------------------------|
|  ~ ~ > > >  ~ ~ > >    [Wind ] |
|    > > ~ ~ > > >  ~    [Waves] |
|  - - - - <=SHIP=.......[Swell] |
|  route ahead     track [Rain ] |
|  > > ~ ~ ~ > >  ~ ~    [More ] |
|--------------------------------|
| Play  Thu 24 ---o------- Sat 2 |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

**Ship view**, zoomed right in on the ship. A 3D tanker in the sea the forecast gives for that place and time: wave height, wave direction, clouds, rain, and the sun, Moon and stars where they really are. One finger walks the camera around the ship. The time slider still works, so the owner can see tomorrow's sea.

```
+--------------------------------+
| 284°  12.6 kn     Waves 2.1 m  |
|     ( sun )        ~ cloud ~   |
|                       _ []     |
|                      | |||     |
|  ____________________|_|||_    |
|  \_________________________/ ~ |
| ~~~ ~~~~ ~~~~~ ~~~ ~~~~ ~~~~~~ |
| Wind 18 kn, 30° off port bow   |
|--------------------------------|
| Play  Thu 24 ---o------- Sat 2 |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

How the zoom behaves:

- The photos fade out and the weather fades in together, while the panels slide in. Zooming out does the reverse.
- The planet flattens into a normal map a little after the weather appears.
- Starting values: fade between map zoom 2.5 and 3.5, flatten between 5 and 6, fly-in to Ship view past zoom 14 when the ship is on screen. These get tuned by eye in the preview (section 13).
- The fly-in takes about a second and is not part of the pinch, because the 3D sea is drawn separately from the map.
- Tapping the ship flies one view closer. Android's Back button goes one view out.
- Away from the ship, zooming in keeps going down to streets and berths. In port it does that around the ship too, and Ship view opens only by tapping the ship.
- [=] opens the logbook, route, settings and backup. [Find] searches ports and cities, and works offline.

## 4. Ship page

### The ship and you

GPS shows where the phone is, which is not always where the ship is. So the app keeps two positions.

- **On board**, they are the same and GPS moves the ship.
- **Ashore**, the ship stays at its berth and the owner becomes a separate dot. The recorder, the logbook and the fake GPS warning pause. The port guide and the alarm follow the owner's dot.
- The app switches to Ashore by itself when the ship has stopped and the phone moves more than 1 km away over land. If it moves away over water, the app takes it that the ship has sailed. Either way a notification says so, and one tap corrects it and the log. The owner can also switch by hand.
- **Signed off:** the menu has **I've left this ship**, and the app offers it after 24 hours ashore. A new ship gets its own name, size and logbook. Old logbooks are kept.

### Position

- Only the phone's GPS chip is used, never WiFi or mobile-network location. A ship's WiFi can be on record at an old port and would put the ship there.
- With the app open, the position updates every second. With **Record voyage** on, it also saves one position every 5 minutes with the screen off. Android requires a permanent notification for this.
- Steel blocks GPS indoors. After 2 minutes without a fix, the app shows **Estimated**: it moves the last position along the route, or along the last course and speed if there is no route. A circle grows around the ship to show the uncertainty. It stops after 24 hours, or 3 days if a route is set, and shows **Last known**.
- **Type position:** the owner can enter latitude and longitude from a ship's display. It counts as a fix, so the app stays useful if the phone rarely sees the sky.
- The ship points along its GPS course above 1 knot, and keeps its last heading below that.
- **Fake GPS warning**, on board only: a red banner appears if the position jumps further than the ship could sail, the speed passes 30 knots, or GPS time is more than a minute off internet time. The app then uses the estimated position until GPS makes sense again or the owner taps **Trust GPS**. It can miss a careful fake, and the app says so.

### Weather

- **Layers:** wind, gusts, waves, swell, currents, rain, clouds, air temperature and sea temperature, plus pressure lines as a switch. Wind is the default.
- **Moving lines** for wind, waves, swell and currents.
- **Time slider:** 10 days, blending smoothly between forecast steps. Where one forecast run is shorter, the last long run fills the later days. Currents only reach about 9 days, and that layer says so.
- **Source:** the European model (ECMWF) first, and the American one (GFS) as a second opinion. Every layer shows its source and age.
- **My ship's weather:** a table every 6 hours along the route, for where the ship will be at that time, with wind relative to the bow. The worst moment is highlighted.

### Route and arrival

- The owner picks a port or drops a pin, and the app draws a likely sea route that avoids land. Switches avoid Suez and the Red Sea, or Panama. Points can be dragged.
- Arrival time uses the average speed of the last 24 hours, or a speed the owner types. It shows in ship time and in the port's local time.
- Ship time is set by hand as an offset from UTC, because the crew changes clocks by order.
- The app says plainly that this is an estimate and that the bridge has the real route.

### Logbook

- A voyage starts by itself after 30 minutes above 3 knots, and ends after 2 hours stopped within 10 km of a port. Names and times can be edited.
- It keeps distance, days at sea, average speed, ports, and equator and date line crossings. **Replay** runs the ship along its track on the planet.
- Everything is stored on the phone only, so one button saves a backup file and another restores it. The app reminds the owner once a month.

## 5. Port guide (inside the Ship page)

```
+--------------------------------+
| FUJAIRAH       Back by 18:00   |
| Leave by 17:05      [Alarm on] |
|--------------------------------|
| See | Eat | Taxi | Needs | *   |
|--------------------------------|
| * Fujairah Fort         3.2 km |
|   Old fort in the city centre  |
| * Fish restaurant       4.1 km |
|   [Call] [WhatsApp] [Map]      |
|--------------------------------|
| [Taxi card] [Google Maps] [3D] |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

- **When:** it opens by itself after 30 minutes stopped within 10 km of a port, or any time by tapping a port.
- **Saved before it is needed:** ashore the owner has neither Starlink nor a mobile network. The guide and the port's street map download when a destination is set, and refresh a day before arrival.
- **Sections:** See, Eat, Taxi, Needs (pharmacy, cash machine, SIM card, supermarket, hospital, seafarers' centre) and Starred.
- **Best first:** places the travel guide recommends come first, then the closest ones with a phone number. Permanently closed places are hidden. This list has no star ratings, so the Google Maps button is there for those.
- **Google Maps button:** opens Google's own app at the port with the search already typed, showing ratings, reviews, photos and opening hours. It needs no key and no payment. Sharing a place from Google Maps to Ship Globe adds its name and link to Starred. Before arrival the app reminds the owner to save the port's area inside Google Maps too. Google does not allow that in every country. **3D** opens the city in Google Earth.
- **Taxi:** taxi firms, ride apps that work in that country, the ship's agent, and **My drivers**, where the owner saves people they trust. There is no reliable public list of individual drivers. The app suggests booking over Starlink before leaving the ship, because calls ashore need a mobile network.
- **Taxi card:** a full-screen card for the driver. It has a built-in sentence, "Please take me to this port gate", in the local language and English, plus the port's local name, the gate on a map and its coordinates. The owner marks the gate once per port with a long press. The exact address also comes from the owner, typed or as a photo of the agent's card, so it is the one the terminal really uses.
- **Back-on-board alarm:** the owner sets when to be back. The app works out when to leave from the distance to the gate, updates it as they move, and rings even on silent. Without internet it assumes 1.4 times the straight-line distance at 25 km/h, plus a 30-minute margin the owner can change.

## 6. Starlink page

```
+--------------------------------+
| 412 above your horizon now     |
|          .  ' . ' .            |
|       '  .-''''''-.  .         |
|      .  /          \  '        |
|      ' |   (SHIP)   | .        |
|       . \          /  '        |
|        '  '-....-'  .          |
|--------------------------------|
| NEXT YOU CAN SEE               |
| 19:42  Train of 22        Easy |
|        40° off port bow, high  |
| 20:15  Single       Binoculars |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

- The planet with every Starlink satellite moving live. The ones above the ship's horizon light up. Tapping one shows its name, launch date, height, speed and distance.
- **Next you can see** covers the next 24 hours for where the ship will be, not where it is now. Ashore or on leave, it uses the owner's own place. A satellite counts only if the sky is dark (sun at least 6° below the horizon), the satellite is in sunlight, and it climbs at least 20° high.
- Each entry gives the time, how high to look, the direction by compass and from the bow, and the cloud forecast.
- **Easy** means a train or brighter than magnitude 4. **Binoculars** means magnitude 4 to 7. Fainter ones are left out. When nothing is visible, the page says so and gives the next chance.
- A train is ten or more satellites from one recent launch following the same path within 10 minutes.
- An alert 10 minutes before an Easy one is available, and off by default.
- The satellite list updates once a day. After 5 days without an update, times are marked approximate.

## 7. Sky page

```
+--------------------------------+
| Camera | Dark sky        [Red] |
|                                |
|      *-------*                 |
|       \     /      ORION       |
|        * * *                   |
|       /     \                  |
|      *       *      * Sirius   |
|                                |
|           (+)  o Moon          |
|--------------------------------|
| [Align: Moon | Star | Ship]    |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

- **Camera** draws constellations over the live camera. **Dark sky** shows a realistic starry sky that also works indoors and by day.
- Both show constellation lines and names, bright stars, planets, the Moon and the Sun, and any Starlink that can be seen now. Tapping a constellation gives its story and best months.
- **No compass:** a steel ship bends it. The owner points at the Moon or a bright star and taps **Align** once. After that the phone's gyroscope follows, including when the ship rolls.
- **Align: Ship** is a rough option for daylight and cloud. The owner points the phone along the ship's side, the way it is sailing, and the app uses the GPS course. It can be 5 to 10° out. Pointing at the bow itself would add about 6° more from a bridge wing.
- If the phone has no gyroscope, the owner turns the sky with a finger and only the tilt follows the phone.
- Before the first Align the sky is marked "direction not set". A reminder to align again appears after 15 minutes.
- The whole page works offline.

## 8. Look and feel

- Our own design in the spirit of Windy: a full-screen map, dark see-through panels, layers on the right, time at the bottom. No Windy name, logo, icons or code.
- Wind colours run from blue (calm) through green, yellow and red to purple (storm). The colour key is always visible, and strength also shows in numbers and line speed, so it does not depend on colour alone.
- Numbers readable at arm's length in sunlight, and buttons big enough for wet hands.
- **Day, Night and Red** screens change by themselves with the sun at the ship's position, and can be locked. Red protects night vision.
- Knots, nautical miles, metres, °C and hPa. English.
- Made for two devices: a 10.9-inch tablet and a phone, held upright or sideways. On the tablet the panels spread out instead of growing. Each device keeps its own logbook, and the backup file moves it from one to the other.
- Quality drops by itself (fewer wind lines, simpler sea) to stay above 30 frames a second.

## 9. Without internet

| Always on the phone | Saved whenever Starlink is there | Online only |
|---|---|---|
| Planet photos, coastlines, names, ports, stars, 3D ship, search | 7-day forecast around the ship and route, twice a day, up to 25 MB each time | Google Maps and Google Earth buttons |
| GPS position, track, logbook | Satellite list, once a day | Forecast for places never opened |
| Taxi card, alarm, My drivers | Guide and street map for the destination and the last 10 ports | |

- Saving happens by itself over Starlink, even with the app closed. Android picks the exact moment, so it can run an hour or two late.
- That is about 1.5 GB a month at most. A setting offers **Normal**, **Low** and **Only when I press Save**, and the app shows how much it used this month.
- Playing 10 days of wind for the whole planet uses about 50 MB more. Zoomed in, it is far less.

## 10. Privacy and safety

- Position and logbook never leave the phone. No account, no adverts, no tracking.
- Requests to outside services never contain the ship's name, its numbers or the owner's name. They do show which area the app is asking about, as with any map.
- The app says on first start that it is not for navigating the ship.
- It is designed for the bridge wings and accommodation decks, and works from inside too. Company and terminal rules on phones come first. ISGOTT says ordinary phones must stay out of areas that may hold flammable vapour.

## 11. Approaches considered

| Way | For | Against | Result |
|---|---|---|---|
| A. Our own flat Windy-style map | Free, clear, can be saved | Little 3D | Used close up |
| B. The real Windy map inside the app | Exact look | €990 a year for waves and currents, always online | Turned down by the owner |
| C. A 3D Earth with weather on it | Most realistic | Hard to read as a weather map | Used from far away |
| **D. One map that is C from far and A up close** | What the owner described | The most work | **Picked by the owner** |

Ways to build D:

- **One map engine for the planet and the weather (chosen).** One zoom with no hand-over. MapLibre's documentation shows custom layers that stay correct while the planet flattens, and the flattening zoom can be set.
- **Two engines, a 3D planet that hands over to a flat map.** The planet could look slightly better, but matching two cameras in the middle of a pinch breaks easily. Ship view does use a second engine, which is why it is joined by an automatic fly-in instead.
- **CesiumJS for everything.** Strong 3D, but heavier on a phone and weaker for Windy-style maps.

## 12. How it will be made

These are the builder's calls, not the owner's.

- **App:** Capacitor 9, a web app inside a thin Android app, in TypeScript without a heavy interface framework. Android 10 or newer. The build machine can run a slow simulated tablet. Its web engine crashes there, also with an almost empty page, so it tests only the Android parts: GPS, recorder and notifications. The web part is tested in a desktop browser, and the two together on the owner's device.
- **Small Android parts in Kotlin:** the voyage recorder, the motion sensors without the compass, the alarm, and a scheduled saver.
- **The scheduled saver** has to run the weather reader while the app is closed. The way chosen is a hidden page in a scheduled job, because it can use the same code as the app. Only the owner's device can prove it, so the first app file already contains it and shows whether it worked. If it fails, the app saves whenever it is open or recording a voyage, and says so.
- **Main libraries:** MapLibre GL JS 6 (map), three.js (3D ship, satellites, sky), satellite.js, astronomy-engine, searoute-ts.
- **Moving lines and weather colours** are our own map layers, because the ready-made ones only work on a flat map.
- **The sea in Ship view** starts from the installed ocean skill, which has waves, wake and adjustable sea state. The tanker is our own model with no company logo.

| Data | Source | Cost | Can be saved |
|---|---|---|---|
| Planet photos, city lights | NASA Blue Marble and Black Marble | Free | Yes, built in |
| Coastlines, borders, names | Natural Earth | Free | Yes, built in |
| Weather, waves, currents | ECMWF, GFS and Météo-France files published by Open-Meteo | Free for personal use | Yes |
| Port street maps and places | Overture Maps | Free, with credit | Yes |
| Travel guide text | Wikivoyage | Free, with credit | Yes |
| Ratings, reviews, photos, 3D city | Buttons that open Google Maps and Google Earth | Free, no key | Inside Google Maps only |
| Satellites | CelesTrak | Free | Yes |
| Stars, constellations | d3-celestial | Free | Yes, built in |

- **Google's free demo key is not used.** Its terms say "Production use is strictly prohibited." Ratings inside this app would need the owner's own Google key with a bank card on file. That is an optional extra to decide in step 3.
- The weather reader has a GPL licence. That is fine for personal use, but it must be looked at again before giving the app to anyone else.
- **Planet photos** come from a public copy of NASA's Blue Marble on Amazon's servers, down to about 600 m a pixel.
- **Settings > Credits** names every source that asks for it.
- **Settings > Data sources** shows which services the ship's WiFi can reach and when each last updated. A button copies a problem report without the position in it.
- **Updates** are a new app file installed over the old one. That needs the same signing key every time, kept outside this repository. Where to keep it is agreed with the owner in step 1.
- **Tests:** automatic tests cover the calculations (estimated position, GPS checks, arrival time, satellite passes, star positions, alarm time) against known answers. Every view is checked by screenshot at phone size.

## 13. Build order

A big project, so it is built in steps. Each step has its own plan and ends with something the owner can use.

| Step | What the owner gets | What the owner checks |
|---|---|---|
| 0. Preview | A private link for the phone's browser: the planet turning into the weather screen, with real weather saved that day and a sample ship | Is this the look? Is it smooth on this phone? |
| 1. Ship map | The installed app: real GPS, typed positions, on board or ashore, track, all weather layers, time slider, offline forecast, day/night/red, and a phone check (GPS, gyroscope, camera) | Position against the bridge, how often GPS works in the cabin, battery |
| 2. Voyage | 3D Ship view, route, arrival time, weather along the route, logbook, fake GPS warning | Arrival time over a few days |
| 3. Port guide | Guide, Google Maps button, taxi card, My drivers, alarm | The taxi card with the agent, then one real shore leave |
| 4. Starlink | Live satellites, next visible passes | One predicted pass by eye |
| 5. Sky | Camera and dark sky with alignment | Known stars line up |

**Later, if wanted:** family link with a delay, call-home clock, sky alerts, contract countdown with document reminders.

## 14. Risks

- **Installing home-made apps:** in some countries Android now needs a one-time setup first: turn on developer mode, wait one day, then confirm. Google also offers free hobbyist accounts. This is done together in step 1.
- **GPS may only work outside or near a window.** Step 1 shows how often. Typed positions and the estimate cover the gaps.
- **Taxi numbers are thin in some ports** (section 16), so My drivers and the ship's agent matter most there.
- **Open place data has mistakes.** The app shows where each entry came from and lets the owner hide bad ones.
- **Ship WiFi may block some services.** The Data sources screen shows which, and saved data still works.
- **A free source may change or stop.** The app keeps the last data, says so, and the other parts keep working.

## 15. Left to the builder

Exact colours and type, animation timing, storage format, how the weather is cut and cached, which model feeds which layer, and the shape of the 3D tanker.

## 16. Facts checked on 24 December 2026

- One weather layer for the whole world is about 0.4 MB per time step at 25 km detail. The European wind forecast reaches 15 days twice a day (6 days in the runs between), the American one 16 days, currents about 9.
- A street map of about 12 by 12 km (Fujairah harbour) is about 7.5 MB.
- The route finder gave Fujairah to Rotterdam as 6,088 nm through Suez and 10,864 nm with the Red Sea avoided.
- Links that open Google Maps need no key. Google Maps can save an area for use without internet, but not in every country.
- Open place data within 12 km of eight tanker ports, by rough count:

| Port | Food places | with a phone number | Taxi entries with a number |
|---|---|---|---|
| Fujairah | 391 | 334 | 0 |
| Sikka | 18 | 13 | 1 |
| Jubail | 443 | 234 | 1 |
| Ulsan | 2,976 | 2,036 | 2 |
| Singapore (Jurong) | 5,418 | 3,372 | 20 |
| Houston | 2,769 | 2,315 | 57 |
| Santos | 5,709 | 4,783 | 83 |
| Rotterdam (Botlek) | 1,957 | 1,666 | 108 |

Sources: [MapLibre custom layers on a globe](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-simple-custom-layer-on-a-globe/), [Open-Meteo terms](https://open-meteo.com/en/terms), [Overture Maps](https://docs.overturemaps.org/), [Wikivoyage: Fujairah](https://en.wikivoyage.org/wiki/Fujairah), [Google demo key terms](https://cloud.google.com/terms/maps-platform/demo-project-terms), [Google Maps links](https://developers.google.com/maps/documentation/urls/get-started), [Google offline maps](https://support.google.com/maps/answer/6291838), [Windy prices](https://api.windy.com/map-forecast/pricing), [CelesTrak policy](https://celestrak.org/usage-policy.php), [Android background JavaScript](https://developer.android.com/develop/ui/views/layout/webapps/jsengine), [Android developer verification](https://android-developers.googleblog.com/2026/03/android-developer-verification.html?hl=en), [ISGOTT on phones, via West P&I](https://www.westpandi.com/news-and-resources/news/august-2026/the-hidden-dangers-of-non-approved-portable-electr/)

## 17. Assumed until the owner says otherwise

- The owner's tablet is a mid-range model with GPS and a gyroscope, checked on the maker's page. A mid-range Android phone follows. The preview shows whether both are fast enough.
- The first-version extras suggested earlier are all in: saved port guide, back-on-board alarm, taxi card, fake GPS warning, logbook, weather and waves.
- The owner has said the internet on board is sufficient, so automatic saving is on from the start.
- No fixed list of usual ports, so guides download for whichever port comes next.
