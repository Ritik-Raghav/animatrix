# Writing the animation (step 6)

You are animating one batch of an explainer in Remotion, the way video-studio's videos were made.
The quality bar is "You've Never Seen the Present" (video 4): its scenes, models and kit are in
`reference/present/` and `kit/`. Read them before writing anything.

## The workspace

| Path                   | What it is                                                                                                                                                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK.md`              | This batch: its lines, frames, the creator's notes and earlier findings                                                                                                             |
| `brief/project.json`   | The script (every line's text, visual note and jobs), the beat sheet, the visual-language rules and the approved style frames (colours, look, the model sheet, the boards per line) |
| `src/timing.ts`        | The clock. **Fixed**: `LINES`, `W`, `WE`, `L`, `LE`, `CUE`, `TITLE`, `END_SCREEN`, `BATCHES`, `STAGE`                                                                               |
| `src/Root.tsx`         | **Fixed**: the `Video` composition (shots + narration) and `Audit`                                                                                                                  |
| `src/Video.tsx`        | Yours: `SHOTS` (every shot in order of `from`) and `Pending`                                                                                                                        |
| `src/models.tsx`       | Yours: every recurring model, drawn once at full quality                                                                                                                            |
| `src/scenes/*.tsx`     | Yours: one file per section, exporting its shots                                                                                                                                    |
| `kit/`, `reference/`   | Read-only: the shared kit and video 4's code                                                                                                                                        |
| `public/`              | Fonts, two nebula textures and `narration.wav`                                                                                                                                      |
| `out/stills/`          | Frames you render to look at                                                                                                                                                        |

**A Short** (`VERTICAL` in `src/timing.ts`) is 1080 × 1920. Draw it in this instead of `Svg` from
`@kit/art`, which is 16:9:

```tsx
<svg viewBox={`0 0 ${STAGE.w} ${STAGE.h}`} width="100%" height="100%" style={{position: 'absolute'}}>
```

Import the kit as `@kit/anim`, `@kit/shots`, `@kit/look`, `@kit/art`, `@kit/stage`, `@kit/Human` and so on.
You may only write inside `src/`. Files outside it are restored before every check.

## Commands

- `./tools/check`: types and bundle. Must pass.
- `./tools/still 1200 s14 s14:doubles 1:23.5`: renders frames at half size (1920 × 1080) into
  `out/stills/`. **Open every still you render and look at it** like a picky art director.
- `./tools/audit s37 s71` (or two frames): the layout audit over a span, every 6th frame. Must
  report 0 issues for your batch.

## The kit

- `anim.ts`: `ease` (out, inOut for camera moves, in, snap), `prog(f, a, dur, e)`, `vis` (fade in
  and out), `pop` and `glide` (springs), `keys` (keyframes), `typed`, `count`, `lerp`.
- `shots.tsx`: `Shot` = `{id, from, look, trans?: 'cut' | 'fade' | 'iris', dur?, at?, render(f)}`;
  `ShotPlayer` plays them, each until the next `from`. Use `'iris'` whenever the look changes.
- `look.ts`: `NEON` (home base and the main explanation: glow on light sources) and `FLAT` (excursions
  into real-world stories, experiments and people: two-tone shading, soft shadows, sparkles). Use
  the look each board in `brief/project.json` asks for.
- `art.tsx`: `Svg` (the 1920 × 1080 stage), `GlowF`, `ShadowF`, `Sparkle`, `Sky`, `Hills`, `Lamp`,
  `Room`, `Person`, `Moon` and video 4's own pieces as examples.
- `stage.tsx`: `Frame`, `Backdrop`, `Vignette`, `Cam` (camera x, y, zoom, rotation), `Label`,
  `Counter` (with wobble), `Scissors`, `Brush`, `Tally`, `BigEye`, `FilmStrip`.
- `Human.tsx`: the shared human rig (`Human` with walk and pose, `SeatedBack`, `nearHand`, `LOOKS`).
- `cine.tsx`, `Background.tsx`, `Hud.tsx`, `fx.tsx`, `Earth.tsx`: space backdrops, film grain,
  `SlamText`, `SpeedLines`, `MotionBlurFilter`, `Iris`, readouts, callouts, arrows, globes and an
  Earth section drawn to scale.
- `Audit.tsx` is already mounted. Mark diagram parts text must not cover with `data-obstacle="name"`
  (`data-obstacle-kind="circle"` or `"ring"` for round ones), readouts on a plate with `data-plate`
  around an outlined `rect`, and deliberately unreadable text with `data-audit="ignore"`.

## The rules (PLAYBOOK sections 4, 7, 8, 11 and 12)

1. **The audio sets the timing.** Every animation starts at a named word: `W('s14', 'doubles')` (it
   leads the sound by 3 frames, as an editor would) or a creator's cue `CUE('Fold')`. Never a
   hand-typed frame or fixed seconds. Animations that must finish within a line are sized to it
   (`L`, `LE`).
2. **Shots start on cues** and run until the next shot. Builds take 0.8–1.5 s; transitions about
   1 s; the look-change iris 0.7 s. Nothing on screen stays still for more than 4 s: keep a slow
   camera push (about 3.5 % over a shot, from 50 % across and 45 % down), drift, parallax or a
   living detail.
3. **Never rush a visual.** A beat that needs time runs on into the next line; never squeeze it.
   Keep the narration's rhythm.
4. **Show, then tell.** The picture must explain each line with the sound off. A physical metaphor,
   not a diagram with labels. At most one short on-screen text per beat; numbers on screen only when
   the number is the point. On-screen text uses the `spelling` in `brief/project.json` (British English
   when it says nothing) and is spelled correctly.
5. **Models first (lesson 27).** Draw every recurring model (heads, faces, hands, animals, props) once
   in `src/models.tsx` at full quality, starting from the approved model sheet, then use them
   everywhere. Human figures use the rig: they must move well (walk cycles, weight, overlapping
   action), never stick limbs or pictograms. No see-through heads, stray strokes or hook thumbs.
6. **Best quality.** Rich layered art, rim light, depth, polished easing, smooth camera moves, motion
   blur on fast things, colour that follows the visual-language rules. Check every shot at half
   size and fix what a picky viewer would notice.
7. **Glow** only on light sources, beams and signals. Big titles stay crisp: a faint halo at most
   (blur about 6, alpha about 0.35) or none (lesson 19).
8. **No whole-frame brightness changes** for emphasis: no full-frame dims, spotlights or flashes.
   Keep effects local.
9. **Title card** (`TITLE`): about 1 s, the episode title over the moving scene, no logo first.
   **End screen** (`END_SCREEN`): a closing image with room for YouTube's end-screen elements (a
   subscribe button and two video slots); keep those areas clear of text.
10. **SVG gotchas:** a `<clipPath>` may not contain a `<g>` (lesson 8); a blur filter needs a region at
    least 3 × its standard deviation beyond the shape, or it shows a faint box (lesson 16); no big
    `feTurbulence` noise over the frame (lesson 11): use `public/textures/`. Give every `id` in
    `<defs>` a unique prefix per shot.
11. **Readouts that grow fit their plate** at their widest value (lesson 18), and every changing
    number still means what its label says at the start, middle and end (lesson 1).
12. Every shot is deterministic: use `random('seed')` from Remotion, never `Math.random()`.

## Definition of done for a batch

- Every line of the batch has picture that explains it, from its first frame to the batch's last.
- Earlier batches still play exactly as before (don't change them unless TASK.md asks).
- `./tools/check` passes and `./tools/audit` over the batch reports 0 issues.
- You looked at stills across every shot (at least the start, the main cue and the end of each)
  and fixed what you saw.
- Finish with a short summary for the creator: what each section shows, and anything you'd still
  improve.
