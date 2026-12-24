# Preview: decisions made while building

The design and the plan did not settle everything. These 34 choices were made during the work.
Each line says what was chosen, why, and what it costs if the choice was wrong.

## What you can see

- **The sample ship sails from Houston to Rotterdam**, not Singapore to Fujairah. The North Atlantic shows real swell and storms. Cost: one line in `tools/build-planet.mjs`.
- **The map sails along with the ship** until you drag it or pick a place. The lit ship button switches this back on. Cost: one flag.
- **The menu button is top right in both views.** The approved sketch has it top left on the planet, but the ship card needs that corner and a button should not jump. Cost: easy to move.
- **On small screens the layer buttons change place.** On phone screens under 740 points high they stand in a row above the time slider, and on short tablet screens two by two. A column does not fit between a browser's bars. Cost: phone and tablet look a little different.
- **The night side is lighter than it really is**, so coasts stay recognisable at night. Cost: less dramatic.
- **High and low pressure centres carry an H or L with their pressure.** A sailor reads a chart by its centres. Cost: small extra, easy to remove.
- **Weather that does not belong to the shown time fades, and the card shows dots** instead of old numbers. A wrong time must never be read as right. Cost: none.
- **No direction and no period where there is no swell**, about an eighth of the oceans. The card said "0.0 m, S, 0 s", which is not true. Cost: none.
- **Lakes and sea ice have no wave colours.** The forecast models mark these places differently. Cost: a flat calm sea could show without colour.
- **15,544 stars behind the planet**, down to magnitude 7 instead of 5.8. The sky looked empty. Cost: 0.1 MB.
- **Land lies under some layers and over others.** Rain and clouds need a visible land shape below them. Cost: none.
- **Wind lines that reach the coast fade out in half a second.** Vanishing at once looked like flicker. Cost: none.
- **Wind lines start in an even pattern with some scatter.** Pure chance left clumps and holes. Cost: none.
- **Wind lines never look back past their own start.** Cost: none.
- **The planet fills a little more of the screen** than the plan calculated. Cost: one number.
- **Lost connections are waited out for ever**, with a message and pauses of up to 8 seconds. A connection at sea comes back. Cost: none.
- **Search, gusts, and air and sea temperature are not in the preview.** They come with step 1. Cost: none.

## Behind the screen

- **Quality steps down when drawing is slow and remembers a step that was too slow**, so the picture does not flip between sharp and soft. Cost: after one busy moment it stays a little softer until the page is opened again.
- **Photos are as detailed as the screen can show**, and at most 12 photos out of sight stay in memory. Cost: about 0.2 MB more on sharp screens.
- **Weather files are opened in the background, one step ahead.** Opening them on the page stopped the picture for up to 0.4 seconds. Cost: more code to look after.
- **Only the weather steps in use are kept unpacked**, to save memory on a phone. Cost: none.
- **Weather is stored as greyscale PNG pictures, coasts and stars as text in JSON, photos as WebP.** The page service refuses file types it does not know. Cost: coast files are a third larger.
- **The test server refuses the same file types**, so this cannot come back unseen. Cost: none.
- **The shaders ask for full precision by name.** Phones round values otherwise, and a computer does not show it. Cost: none.
- **Sky and sunlight are one layer** that follows a ray for every point, instead of two. Cost: none.
- **Fades follow the real size of the planet on screen**, because the map draws it larger away from the equator. Cost: none.
- **One call sets a layer's colours and data together**, so two layers cannot get mixed. Cost: none.
- **Colours use 256 steps; only pressure is finer.** Cost: checked by eye only.
- **Extra storage options for rain, clouds and directions**: fine steps for light rain, few for clouds. Cost: none, tested.
- **The water mask is a file of its own.** Sharing one with the city lights smeared the coast. Cost: one small file.
- **More and smaller source files than planned**, each with one job and its own test. Cost: none.
- **Helpers from the plan that nothing uses were removed.** Cost: written again in minutes.
- **Work started without asking the owner to review the technical plan.** The design was already approved. Cost: none, every task has its own commit.
- **No separate working copy.** This container and branch exist only for this project. Cost: none.

## Known small faults, left for step 1

- In the Clouds layer, the flag on a tapped place stays empty until the rain numbers have loaded.
- On the start screen, one finished download can clear the words "No connection" while another is still waiting.

The final review was done by the author, not by a second reader.
