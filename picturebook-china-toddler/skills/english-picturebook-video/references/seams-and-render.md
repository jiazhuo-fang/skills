# Per-seam video assembly

## What the two paths actually do

- **Existing schema 1/2:** `preferences.transitionSeconds` applies independent `fade=in/out` filters **inside each scene**, followed by FFmpeg concat copy. `0` yields a straight cut; a positive value fades through black at every shot boundary. It is not a two-clip crossfade, does not overlap scenes and cannot choose a different effect per seam. Classical-poem films default to `transitionSeconds: 0` and the renderer forces a cut, because a same-room poem look must not flash to black. Other existing projects keep the stored fade behavior for reproducibility.
- **Chinese toddler schema 3:** Each incoming scene may set `shot.seamFromPrevious`. If omitted, it defaults to a hard `cut`. Explicit settings are recommended so the editor can see the intent. The compositor uses `xfade` plus `acrossfade` for actual overlaps; cuts remain direct and do not inherit `transitionSeconds`. Preview and final use the same seam decisions. There is no seam before scene 01.

Supported `type` values are `cut` (0 seconds), `crossfade` (FFmpeg `fade`), `fadeblack` (dip through black), `wipeleft`, and `wiperight`. Effects have a measured `durationSeconds` of approximately 1 frame to 1.5 seconds, rounded to the 30 fps delivery grid. A configurable whitelist avoids injecting arbitrary FFmpeg expressions. Other FFmpeg effects require deliberate adapter and test changes. `crossfade` does **not** mean `dissolve` in the FFmpeg sense: `fade` blends both pictures, whereas `dissolve` uses a different per-pixel replacement effect.

Put this on **the incoming scene** under `shot`, for example:

```json
"seamFromPrevious": { "type": "crossfade", "durationSeconds": 0.3 }
```

Editing only the seam changes the preview/final and their review tokens; it does **not** stale current images, narration or paid video clips. A changed camera, action, pose or image prompt still invalidates its relevant media.

## Creative choice before effect choice

1. **Same continuous action / matching pose:** `cut`. Verify the real last frame of A and real first frame of B match in character, prop ownership, screen direction, light and shot scale. `match_action` requires `cut`. If they do not match, correct a frame or add a bridge shot; a dissolve tends to ghost limbs and props instead of repairing continuity.
2. **Different location / passage of time:** a short `crossfade` can help when the visual endpoints are compatible. Inspect the middle frame for doubled characters and overlapped subtitles.
3. **Deliberate chapter/time change:** `fadeblack` can signal a break. Do not apply it to a continuous search in one room: it can feel like an interruption or the original complaint's flash to black.
4. **Picture-book page-turn motif:** `wipeleft`/`wiperight` if the narrative calls for it. Avoid using motion-heavy wipes at every boundary, especially for toddlers; effects should not compete with the visible action.
5. **No seamless source boundary:** no effect is a substitute for inspecting real frames. Packed same-space shots share one generation; unpacked neighboring units may start from the previous unit's returned last frame. Screenplay `startState`/`endState` text and post-render seam thumbnails are still necessary. Physically identical boundary frames, where present, must be visually checked for a duplicated hold; this module does not automatically delete one.

## Speech, music and subtitle safety

An overlapping transition shortens total playback by its duration. The timeline records the *visible* entry point of the next shot, the overlap, its spoken/caption start and final duration. The outgoing subtitle stops as the transition starts; the incoming subtitle begins when the incoming picture is fully visible. With `captions.burnIn: true`, v3 burns captions **after** composing shots, so blended frames do not ghost two sets of subtitles. The exported individual `final-segments/` remain clean in this mode; the assembled MP4 contains the burnt captions. External SRTs use the same corrected times.

When a seam overlaps, the next scene's narration is delayed until the overlap ends; any authored `shot.speechStartSeconds` adds another intentional pause for a visible setup. The end of the prior narration must have enough quiet tail for the outgoing transition. If incoming plus outgoing overlap plus speech placement exceeds the scene's measured narration slack, rendering **fails before cutting speech**; shorten the transition, switch to `cut`, move the line earlier, or increase `pauseSeconds` and recheck the measured clip duration. Subtitles for v3 start with actual planned speech placement and end shortly after the measured recording, not after a full silent hold. FFmpeg `acrossfade` is applied to quiet/padded areas, not deliberately to simultaneous spoken words. Music, if supplied, remains a continuous bed after the scene audio is joined.

`audioMix` in preferences may use `{ "duckMusic": true, "musicGain": 0.12 }` for v3; this is the toddler scaffold default. A side-chain compressor lowers the music while narration is present. Turn it off with `duckMusic: false` if the song itself is the story and re-listen for masking. Without registered music, no music filter is applied. These values are engineering defaults, not listening-based loudness certification.

## Technical and human verification

The renderer normalizes the source segments to a common 30 fps, pixel format and timebase before `xfade`. FFmpeg defines `xfade` offset relative to the cumulative assembled stream; `acrossfade` overlaps audio by the same number of seconds. The output duration and `.timeline.json` are checked against the actual MP4.

Run `workflow.mjs qc <project> --final`: for each seam the compact report stores `before` and `after` 320px thumbnails; for nonzero overlap it also stores the `middle` frame plus effect and duration. Watch every actual seam with sound at normal playback speed; check for flashes, morphing, duplicated holds, lost first syllables, subtitle disappearance, music level dips and awkward pacing. Record a pass/fail note only after watching the assembled output. Automatic FFmpeg black/freeze checks and still images cannot prove continuity or creative smoothness.

Sources: [FFmpeg xfade and concat filters](https://ffmpeg.org/ffmpeg-filters.html#xfade), [FFmpeg acrossfade](https://ffmpeg.org/ffmpeg-filters.html#acrossfade). Both inputs of `xfade` must have a matching size, frame rate, pixel format and timebase; `offset = previous assembled duration - overlap`. This Skill currently supports only the small documented effect palette above.
