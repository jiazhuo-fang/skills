# Production commands

Contents: setup; story and reviews; media import and narration; preview; animation and delivery; edits; recovery.

Run commands with Node.js 22+; media processing requires FFmpeg and FFprobe with the ASS subtitle filter. Prefix scripts with their installed absolute path when outside the Skill directory. The project is separate from the installed Skill.

## Setup and preference reuse

```bash
node scripts/workflow.mjs init /path/to/story --title "Benny and the Apple" --route byteplus-ark
node scripts/workflow.mjs doctor /path/to/story
```

Use manual-seedance for manual generation, byteplus-ark for the configured API route, or local-motion-book for explicitly accepted illustrated output. There is no implicit paid default.

Write a partial settings JSON file when changing preferences, for example:

```json
{"voice":{"engine":"say","name":"Samantha","rate":135},"outputRatio":"9:16","pauseSeconds":0.7}
```

Verify the chosen macOS voice exists with `say -v '?'`; system voices are a convenient local option and may not match a professional narration service. Do not automatically download voices.

```bash
node scripts/workflow.mjs preferences /path/to/story --from /path/to/settings.json --save-to /path/to/my-picturebook-preferences.json
node scripts/workflow.mjs init /path/to/next-story --title "The Lost Star" --preferences /path/to/my-picturebook-preferences.json
```

To reuse an entire series setup (preferences, illustration style, character bible and approved anchor):

```bash
node scripts/workflow.mjs init /path/to/next-story --title "The Lost Star" --reuse /path/to/previous-story
```

This does not carry over story approval, spending authorization or scene media. A previously approved anchor can be reused without another generation request.

The theme and story remain project-specific. Reuse a character bible and import a known role anchor when the user wants the same series character. Keep that character definition synchronized with the imported anchor.

## Creative brief and story review

```bash
node scripts/workflow.mjs brief /path/to/story --request "帮我做静夜思的古诗创作视频"
node scripts/workflow.mjs validate /path/to/story
node scripts/workflow.mjs review /path/to/story
node scripts/workflow.mjs confirm-review /path/to/story --user-note "用户原话"
node scripts/workflow.mjs approve /path/to/story --stage story-review --confirm
node scripts/workflow.mjs approve /path/to/story --stage story --confirm
```

Infer missing high-level direction from the request, record must-fill requirements, and wait for confirmation. `brief --confirm` fails while a named poem still lacks its original text, audience age, or while a generic poem request has no named work. It also requires `--user-note`. `review` writes the review JSON, HTML, canvas and delivery receipt. Present the canvas animation and scene explanation, accept edits, and regenerate the review after every change. Do not approve the story or start media generation before the user confirms the current review. Formal production, regression, or “review after the result” is not that confirmation.

## Story and reviews

The agent writes original storyboard content, rather than calling an assumed text-generation API.

```bash
node scripts/workflow.mjs validate /path/to/story
node scripts/workflow.mjs story-plan /path/to/story
node scripts/workflow.mjs generation-plan /path/to/story
node scripts/workflow.mjs prompt-audit /path/to/story
node scripts/workflow.mjs approve /path/to/story --stage story --confirm
```

For v3, `story-plan` and `prompt-audit` are read-only and work before media exists. The first reports an **authored minimum** total after overlaps, per-shot model requests and rough speech estimates; the second shows the **actual compiled prompt text** and provider input roles without uploading image bytes. Choose an editorial target duration, split crowded shots and resolve deterministic prompt conflicts *before* approving. See `integrated-production.md` and `prompt-audit.md` for the tadpole example and human-only semantic checks. Record story, anchor, preview and pilot approval only after actual review or explicit user delegation covering that creative decision. An approval is not a spending grant. Existing authorization and preferences persist; do not ask repeatedly for the same thing.

## Media import and narration

Register external assets after they are generated/downloaded. Accept input paths with spaces. Images become PNG, audio becomes WAV, and imported clips are normalized to silent H.264 MP4. Generated clips may contain audio, but the renderer always maps only the separately approved narration.

```bash
node scripts/workflow.mjs register /path/to/story --kind anchor --file /path/to/anchor.png
node scripts/workflow.mjs approve /path/to/story --stage anchor --confirm
node scripts/workflow.mjs register /path/to/story --kind image --scene 01 --file /path/to/scene01.png
node scripts/workflow.mjs register /path/to/story --kind audio --scene 01 --file /path/to/line01.mp3
node scripts/workflow.mjs register /path/to/story --kind clip --scene 01 --file /path/to/scene01.mp4
node scripts/workflow.mjs register /path/to/story --kind music --file /path/to/licensed-music.mp3
```

Repeat scene imports as needed. Register the anchor before images and images before clips. For **v3** register/generate **narration before the anchor and scene images**, re-run `story-plan` to see measured length, and revise pacing before paid media. Use the chosen TTS service or import externally produced audio; `clip-audio` cannot provide the required pre-animation voice preview in this profile. For other projects the historical media order is unchanged.

