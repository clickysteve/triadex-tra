# TRIADEX-TRA

A playable reconstruction, and a continuation, of the Triadex Muse: the early 1970s machine by Edward Fredkin and
Marvin Minsky that composed its own tunes from a shift register and eight slides. It runs in a
browser. From the [Slop Factory](https://github.com/clickysteve/slopfactory).

![The panel](docs/img/extended.jpg)

Press START. Then move a slide.

* **Blue ink is the original.** Eight slides, forty rows, and every sequence printed in the Muse's
  manuals plays exactly.
* **Red ink is ours.** Three more Muses that can listen to each other, more counters, slides for
  accent and glide, scales and tunings, slides that drift, voices, an amplifier, and a sheet of glass that shows
  the tune that is coming.
* **CLASSIC MODE** puts all the red away.

It sends and follows MIDI, works from a Launchpad, and exports WAV, stems and MIDI files. Pieces are
saved in your browser, to files, or as links. MIDI needs Chrome, Edge or Firefox.

![Classic Mode](docs/img/classic.jpg)

## Documentation

| | |
|---|---|
| [THE-ORIGINAL-MUSE.md](docs/THE-ORIGINAL-MUSE.md) | How the hardware works, each fact marked verified, inferred or assumed |
| [OPEN-QUESTIONS.md](docs/OPEN-QUESTIONS.md) | What is not known, and what we did about it |
| [EXTENSIONS.md](docs/EXTENSIONS.md) | What was added and why |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the code is arranged |
| [SOURCES.md](docs/SOURCES.md) | Where it all came from |

## Development

Node 22.

```bash
npm install
npm run dev
npm test
npm run test:e2e
```

An independent homage, not connected with Triadex, Fredkin or Minsky. MIT licence.
