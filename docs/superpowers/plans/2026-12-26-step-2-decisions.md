# Voyage: decisions made while building

The design and the plan did not settle everything. These choices were made during the work.
Each line says what was chosen, why, and what it costs if the choice was wrong.

## Ship view

- **Zooming in past the closest map leads to your ship in 3D.** The design's zoom number did not fit this map. Cost: one number to change.
- **The hull's depth follows from its length and beam**, by a table of real tankers. Cost: an unusual ship looks a metre or two too high or too low.
- **The ship's motion only looks right.** It rides the forecast's waves, but it says nothing about how your real ship moves. Cost: none, as long as nobody reads it as a warning.
- **In a port the small waves come from the wind**, with the words "No wave forecast", because no wave model covers harbours. Cost: the harbour is a guess.
- **When nobody knows where the ship is, the sea is calm** and the screen says so. Cost: none.
- **Play runs 2 hours a second here, and 6 on the map.** Dusk would be a jump otherwise. Cost: one number.
- **A former ship keeps its size and colour, but not its cargo.** Cost: none.

## Route and arrival

- **The route is a likely one, not the bridge's.** It keeps off land and water under 10 m, and knows the canals, 25 rivers and five port channels. Cost: up a river it may take the wrong arm.
- **The card shows the arrival in UTC**; the Route sheet also has ship time and the port's time. Mixed clocks on one card would mislead. Cost: one more tap.
- **An arrival more than two days away is rounded to the hour**, a sooner one to ten minutes. Cost: none.
- **Ship time goes in steps of half an hour.** Cost: a zone of 45 minutes cannot be set.
- **You have arrived after 2 hours at rest within 20 nm of the port.** Berths and anchorages lie miles from a port's point on the map. Cost: at an anchorage further out, the route stays until you remove it.
- **On a route the estimate goes on for 72 hours without GPS**, and the ship is then drawn as a guess. Cost: the map can look surer than it is, but the words do not.
- **With "avoid Suez" the Red Sea stays open for a ship that is already in it.** Cost: none.

## Weather ahead

- **The last row is your arrival, at the time that the rest of the app shows.** Cost: up to half an hour beside the counted time.
- **In port, with a speed set, the table and the slider begin with leaving now.** Cost: none, the card says so.
- **Gusts are saved with the most important layers.** They matter on deck. Cost: along a long route the other layers end a little sooner.

## Logbook and replay

- **While you have chosen a port, only a stop within 20 nm of it ends the voyage.** Your word is better than a list of ports. Cost: a real call elsewhere counts as a stop until you change it.
- **A wait at Suez, Panama, the Dardanelles or the Bosporus is no voyage of its own.** Cost: cargo work there counts as a wait.
- **Less than 10 nm is a shift of berth, not a voyage.** Cost: a very short real voyage is not logged.
- **Days and average speed leave out the time at rest**, as a ship's log does. Cost: none.
- **When GPS was missing at departure or arrival, the time is worked out from the ship's speed**, and the voyage says so. You can change it. Cost: the time is an estimate.
- **Positions that no ship can reach do not count.** Cost: none.
- **A replay shows the planet by day, without weather, for 15 to 40 seconds.** Cost: taste.

## Backup

- **A restore replaces everything.** What was there is kept for a week and can be brought back. Mixing two tracks of one ship would make false voyages. Cost: newer positions are hidden until you undo it.
- **Where you went ashore never goes into the file.** Cost: none.
- **Light, internet use and recording stay as they are on each device.** Cost: you set them once on a new device.
- **The reminder comes 30 days after the last backup**, when there is something new. Cost: it can come later than on the day.

## Fake GPS

- **A strip at the top tells it on every page, and one tap opens the buttons.** A fake can last for days, and a banner with buttons would cover a phone. Cost: one more tap.
- **A jump counts from 25 knots and one mile.** At a berth or an anchorage it is 80 knots, because you may be in a car or a launch. Cost: a small jump goes unnoticed.
- **The warning comes after 10 seconds and ends after a minute that makes sense.** One wild position means nothing. Cost: a minute of estimate.
- **It ends only when GPS is nearer to where the ship should be than to the fake place.** After some hours a ship could well have sailed there. Cost: after a sharp turn towards the fake place the strip stays until you tap Trust GPS.
- **If you fly home without telling the app, it says that GPS looks fake.** Tap I'm ashore there. A real fake often shows a place on land, so the app cannot tell the two apart. Cost: one odd message.
- **Internet time needs Android 13 or newer.** On an older phone only jumps and speeds are checked. Cost: a wrong clock goes unnoticed there.

## Small faults that remain

- The hull has no spray or water on deck in a storm.
- At night in a port the deck is dark. A real tanker has its deck lights on.
- Seven river ports far inland have no route: Asuncion, Iquitos, Memphis, Hankow, Tri-City Port, Santa Clara and Kuala Kapus.
