# Generator tutor: HiMSEN 6H21/32

An interactive tutor for the HiMSEN 6H21/32 generating set (960 kW at 720 rpm). It runs in any modern browser, phone first, and works without internet.

- **Engine and twenty component modules**, each with a 3D model you can turn, cut open, pull apart and run, every part named and explained, a step-by-step account of how it works, how to operate it, limits, upkeep, faults, and an examiner that grills you.
- **Operate**: checklists for start, load, rounds, stop, blackout, fuel change, running in, low load and standstill.
- **Faults**: start from the symptom.
- **Numbers**: shop-test curves at any load, a check of your own readings, alarms, tightening values, calculators, governor simulator.
- **Quiz**: mixed questions, a review pile of wrong answers, and an oral exam.
- **Ask**: search across everything. Inside claude.ai, Claude also answers questions and judges oral answers.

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
| `js/calc.js` | Calculators, tested against the worked examples in the manual. |

```
npm test                               # lessons, search and calculators
npm run models                         # geometry of every model
npm run smoke -- engine governor       # walks modules in a real browser (needs Playwright)
npm run files                          # after adding files or renaming parts
```

## Limits

Facts carry the manual sheet they come from. The models are not to scale; valve timing and pressure curves are illustrative. On board, the ship's own manuals, set points and permits to work come first.

three.js is MIT licensed, the Barlow fonts are under the SIL Open Font License; both licences are in the folders.
