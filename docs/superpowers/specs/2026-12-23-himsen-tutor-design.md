# HiMSEN H21/32 tutor: design

**Why.** One place to learn, look up and be examined on a 6H21/32 generating set, so the engineer never has to go elsewhere with a question about it.

**Who.** One marine engineer, mostly on a phone, often with poor internet.

## What it does

- **Whole engine**: 3D generating set that runs, cuts open, explodes, shows each fluid system, and reads out shop-test values at any load.
- **One module per component**: its own 3D model with named parts, working principle played on the model, how to operate it, limits, maintenance, faults, and a quiz.
- **Operate, Faults, Numbers**: procedures, symptom finder, calculators, and a check of today's readings against the shop test.
- **Quiz centre**: multiple choice, name-the-part on the 3D model, oral-exam questions, and a review pile of wrong answers.
- **Ask**: search over everything; answers from Claude where the host page allows it.

## Approaches considered

1. **Plain web page, no build step, three.js, models generated in code (chosen).** Small download, works offline, every part can be named, cut and animated.
2. React app with downloaded CAD models. No open CAD exists for this engine; files would be large and parts unnamed.
3. Illustrated 2D diagrams. Lighter, but the brief asks for 3D.

## Rules

- Facts carry their manual sheet number. Facts from the web or general engineering practice are marked as such.
- Where two manuals disagree, show both and say so.
- Models explain; they are not to scale and not for measuring.
- The repository is public: no ship name, owner, engine numbers or people's names.
