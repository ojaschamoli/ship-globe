# Generator tutor: HiMSEN 6H21/32

An interactive tutor for the HiMSEN 6H21/32 generating set (960 kW at 720 rpm). It runs in any modern browser, phone first, and works without internet.

- **Ask, offline**: take a photo of a part, or type a question. The answer has the part numbers, tightness, seals, overhaul steps, limits, mistakes and damage pictures. It learns from the photos you confirm. No server is involved.
- **Overhaul workshop**: 26 jobs stripped and rebuilt in 3D, with every seal in the parts lists, then an exam in which you do the job alone.
- **Run the engine**: a live set with gauges, alarms and automatic stops. 22 faults grow while you watch, and 11 drills cover emergencies and daily work. Each run ends with a debrief.
- **Faults**: symptoms, 55 drawings of damage, emergency cards, and 18 cases from accident reports and maker's letters.
- **Engine and twenty component modules**: 3D models, how each one works, limits, upkeep, and an examiner that grills you.
- **Numbers**: shop-test curves at any load, a check of your own readings, alarms, tightening values, calculators.
- **Quiz**: mixed questions, a review pile of wrong answers, and an oral exam.

Inside claude.ai, Claude also answers questions, judges oral answers and looks at photos of damage.

## Use it

```
npm start          # then open http://localhost:8080
npm run offline    # writes dist/generator-tutor.html, one file that opens straight from a phone or a USB stick
```

There is no build step and nothing to install. Put the folder on any static host, such as GitHub Pages, and it also installs to the home screen and works offline after the first visit.

## Work on it

| Where | What |
|---|---|
| `js/content/` | Lessons, one file per component, plus tables and checklists. The schema is at the top of `engine.js`. |
| `js/models/` | The 3D models, built in code with `js/three/kit.js`. |
| `js/three/stage.js` | Orbiting, section cuts, pull-apart, labels, flow arrows. |
| `js/pages/`, `js/bench.js` | The screens and the shared 3D bench. |
| `js/jobs/` | Overhaul jobs: steps, tightness, checks, mistakes, and the 3D rig with its part numbers. `node tools/build-jobparts.mjs` refreshes the part list. |
| `js/sim/` | The live engine: `plant.js` is the model, `faults.js` what can break, `drills.js` the controls and drills, `session.js` the marking. |
| `js/chat/`, `js/vision/` | The offline assistant and the part recogniser. `tools/vision/` holds the training scripts. |
| `js/damage/`, `js/content/damage.js` | Damage drawings and what they mean. |
| `js/calc.js` | Calculators, tested against the worked examples in the manual. |

```
npm test                               # lessons, search and calculators
npm run models                         # geometry of every model
npm run smoke -- engine governor       # walks modules in a real browser (needs Playwright)
npm run smoke:advanced                 # walks jobs, drills, damage pages and the assistant in a browser
npm run files                          # after adding files or renaming parts
```

## Limits

Facts carry the manual sheet they come from. The models are not to scale; valve timing and pressure curves are illustrative. On board, the ship's own manuals, set points and permits to work come first.

The photo reader uses EfficientNet-Lite0 (Copyright Google, Apache License 2.0) and was trained with photographs from Open Images (CC BY 2.0, listed in `tools/vision/photos.json`). three.js is MIT licensed, the Barlow fonts are under the SIL Open Font License; the licences are in the folders.
