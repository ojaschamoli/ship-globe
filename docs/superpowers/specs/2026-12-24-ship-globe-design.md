# Ship Globe: app design

24 December 2026. Waiting for the owner's approval.

> This repository is public. The ship's name, its position and any keys stay on the owner's phone and never go in here.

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

The Ship page is one continuous pinch from space to the ship's deck. All numbers in the sketches are examples.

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
- Starting values: fade between map zoom 2.5 and 3.5, flatten between 5 and 6, Ship view past zoom 14 when the ship is on screen. These get tuned by eye in the preview (section 13).
- Tapping the ship flies one view closer. Android's Back button goes one view out.
- Away from the ship, zooming in keeps going down to streets and berths. In port it does that around the ship too, and Ship view opens only by tapping the ship.
- [=] opens the logbook, route, settings and backup. [Find] searches ports and cities, and works offline.

## 4. Ship page

### Position

- Only the phone's GPS chip is used, never WiFi or mobile-network location. A ship's WiFi can be on record at an old port and would put the ship there.
- With the app open, the position updates every second. With **Record voyage** on, it also saves one position every 5 minutes with the screen off. Android requires a permanent notification for this.
- Steel blocks GPS indoors. After 2 minutes without a fix, the app shows **Estimated**: it moves the last position along the route, or along the last course and speed if there is no route. A circle grows around the ship to show the uncertainty. After 24 hours it stops moving and shows **Last known**.
- The ship points along its GPS course above 1 knot, and keeps its last heading below that.
- **Fake GPS warning:** a red banner appears if the position jumps further than the ship could sail, the speed passes 30 knots, or GPS time is more than a minute off internet time. The app then uses the estimated position until GPS makes sense again or the owner taps **Trust GPS**. It can miss a careful fake, and the app says so.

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
| [Show taxi card]  [Google tab] |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

