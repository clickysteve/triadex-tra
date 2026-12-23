# TRIADEX-TRA

Read `docs/ARCHITECTURE.md` before changing code and `docs/THE-ORIGINAL-MUSE.md` before changing
`src/muse`. The research is done and written down: check `docs/OPEN-QUESTIONS.md` before repeating it.

* `src/muse` imports nothing outside itself. Classic behaviour changes only with a printed source.
* The `printed` vectors are evidence: never edit them to make a test pass.
* Anything not on the original panel gets the class `more` (red ink) and is absent in Classic Mode.
* No em-dashes in copy or docs.
* `npm test`, then `npm run test:e2e`.
