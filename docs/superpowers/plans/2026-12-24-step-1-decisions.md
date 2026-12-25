# Ship map: decisions made while building

The design and the plan did not settle everything. These choices were made during the work.
Each line says what was chosen, why, and what it costs if the choice was wrong.

## Your ship's position

- **A chip that never tells which satellites it uses is still trusted.** Otherwise such a device would never have a position. Cost: a worse position could pass on such a device.
- **A typed position can carry speed and course.** Without them the app works them out from the last position, if that is 30 minutes to 24 hours old. Cost: a slip of the finger gives a wrong estimate.
- **Typing again within 30 minutes corrects the first position.** Cost: the first one is lost if both were right.
- **After 24 hours without GPS the estimated ship stops and says so.** Cost: none.
- **The estimated ship waits at the coast.** A ship drawn on land looks broken. From a river it may go up to 30 miles to the sea. Cost: it pauses at a narrow strait until GPS is back.
- **Speed and course are evened out over 20 seconds.** Rolling would swing the line ahead by miles. Cost: they follow a turn a little late.
- **After a position that is not believable, the app asks every second for up to 30 seconds.** Cost: a little battery.
- **For a time before the first record, the ship stays where it is now** and the card says "Nothing was recorded at this time". Cost: none.
- **The ship card also shows on the planet while there is no position**, with the reason. Cost: none.
- **The map shows the last 30 days of your track.** Older days stay stored. Cost: no older voyages until step 2.
- **The recorder starts again when you open the app**, because Android may have stopped it. Cost: battery, if you forgot that it is on. The notice shows it.

## On board, ashore, left the ship

- **One tap takes a wrong guess back.** "I'm on board" waits for the next position, which tells whether the ship has moved with you. "I'm ashore" puts the ship back at its berth. Cost: without GPS the answer shows its full effect only later.
- **A shore strip counts as neither sea nor land.** GPS cannot tell the two sides of a quay apart. Cost: a taxi is noticed some seconds later.
- **Within 300 m of its berth, a ship slower than 3 knots counts as lying still.** A walk along the deck would turn it round. Cost: the first minutes after leaving a berth show 0 knots.
- **"The ship has sailed with you" is told only after a stay of 30 minutes or more.** Cost: a very short call brings no notice.
- **After a launch, "I'm ashore" within 15 minutes puts the ship back at its anchorage.** Cost: you type the position if that is wrong.
- **Notices also come while the app is open, silently, and the card repeats them until you tap OK.** Cost: one more tap after a trip.
- **"Have you left this ship?" opens the app, which asks once more.** Leaving hides the ship and its track and stops the recorder, which goes on with the next ship if it was on. Cost: one more tap.
- **Your own positions ashore are deleted after 24 hours.** Cost: a later answer leaves a gap in the track.
- **Your own dot shows only at the present time**, never on top of the ship, and is dashed after 15 minutes without GPS. Cost: it is missing for a moment.
- **Ashore, the ship is drawn as surely as by GPS** with the words "You've been ashore since". Cost: the map is wrong if it sails without you, until you say so.
- **The first start also offers "I'm not on a ship now".** Cost: one more button.
- **Former ships keep their names and times on the device**, for the logbook of step 2. Cost: none.
- **If the map of land and water cannot be read, the app still works and asks more often.** Cost: none.
- **The ship's size is not asked for yet.** Only the 3D ship of step 2 needs it. Cost: a question then.

## Weather

- **Waves, swell and air temperature change every 6 hours, sea temperature once a day.** This saves about a third of the data. Cost: coarser steps for things that change slowly.
- **Clouds seen from space come from the Japanese forecast alone.** Only that one has the look of a satellite picture. Cost: no clouds on the planet if it fails for a day.
- **Waves, swell, currents and sea temperature have numbers only where the forecast has its own value.** The colours reach a little further, so that the coast looks clean. Cost: "–" close to some coasts and in many ports.
- **"Forecast ends Fri 1 Jan" says it for every layer**, in place of a sentence for each. Cost: none.
- **Gusts are never shown below the wind.** The two come from different forecasts. Cost: gusts read a few knots high where the forecasts disagree.
- **The old picture stays until the new one is there**, greyed out if it belongs to another time, with "…" for numbers. Cost: none.
- **A step is loaded only after a short stop on it.** Dragging over ten days would load dozens. Cost: a short wait after letting go.
- **While playing, some numbers can show "…".** The map comes first. Cost: none once you stop.
- **Weather around the ship loads while you still look at the planet.** Cost: about 0.5 MB if you do not zoom in.
- **Air temperature also has the moving lines of the wind.** Cost: a matter of taste.
- **The opened card has nine values**, with gusts, air and sea temperature. Clouds stay under Rain. Cost: none.
- **Without weather, the land is drawn like a chart**, not nearly black. Cost: none.
- **Moving lines stay evenly spread when you zoom.** A line that finds no weather rests up to 2 seconds. Cost: a few lines less in narrow seas.

## Saving for times without internet

