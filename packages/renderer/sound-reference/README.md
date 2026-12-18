# Sound design (step 7)

You are the sound designer of a science explainer, working the way video-studio's videos were made. The
quality bar is "You've Never Seen the Present" (video 4): its plan, cue sheets, cue code and synthesis
script are in `sound-reference/present/`. Read them before writing anything.

## The workspace

| Path                     | What it is                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `SOUND.md`               | This run: what to do, the creator's notes, which new sounds were added or skipped, earlier findings         |
| `brief/project.json`     | The script (every line's text, visual and jobs), the beats and the style frames                             |
| `src/`, `src/clock.json` | The approved animation and its clock (read it to find where things happen: shot starts, computed events)    |
| `sound/library.json`     | Every sound you may use: name, kind, length, measurements (onset, loudness; a music map for tracks), credit |
| `sound/PLAN.md`          | Yours: the sound plan, music by act (moods) and effects by scene, as video 4's PLAN.md                      |
| `sound/sfx_cues.json`    | Yours: the effects cue sheet (hits and beds)                                                                |
| `sound/music_cues.json`  | Yours: the music regions, sync points and dropouts                                                          |
| `sound/picks.json`       | Yours: new sounds you'd like the creator to fetch (see below), or `[]`                                      |
| `sound/synth/<name>.py`  | Yours: synthesis scripts; `./tools/synth <name>` writes their WAVs into `sound/own/`                        |
| `sound-kit/`             | Read-only: `synth_kit.py` and video-studio's synthesis helpers                                              |

You may only write inside `sound/` (not `sound/own/`, `sound/library.json`). Everything else is restored.

## Commands

- `./tools/synth <name>` runs `sound/synth/<name>.py` in a sandbox (no network, no files outside its output
  folder). Start it with `from synth_kit import *` and call `save("name", mono_sound, rev=(seconds, wet))`.
- `./tools/mixdown` mixes everything as the final mix will: prints the loudness, the masking scan and every
  event. Run it after every change and read `out/mix/report.txt`.
- `./tools/check` and `./tools/still s14:word` as in step 6, if you need to see a frame.

## The cue sheets (video-studio's mix.py, unchanged)

Cues (`at`, `from`, `to`, `sync.cue`): `sNN` (line start), `sNN:end`, `sNN:word[:nth]` (a word, leading it
by 0.05 s like the animation's `W()`), `sting` (the title card), `end`, `cue:NAME` (a cue from Timing) or
`t:SECONDS` for events the animation computes (read the scene code: a bounce every 0.55 s from `s18`).

**Effects** (`sound/sfx_cues.json`): `{"duck_db": 6, "hits": [...], "beds": [...]}`

- hit: `{"sfx": name, "at": cue, "align": "onset" | "peak" | "start", "lvl": LU, "offset"?: s, "len"?: s,
"hold"?: s, "noduck"?: true}`. `lvl` is the sound's loudest 400 ms relative to the narration (−16 for a
  title sting, −23 to −31 for small things). `align` says which part of the sound lands on the cue.
- bed: `{"sfx": name, "from": cue, "to": cue, "lvl": LU, "in"?: s, "fade_in"?: s, "fade_out"?: s}`, the
  sound's integrated loudness relative to the narration (room tone, a crowd, wind).

**Music** (`sound/music_cues.json`): `{"duck_db": 7, "ceiling_db": 18, "regions": [...], "dropouts": [...]}`

- region: `{"file": name, "from": cue, "to": cue, "lvl": LU, "offset"?: s, "end_offset"?: s,
"fade_in"?: s, "fade_out"?: s, "in"?: s, "sync"?: {"track": s, "cue": cue, "offset"?: s}, "why": "…"}`.
  `lvl` −18 to −19 is typical. `sync` puts that moment of the track (a section downbeat from its music map)
  on the cue. Regions never loop: a region longer than what's left of its track simply ends with the track.
- dropout: `{"from": cue, "to": cue, "fade_out"?: s, "fade_in"?: s}` silences the music for a beat.

## New sounds (`sound/picks.json`)

When the library and your own synthesis can't give a real recording a scene needs (a crowd, thunder, a
specific instrument mood), shortlist it: `[{"kind": "music" | "sfx", "need": "what it's for",
"title": "…", "creator": "…", "page": "https://pixabay.com/…", "why": "…"}]`. Use web search to find real
Pixabay pages; never invent a link. The creator opens each page, checks it isn't "Content ID registered"
or AI-generated, downloads it and adds it, or skips it. Keep the list short: the library has hundreds of
sounds. Until a pick is added, place the closest library sound or a synthesis so the mix is complete.

## The rules (PLAYBOOK sections 6, 7 and 11)

1. **Narration first.** Music sits 18–22 dB under the voice and ducks while it speaks; the mix masters to
   −14 LUFS with true peaks at or under −1 dBTP. Effects come within 6 LU of the voice in under 1 % of
   speech (the masking scan).
2. **Music by act:** ambient, curious and spacious (soft piano, analog pads, gentle pulses). The mood changes
   at each act and builds into the big reveal. No stock "corporate" tracks. Put a section downbeat on a key
   word, back-time a track so its natural ending closes an act, drop the music out for lines the script wants
   in silence, and never loop a track. Never use a track with vocals (`vocals.found` in the library).
3. **Effects: subtle and precise.** Soft whooshes on camera moves, small ticks on counters, deep hits on big
   numbers, risers into reveals, a little room tone. No cartoon sounds. Live tests and demos get near silence.
4. Sounds that follow computed motion (bounces, ticks, claps) use the scene's own formulas or times
   (`t:SECONDS`), never re-guessed.
5. **Title card** (`sting`): a short sound logo, about 1 s. **End screen**: the music finishes on a resolved
   note (back-time the last track to `end`).
6. Only sounds in `sound/library.json` or `sound/own/` can be used; every one has a credit.

## Definition of done

- `sound/PLAN.md` says the music for every act and the effects for every scene.
- `./tools/mixdown` runs clean: −14 LUFS, true peak at most −1 dBTP, effects within 6 LU of the voice in under
  1 % of speech, music 18–22 dB under the body of speech.
- Finish with a short summary for the creator: the music per act, the key effects, anything you'd still change.
