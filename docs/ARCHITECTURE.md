# How it is built

```
src/muse/      the generative engine. Imports nothing outside itself.
  rows           the 48 rows and what each reads
  machine        one Muse: state, gate, interval, cycle finder
  ensemble       up to four on one clock: rates, N rows, drift, takes
  pitch          scales, tunings, the reconstructed divisors
src/app/       the instrument, still with no browser in it (except store)
  piece          the document; Classic Mode's view of it; files and links
  perform        Muse bits → notes. Everything that sounds goes through here
  compose        mutate, shuffle, canon, answer
  booklet        the manual's recipes and ours
  player         transport: units → milliseconds
  store          undo, localStorage
src/audio/     voices, mixer and effects, offline rendering
src/midi/      ports, notes out, clock in, MIDI files
src/grid/      the Launchpad layout, as pure functions
src/ui/        the panel
```

## Rules worth keeping

1. **One path to a note.** Live sound, MIDI, the glass, WAV and MIDI files all read the same
   `Performer`. Do not compute notes anywhere else.
2. **Determinism.** A piece plus START always gives the same events. Random choices come from
   `hash(seed, purpose, muse, time)`, never from a running generator, so adding one does not shift the others.
3. **Time.** The engine counts units, a quarter of a beat each (a Muse at ×2 still has whole half beats).
   Only `player` knows milliseconds. It plans 90 ms ahead from a timer in a Worker.
4. **Classic Mode is a view.** `heard(piece, true)` returns the piece as the original could play it. The
   stored piece is untouched.
5. **Blue and red.** Anything not on the original panel has the class `more`.

## What comes from slopfactory-core

`audio` (Mixer), `engines` (drive and tone, as an output chain), `export` (WAV, ZIP, file names) and
`grid-controller` (Launchpad and others). Its commit is pinned in `package.json`.

What does not, and why:

* **`NotePlayer` and `render`** take whole MIDI note numbers and start a new instrument for each note.
  A Muse is one oscillator that never stops, in any tuning, with glides. So `voices` and `render` are here.
* **`midi`** in Core has interfaces only. `ports` and `follow` are modelled on emmm's.

## Should the engine live in Core?

It could: `src/muse` has no dependencies and could move as it stands. It has not, because the
reason to move it was to share it with Grid Theory, and Grid Theory is C++ and cannot use TypeScript.
What can be shared is the evidence, so the reference sequences are plain JSON
(`test/vectors/muse.json`). If a second web app wants a Muse, move the folder then.

**Grid Theory's version**, for comparison. Its logic is right: it agrees with the Programming
Manual's worked example. It differs in starting at the first beat after START (this engine also plays
beat 0, the reset state), in mapping D to an octave of whatever scale is set, and in having no model of the
pitch or tempo controls. No change to it is needed.

## Tests

`npm test` runs the logic: the printed sequences, cycles checked against brute force, determinism,
drift, takes, tempo and pitch laws, Classic Mode, files and links, the scheduler against a fake
clock, following a jittery MIDI clock, note-offs, MIDI files.

`npm run test:e2e` drives the built app in Chromium: it listens to the output, moves slides, measures the
pitch of every note of an exported scale, and plays a pretend MIDI port and Launchpad. Real MIDI
hardware has not been tried.
