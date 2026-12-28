# Starlink and Sky: decisions made while building

The design and the plan did not settle everything. These choices were made during the work.
Each line says what was chosen, why, and what it costs if the choice was wrong.

## Starlink

- **The list of satellites comes once in 20 hours, only over WiFi.** After a refusal the app waits 12 hours, because CelesTrak shuts out whoever goes on asking. Cost: a brand-new train can show up a day late.
- **How bright a satellite gets follows from its model**, by measurements that others have published. The model follows from its number. Cost: it can be twice as bright or half as bright as the app says.
- **A train counts as easy to see from a little fainter than a single satellite.** A line of lights is easier to notice. Cost: with deck lights on you may miss it.
- **The list has at most 20 rows, and of the faint ones only the best six.** There are hundreds of those every night. Cost: none, the Sky page shows all that can be seen now.
- **Clouds are named in the list, but hide nothing from it.** A forecast can be wrong. Cost: you may go out for a satellite behind a cloud.
- **Sudden flashes are not predicted.** They depend on how the satellite turns its panels. Cost: a surprise now and then.
- **The notice comes 10 minutes before, is off until you turn it on, and names neither the ship nor its place.** Anyone can read a locked screen. Cost: none.
- **While the app is closed, the notices are renewed only together with the forecast**, by WiFi. Without that they reach 24 hours ahead. Cost: open the app once a day if you have switched off saving.

## Sky

- **You align once each time you open the page.** Android stops the motion sensor when the page closes, and it may start again with another zero. Cost: one more tap.
- **Align refuses a star that is more than 8° higher or lower than the cross.** Then it is another star. Cost: in a heavy roll you may have to tap twice.
- **The Sun is not offered for Align**, because nobody should look at it. By day there is the Moon, when it is up, or the ship's side. Cost: none.
- **The ship's side is offered only under way**, from 1 knot. At rest the GPS course means nothing. Cost: at a berth by day, without the Moon, only your finger can turn the sky.
- **In Camera the lines stay with the device once they are aligned**; a finger moves them only before that. Cost: a small error can only be mended by aligning again.
- **The lines are as wide as Android says that the camera sees.** If it does not say, the app takes 66°, which fits most phones. Cost: near the edges the lines would be a little beside the stars.
- **Stars, planets and satellites are drawn larger than they look outside.** Otherwise nobody would find them on a screen. Cost: taste.
- **Constellations have their international names**, with the English one on the card. Every star map draws the lines a little differently. Cost: taste.
- **"Best in the evenings of" means nine o'clock by the sun, at your latitude.** Cost: none.
- **The screen stays on while this page is open.** Cost: battery.

## Left out

- A satellite from the Starlink list cannot be shown on the Sky page at its own time. The Sky page always shows now.

## Checked with the real list

- The list of 28 December 2026 has 11,152 satellites, and the app reads all of them.
- For 62 moments at four places at sea, an independent program (Skyfield) had the satellites in the same directions, at most 0.1° apart.
- How bright they look is not checked: only eyes can do that.

## Not tested on a real device

- How well the motion sensor of your tablet keeps the direction while the ship rolls.
- How well the camera's picture and the lines fit together at the edges.