- **When:** it opens by itself after 30 minutes stopped within 10 km of a port, or any time by tapping a port.
- **Saved before it is needed:** ashore the owner has neither Starlink nor a mobile network. The guide and the port's street map download when a destination is set, and refresh a day before arrival.
- **Sections:** See, Eat, Taxi, Needs (pharmacy, cash machine, SIM card, supermarket, hospital, seafarers' centre) and Starred.
- **Best first:** places the travel guide recommends come first, then the closest ones with a phone number. Permanently closed places are hidden.
- **Google tab, on board only:** Google's own list with ratings, and its 3D city view where it exists. Google forbids saving its details, so the owner stars favourites on board. A star keeps the owner's note and the matching entry from the open data.
- **Taxi:** taxi firms, ride apps that work in that country, the ship's agent, and **My drivers**, where the owner saves people they trust. There is no reliable public list of individual drivers. The app suggests booking over Starlink before leaving the ship, because calls ashore need a mobile network.
- **Taxi card:** the gate address in large letters, in the local language and English. The owner marks the gate once per port with a long press.
- **Back-on-board alarm:** the owner sets when to be back. The app works out when to leave from the distance to the gate, updates it as they move, and rings even on silent. Without internet it assumes 1.4 times the straight-line distance at 25 km/h, plus a 30-minute margin the owner can change.

## 6. Starlink page

```
+--------------------------------+
| 38 above you now               |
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
- **Next you can see** covers the next 24 hours for where the ship will be, not where it is now. A satellite counts only if the sky is dark (sun at least 6° below the horizon), the satellite is in sunlight, and it climbs at least 20° high.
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
| [Align: Moon | Star | Bow]     |
|--------------------------------|
|    Ship   |  Starlink  |  Sky  |
+--------------------------------+
```

- **Camera** draws constellations over the live camera. **Dark sky** shows a realistic starry sky that also works indoors and by day.
- Both show constellation lines and names, bright stars, planets, the Moon and the Sun, and any Starlink that can be seen now. Tapping a constellation gives its story and best months.
- **No compass:** a steel ship bends it. The owner points at the Moon, a bright star or the ship's bow and taps **Align** once. The bow uses the GPS course, so it works by day and under cloud while the ship is moving. After that the phone's gyroscope follows, including when the ship rolls.
- Before the first Align the sky is marked "direction not set". A reminder to align again appears after 15 minutes.
- The whole page works offline.

## 8. Look and feel

- Our own design in the spirit of Windy: a full-screen map, dark see-through panels, layers on the right, time at the bottom. No Windy name, logo, icons or code.
- Wind colours run from blue (calm) through green, yellow and red to purple (storm). The colour key is always visible, and strength also shows in numbers and line speed, so it does not depend on colour alone.
- Numbers readable at arm's length in sunlight, and buttons big enough for wet hands.
- **Day, Night and Red** screens change by themselves with the sun at the ship's position, and can be locked. Red protects night vision.
- Knots, nautical miles, metres, °C and hPa. Portrait first. English.
- Quality drops by itself (fewer wind lines, simpler sea) to stay above 30 frames a second.

## 9. Without internet

| Always on the phone | Saved whenever Starlink is there | Online only |
|---|---|---|
| Planet photos, coastlines, names, ports, stars, 3D ship, search | 7-day forecast around the ship and route, every 6 hours, up to 25 MB each time | Google ratings and 3D city |
| GPS position, track, logbook | Satellite list, once a day | Forecast for places never opened |
| Taxi card, alarm, My drivers | Guide and street map for the destination and the last 10 ports | |

## 10. Privacy and safety

- Position and logbook never leave the phone. No account, no adverts, no tracking.
- Requests to outside services never contain the ship's name, its numbers or the owner's name. They do show which area the app is asking about, as with any map.
- The app says on first start that it is not for navigating the ship.
- It is designed for the bridge wings and accommodation decks. ISGOTT says ordinary phones must stay out of areas that may hold flammable vapour.

## 11. Approaches considered

| Way | For | Against | Result |
|---|---|---|---|
| A. Our own flat Windy-style map | Free, clear, can be saved | Little 3D | Used close up |
| B. The real Windy map inside the app | Exact look | €990 a year for waves and currents, always online | Turned down by the owner |
| C. A 3D Earth with weather on it | Most realistic | Hard to read as a weather map | Used from far away |
| **D. One map that is C from far and A up close** | What the owner described | The most work | **Picked by the owner** |

Ways to build D:

- **One map engine for the planet and the weather (chosen).** One zoom with no hand-over. MapLibre's documentation shows custom layers that stay correct while the planet flattens, and the flattening zoom can be set.
- **Two engines, a 3D planet that hands over to a flat map.** The planet could look slightly better, but matching two cameras in the middle of a pinch breaks easily.
- **CesiumJS for everything.** Strong 3D, but heavier on a phone and weaker for Windy-style maps.

## 12. How it will be made

These are the builder's calls, not the owner's.

- **App:** Capacitor 9, a web app inside a thin Android app, in TypeScript without a heavy interface framework. Android 10 or newer. The build machine cannot run an Android emulator, but it can test the web part in a browser and send the owner preview links.
- **Small Android parts in Kotlin:** the voyage recorder, the motion sensors without the compass, and the alarm.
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
| Ratings, 3D city | Google, with its free demo key | Free, no card, 100 requests a day per service | No |
| Satellites | CelesTrak | Free | Yes |
| Stars, constellations | d3-celestial | Free | Yes, built in |

- Google's demo key is meant for testing and leaves out reviews and photos. If it stops working, the rest of the guide is unaffected.
- The weather reader has a GPL licence. That is fine for personal use, but it must be looked at again before giving the app to anyone else.
- **Planet photos:** the build machine cannot reach NASA's site at the moment. The preview starts with a copy 4,096 pixels wide from a free library. Sharper photos need the owner to allow one NASA address when asked.
- **Settings > Credits** names every source that asks for it.
- **Settings > Data sources** shows which services the ship's WiFi can reach and when each last updated. A button copies a problem report without the position in it.
- **Updates** are a new app file installed over the old one. That needs the same signing key every time, kept outside this repository. Where to keep it is agreed with the owner in step 1.
- **Tests:** automatic tests cover the calculations (estimated position, GPS checks, arrival time, satellite passes, star positions, alarm time) against known answers. Every view is checked by screenshot at phone size.

## 13. Build order

A big project, so it is built in steps. Each step has its own plan and ends with something the owner can use.

| Step | What the owner gets | What the owner checks |
|---|---|---|
| 0. Preview | A private link for the phone's browser: the planet turning into the weather screen, with real weather saved that day and a sample ship | Is this the look? Is it smooth on this phone? |
| 1. Ship map | The installed app: real GPS, track, all weather layers, time slider, offline forecast, day/night/red | Position against the bridge, use in the cabin, battery |
| 2. Voyage | 3D Ship view, route, arrival time, weather along the route, logbook, fake GPS warning | Arrival time over a few days |
| 3. Port guide | Guide, Google tab, taxi card, My drivers, alarm | One real shore leave |
| 4. Starlink | Live satellites, next visible passes | One predicted pass by eye |
| 5. Sky | Camera and dark sky with alignment | Known stars line up |

**Later, if wanted:** family link with a delay, call-home clock, sky alerts, contract countdown with document reminders.

## 14. Risks

- **Installing home-made apps:** in some countries Android now needs a one-time setup first: turn on developer mode, wait one day, then confirm. Google also offers free hobbyist accounts. This is done together in step 1.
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

Sources: [MapLibre custom layers on a globe](https://maplibre.org/maplibre-gl-js/docs/examples/add-a-simple-custom-layer-on-a-globe/), [Open-Meteo terms](https://open-meteo.com/en/terms), [Overture Maps](https://docs.overturemaps.org/), [Wikivoyage: Fujairah](https://en.wikivoyage.org/wiki/Fujairah), [Google demo key](https://developers.google.com/maps/demo-key), [Google's storage rules](https://developers.google.com/maps/documentation/places/web-service/policies), [Windy prices](https://api.windy.com/map-forecast/pricing), [CelesTrak policy](https://celestrak.org/usage-policy.php), [Android developer verification](https://android-developers.googleblog.com/2026/03/android-developer-verification.html?hl=en), [ISGOTT on phones, via West P&I](https://www.westpandi.com/news-and-resources/news/august-2026/the-hidden-dangers-of-non-approved-portable-electr/)

## 17. Assumed until the owner says otherwise

- A mid-range phone from the last three or four years. The preview shows whether that holds.
- The first-version extras suggested earlier are all in: saved port guide, back-on-board alarm, taxi card, fake GPS warning, logbook, weather and waves.
- No fixed list of usual ports, so guides download for whichever port comes next.
