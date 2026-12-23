# The original Muse

How the Triadex Muse works, and how we know. The Muse was designed by Edward Fredkin and Marvin
Minsky at MIT and sold by Triadex, Inc. in the early 1970s.

Every statement is marked:

* **[V] verified**: printed in a Triadex manual, or visible in photographs of the instrument.
* **[I] inferred**: follows from verified facts, or agreed by independent sources, but not printed.
* **[A] assumed**: our choice, because no source says. See [OPEN-QUESTIONS.md](OPEN-QUESTIONS.md).

Short names (UM, PM, patent) are explained in [SOURCES.md](SOURCES.md).

## The panel

Eight slides cross forty rows. At the end of each row is a lamp showing the bit there. **[V]**

| Region | Rows, top to bottom | What the bit does |
|---|---|---|
| On-Off | OFF, ON | always 0, always 1 **[V, PM 1]** |
| Count | C½ | 0 in the first half of a beat, 1 in the second **[V, PM 1]** |
| | C1 C2 C4 C8 | 0 for 1, 2, 4, 8 beats, then 1 for as many **[V, PM 1]** |
| | C3 C6 | 0 for 3, 6 beats, then 1 for as many **[V, PM 1]** |
| B | B1 to B31 | a 31-bit shift register, moving down one row each beat **[V, PM 1]** |

The left of each table below is the slide nearest the left of the panel.

## THEME: what goes into the register

Slides W X Y Z. On each beat, count how many stand on a row that was 1 at the previous tick. An
even number (0, 2 or 4) puts a 1 into B1; an odd number puts in a 0. **[V: UM 19; PM 2 and 3]**

In logic terms B1' = NOT (W xor X xor Y xor Z). The register starts empty **[V, PM 2]**, so the first
bit in is always a 1 if every THEME slide reads 0.

**A misprint to know about.** The prose on PM page 1 says a *zero* is introduced for an even number
and then says a zero is introduced for an odd number too. Its own worked example, two pages later,
puts in a 1 for an even count, and so does UM page 19.

A THEME slide on C½ reads 1, because the bit is taken at the end of the beat. **[I]**

## INTERVAL: what note is played

Slides A B C D. **[V, UM 18 and 19; PM 1 and 3]**

* A counts 1, B counts 2, C counts 4. The total is a step of the major scale: 0 do, 1 re ... 6 ti, 7 do'.
* D raises the note an octave.
* So 7 and 8 are the same pitch, and the range is two octaves.

### Inside

A, B and C are encoded into an 8-bit number that presets an 8-bit counter. The counter divides an
oscillator set by PITCH, and what comes out is the note. D passes it straight through; without D a
flip-flop halves it. **[V, PM 1 and 2]** The output is therefore a square or pulse-like wave with no
envelope; repeated notes run together. **[I]** The eight divisors are not given anywhere. **[A]**

## The Conductor

| Control | What it does | |
|---|---|---|
| VOLUME, TEMPO, PITCH, FINE PITCH | slides marked 0 to 8 | **[V]** |
| OFF / ON / START | START is momentary: back to the beginning | **[V]** |
| AUTO / HOLD / STEP | run, stay on this note, one beat at a time | **[V]** |
| REST / NORMAL | REST turns the lowest note (0000) into silence | **[V]** |
| EXTERNAL / NORMAL | EXTERNAL takes tempo and pitch from another Muse by cable | **[V]** |

TEMPO, in beats a minute **[V, PM]**:

| 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| 54 | 60 | 120 | 300 | 350 | 480 | 564 | 660 | 1662 |

An INTERVAL slide on C½ doubles the notes. PITCH covers about 32 Hz to 4500 Hz, within 10 percent,
with A = 440 at about 4.5; FINE PITCH moves A from 416 to 476 Hz. **[V, PM]**

## Two Muses

A cable lets one Muse lead others in tempo and pitch while each keeps its own slides. **[V]** The
manual suggests two ways to use it, and both are buttons here **[V]**:

* the same THEME with the INTERVAL slides paired differently gives harmony (our ANSWER);
* the same THEME with INTERVAL eight rows further down gives the tune again eight beats later (our CANON).

Triadex also sold a matching amplifier and a light show with four coloured lamps. **[V, photographs]**
Which signal lights which lamp is not documented; we use A, B, C and D. **[A]**

## Reference sequences

In [`test/vectors/muse.json`](../test/vectors/muse.json), as plain JSON that any language can read.

**Printed** by Triadex, transcribed by hand, and reproduced exactly by `src/muse`:

1. PM 2 and 3: A=C1 B=B4 C=B2 D=B7, W=OFF X=B1 Y=B3 Z=B6. Ten beats of B1 and ten notes.
2. UM: Muser's Waltz, 24 beats of staff notation that repeat.
3. UM: the one- and two-octave scales.

**What each one proves.** The worked example (1) fixes the gate's polarity, since an empty register
puts in a 1. It has no count rows under THEME, so it does not show whether the counters move before
or after the gate reads them; that rests on UM 19, "at the previous tick". The waltz (2) proves less than it seems to: it is
printed as a loop, and a machine with the opposite polarity, or one that counts before it shifts,
falls into the same loop. It does rule out one published claim, that the gate also takes in the last bit
of the register.

**Recorded** from this engine: 96 beats of each manual recipe. These catch accidental changes. They
are not evidence about the original.

## The patent is not the product

US 3,610,801 (filed 1970, granted 1971) describes an earlier design: a 32-bit register, ten-position
switches, no count rows as shipped, a serial accumulator. It says how its authors thought about
tuning (a second of about 64:57, a third of about 63:50, both close to equal temperament) but is not
a description of the instrument that was sold.