- **A save stops at 24 MB, with wind, waves, swell, rain and pressure first.** A stormy week costs more. Cost: the other layers can end sooner, and the app says when.
- **Save now needs WiFi too, and a WiFi that Android calls metered counts as a SIM card.** A phone's hotspot looks like that. Cost: a ship's WiFi marked as metered cannot save, and the app says why.
- **The app saves by itself while it is open, and about four times a day it looks whether a save is due.** Cost: a save can come up to six hours late.
- **The hidden save tries up to three times after a lost connection. After a crash it waits for its next turn.** It must not drain the battery. Cost: the same.
- **Everything about saving is in one sheet, "Saved forecast"**, which also tells how the last save with the app closed went. Cost: one more line in the menu.
- **A WiFi that blocks the weather counts as no connection**, so it never throws away a good save. Cost: none.
- **The Device check can test saving with the app closed.** Only your device can prove that. Cost: none.

## Find

- **Exact names come first, then ports before cities, then near before far.** Cost: a wanted place can stand a few lines lower.
- **Slips of the finger are forgiven only when nothing else fits.** Cost: a misspelt word that is also a real name is not corrected.
- **A city beside a port with the same name is left out.** Cost: the position is the port's.
- **Ports in the US and Canada carry their state, and sailors' spelling wins over the official list.** Cost: none.
- **Before you type, the 12 nearest bigger ports are shown.** Cost: none.
- **A found place keeps its name on the card and on the map until you close it.** Cost: none.

## Buttons and screens

- **On a phone the layer buttons lie in a row above the time bar**, and Find stands under the menu button. There is no room for a column. Cost: phone and tablet look a little different.
- **Day, night and red are chosen in the menu.** The screen changes by itself, and says why the first time. Cost: two taps instead of one.
- **In red, Android's white bars are hidden.** They would spoil the red. Cost: one more swipe to leave the app.
- **In red, filled buttons become outlines.** Large bright areas spoil night vision. Cost: none.
- **The sheet is called "Device check"**, because you use a tablet and a phone. Cost: none.
- **The Device check also shows how long the start took.** Cost: one more line.
- **The first picture waits 1.2 seconds for its clouds**, not 2.5. Without internet the start took too long. Cost: on a slow connection the clouds come a moment later.
- **The ship's name may stay empty**, and the app asks only once. Cost: none.
- **Data sources names the address that a ship's WiFi must allow**, and tells a WiFi that blocks it from one without internet. Cost: none.
- **A problem report has the last five errors without any decimal number**, because a number could be a position. Cost: version numbers are lost as well.
- **Short last days have no name on the time bar, and the panel is a little higher**, so that a finger fits. Cost: none.
- **The page keeps its size while the keyboard is open.** Cost: none.

## Behind the screen

- **One page saves, whether the app is open or closed, and it alone decides whether a save is due.** Only the page knows which area is saved. Cost: none.
- **Weather files are asked for under two official names of the same server, 12 pieces at a time.** Cost: none if one name fails.
- **The map joins small pieces of weather to at most 4 per step; a save does not.** Fewer pieces are faster, more cost less data. Cost: a little more data while you look around.
- **Whole files are kept on the device, not single answers.** Cost: none.
- **A place card reads the map's own weather, or a small window of 5 degrees around the place.** Cost: none.
- **The edges of loaded weather fade.** Cost: a softer edge while you move fast.
- **The names for Find are made by a tool of their own.** Cost: none.
- **The size rules count what is left between Android's bars.** Cost: a few more lines of layout.
- **Ship log and track are free of Android**, so they can be tested without a device. Cost: none.
- **Tests of the page use a pretend device.** Web pages crash on the simulated tablet here. Cost: page and real device meet for the first time on your tablet.
- **On the simulated tablet, the answers to notices were sent by a command**, because it has no place to show notices. Cost: the tap itself is only checked by a unit test.
- **"Nothing green or blue in red" is checked on real pictures of the screen.** Cost: none.
- **The browser version keeps the sample ship** and has no "ashore". Cost: none.
- **The position carried "on board, ashore, left" from the first day**, long before the app could tell them apart. Cost: none.
- **The limit of 25 MB for the app file counted from the day live weather replaced the sample weather.** Cost: one large file on the way.
- **Telling sea from land at the start runs as a plain loop**, half a second faster on a slow device. Cost: none.

## What the last review found, all fixed

1. Without GPS in the device, Record voyage closed its sheet and did nothing. It now says why.
2. Some clock times did not say UTC. On board, ship's time can be hours off.
3. Web engines from before the summer of 2023 could not load any weather.
4. The Saved forecast sheet said 25 MB also for Low, which takes 10 MB.
5. The card hid its explanation when there was no position. This had come in with the last change before the review.
6. A layer opened for the first time began as a small coloured square with crowded lines around the ship.
7. Zooming out from the ship left a dense white block of lines for 3 to 4 seconds.

## Known small faults

- Sea temperature has one value a day. In a saved forecast it can end up to 18 hours before the other layers.
- A few places have an odd second name in Find, for example a cut-off old name of Mexico City. It does no harm.
- Times inside the error lines of a problem report do not say UTC.

The final review was done by the author, not by a second reader.