```bash
node scripts/workflow.mjs narrate /path/to/story
node scripts/workflow.mjs story-plan /path/to/story
node scripts/workflow.mjs prompt-audit /path/to/story
```

External connector invocation remains the agent's responsibility; the CLI does not invent one. V3 respects the authored shot minimum and grows it if measured speech + speech offset + pause needs more time; v1/v2 keep their legacy narration-timed behavior. Recheck request seconds and the full story rhythm if a shot expands.

## Preview

```bash
node scripts/workflow.mjs preview /path/to/story
node scripts/workflow.mjs approve /path/to/story --stage preview --confirm
```

Preview is a 540 px-wide still-image MP4 with real voice and bilingual subtitles (or clean video plus SRTs when burn-in is off). Final output is 1080 px wide at the selected ratio. English and Chinese SRT files and an editable scene manifest accompany each video. Legacy timing follows measured voice plus pause; v3 preserves the planned acting duration, delays speech by `shot.speechStartSeconds` when present, and expands only if audio cannot fit. A short animation source holds its last frame to preserve narration; review unusually long holds.

Listen and inspect representative frames for character consistency, pronunciation, line wrapping and Chinese glyph coverage. The doctor checks that the ASS filter exists; it cannot prove a particular font contains every glyph.

## Animation and delivery

Read byteplus-ark.md for bounded authorization. General stories pilot the first scene; version-3 Chinese toddler stories pilot the hardest expressive beat named by `videoPlan.pilotSceneId`. Read `video-production.md` for feasibility, casting and QC gates.

```bash
node scripts/workflow.mjs generation-plan /path/to/story
node scripts/workflow.mjs videos /path/to/story --scene 01
node scripts/workflow.mjs poll /path/to/story
# For version 3, replace 01 with the actual pilot ID from status/plan:
node scripts/workflow.mjs qc /path/to/story --scene 01
node scripts/workflow.mjs qc /path/to/story --scene 01 --decision pass --note "Specify the observed action and audible role."
node scripts/workflow.mjs approve /path/to/story --stage pilot --confirm
node scripts/workflow.mjs run /path/to/story --until final --watch --max-wait 50
# Version 3: inspect remaining clips, then record a decision for each before rendering:
node scripts/workflow.mjs qc /path/to/story --all
# After recording a decision for each scene and rendering the final:
node scripts/workflow.mjs qc /path/to/story --final
node scripts/workflow.mjs qc /path/to/story --final --decision pass --note "Reviewed every seam, voice and subtitle on the assembled MP4."
```

Repeat run while known tasks remain. It advances ready stages, polls/downloads existing jobs and fills a bounded queue. It stops at missing decisions, credentials, assets or exhausted authorization. No always-running background daemon is installed. Image generation uses a bounded queue; video tasks are bounded by video.maxConcurrent (default two). Strict rendering waits for a current QC decision on **every** clip, including general and poem films; `qc --all` only measures, never approves on behalf of a person. `local-motion-book` is the illustrated exception.

```bash
node scripts/workflow.mjs render /path/to/story
# Only for explicitly accepted illustrated output:
node scripts/workflow.mjs render /path/to/story --motion-book
```

Final animation requires all current clips, and v3 additionally requires reviewed QC evidence. Version-3 delivery remains pending until the assembled file receives its own current final review. Motion-book is a separate illustrated route with a slow image zoom. With brief.route=local-motion-book, run --until final produces that illustrated output after preview approval. Optional music is mixed quietly with a limiter. Each output is probed for audio/video and total duration; delivery-report.json contains request statuses and returned usage, with monetary cost left unknown unless verified externally.

## Local changes

Edit only the user's selected storyboard scene or preference field, validate and inspect status. Prompt changes automatically stale dependent assets. Preserve existing file versions until replacements succeed. To request a new variant without changing a prompt:

```bash
node scripts/workflow.mjs invalidate /path/to/story --kind clip --scene 03
node scripts/workflow.mjs status /path/to/story
```

English changes require new narration and subtitles; images remain reusable. Image-prompt changes require that scene's image and clip. A changed voice requires new narration and a new preview; clips need replacing only when their requested duration changes. Caption-only changes require re-rendering, not paid image/video generation.

## Recovery

Use poll to retry a failed download. Do not resubmit a successful job. If POST returns no usable response, inspect the provider console, then reconcile its ledger record:

```bash
node scripts/workflow.mjs reconcile /path/to/story --request RECORD_ID --task PROVIDER_TASK_ID
# For an uncertain image request, use the verified HTTPS output URL:
node scripts/workflow.mjs reconcile /path/to/story --request RECORD_ID --url VERIFIED_OUTPUT_URL
# Only after verifying no task was created:
node scripts/workflow.mjs reconcile /path/to/story --request RECORD_ID --verified-not-created
```

The single-process .workflow.lock prevents overlapping mutations. A crash may leave it behind: verify the recorded process has ended before removing that lock. Never delete it merely because a request is slow.

For old projects, keep old byteplus-ark-state.json and media. Register existing approved assets once, and reconcile known unfinished task IDs into the new ledger if needed; do not regenerate merely because the new ledger starts empty.
