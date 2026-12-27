# Project data contract

`brief.json` holds the brief, route, channel and `creativeBrief`. The creative brief stores user direction, must-fill requirements such as source text, and later model proposals. Story approval requires a confirmed brief with those requirements filled. `storyboard.json` holds approved creative content. `preferences.json` holds rendering/voice/provider choices. `workflow-state.json` schemaVersion 2 is the single execution ledger. The storyboard schema version is independent of the execution-ledger version. `outputs/story-review.json` is the current human-review package and must match the story key before `story-review` or `story` approval. `outputs/story-review-delivery.json` records that the canvas package was generated for that story key. `workflow-state.reviewConfirmation` stores the user's confirmation words. Approval fails without both records.

## Storyboard

Accept storyboard schemaVersion 1 and 2 for compatibility; default general-purpose stories to version 2. Use version 3 for the `china-toddler-2-3` creative profile. Require title, profile, stylePrefix, visualBible.anchorDescription and 1–24 scenes. If sceneCount is present, it must match the scene array length. IDs must be unique and use only letters, digits, underscores and hyphens.

When scenes exist, also require `contentCreation`. Follow `content-creation.md`. The package holds `audienceAnalysis`, `directorStatement`, `worldBible`, `characterBible`, `storySpine` and `beatBoard`. A classical poem also needs `caregiverGuide`, and each shot needs `setting`, `framing`, `shotSize`, `cameraAngle`, `screenDirection`, `blocking`, `floorMarks`, `performanceCue`, `sound`, `aiRisk` and `fallback`. Character names must be specific; `旅人` or `traveler` alone is not a character.

Each scene requires id, title, durationSeconds (2–30 in legacy stories, **4–30 authored minimum in v3**), imagePrompt and motionPrompt, plus a spoken line in the brief language. English and Chinese may both be present when the brief asks for bilingual delivery. focusWords and legacy keywords are optional. Story-level learningGoal and focusWords may explain the educational aim. Keep explicit duration strings out of new motion prompts; the adapter supplies the real requested duration.

```json
{
  "schemaVersion": 2,
  "title": "Benny Shares an Apple",
  "profile": "vertical-short",
  "sceneCount": 6,
  "learningGoal": "Can I share it with you?",
  "focusWords": ["share", "friend", "happy"],
  "stylePrefix": "Warm wax-crayon picture-book illustration, no text.",
  "visualBible": {"anchorDescription": "Small brown rabbit, long ears, blue scarf.", "mustKeep": ["blue scarf", "brown fur"]},
  "scenes": [{"id":"01", "title":"An apple", "english":"Benny found a red apple.", "chinese":"本尼找到了一颗红苹果。", "durationSeconds":5, "imagePrompt":"Keep the anchor. Benny finds an apple in a meadow.", "motionPrompt":"Benny leans closer. Grass moves gently. Stable camera, preserve exact character design."}]
}
```

The illustration above shows one scene for field reference; a six-scene story must contain all six entries.

### Version 3: Chinese toddler + caregiver creative contract

Use `workflow.mjs init <dir> --title "..." --audience china-toddler-2-3` for an empty version-3 scaffold. The complete production example is `examples/china-toddler-sock/storyboard.json`. **Version 3 is a planning/validation contract, not a claim that the current provider chains real last frames or that the renderer supports within-shot dialogue.** Read `video-production.md` for the video and QC gates.

- `audience`: `market: "CN"`, `ageMonths: [24,36]`, `homeLanguage: "zh-CN"`, `englishStartingPoint: "new" | "some"`, `caregiver: "parent" | "other-caregiver"`. These fields make the target explicit; they are not a developmental diagnosis.
- `creativeIntent`: nonempty `childNeed`, `caregiverNeed`, `developmentGoal`, `observableResponse`, `englishPhrase`, `usageMoment`, `playfulMechanic`, `resolution`, and `parentGuide` with `before`, `during`, `after`, `offscreenPlay`. `screenUse` must be `"caregiver-reference"`: screen-free interaction is the child-facing recommendation for under-three children.
- `videoPlan.pilotSceneId`: a valid scene id chosen for the most difficult expressive/visual beat. For v3 this is the only clip eligible for generation before pilot QC and approval; the `smart-budget` pilot model is assigned to this scene. Choosing a pilot does not add a video-generation request on its own.
- `cast`: an array of `{id, visualDescription, voice, voiceRole, voiceStyle}`. A narrator may omit `visualDescription`; every visible actor needs one. `voiceRole` is `child`, `caregiver`, `peer` or `narrator`; casting is about dramatic identity rather than animal species. `voice` is the actual TTS voice identifier for the selected engine (or a planned identifier if importing recordings). Distinct speaking roles require distinct voice identifiers in this profile. The renderer currently produces **one English utterance and one speaker per scene**; split alternating dialogue into separate scenes. A scene's optional `voice` must agree with the corresponding cast voice.
- Each scene keeps the existing `english`, `chinese`, `durationSeconds`, `imagePrompt`, `motionPrompt`. Add `beat` (`hook`, `explore`, `surprise`, `resolve`, `settle`), `speaker` (a cast id), `lineType` (`narration` or `dialogue`) and `shot`.
- `shot`: `setting`, `characterIds` (visible cast ids), `framing`, `camera`, `startState`, `visibleAction` (one principal action), `endState`, **`pacing: {setupSeconds, actionSeconds, reactionSeconds}` summing to `durationSeconds`**, optional `speechStartSeconds` (nonnegative, leaving time for speech), `performanceCue` (specific expression/acting), `viewerShouldNotice` (what the audience should visually perceive), `acceptance: {mustSee: [...], rejectIf: [...]}` (nonempty observable checklists), `continuityFromPrevious` (`opening`, `same_space`, `match_action`, `new_space`), `negativeConstraints` (at least one prohibition), and for all except the first scene `fromSceneId` (the previous id). A continuous shot copies the exact prior `endState` text into its `startState` and `same_space` keeps the same setting. This is a textual continuity check, **not** an image comparison or a guarantee of matching pixels. Packed units use the first shot image, or the previous unit's last frame when continuity allows; state continuity still needs visual review.
- Optional `shot.seamFromPrevious: {type, durationSeconds}` belongs to the **incoming** scene (never scene 01). Missing means `cut`/0 seconds; supported types: `cut`, `crossfade`, `fadeblack`, `wipeleft`, `wiperight`. `match_action` must be a cut. This changes rendering and approval tokens, **not** the paid clip fingerprint. Read `seams-and-render.md` for dialogue-safe audio timing and correct subtitle offsets.
- At least one scene has `interaction: {caregiverCue, childMayDo}`. This is a *caregiver note*, not another spoken scene line or text to render onto the image. One English phrase should occur in the spoken scenes. Image and motion prompts must actually describe the shot's action and constraints; the validator cannot prove this semantic alignment.

The version-3 validator fails missing structure, broken references and inconsistent speaker/voice identifiers. It warns on potentially dense toddler lines, many characters or long shots; these are **editorial heuristics**, not developmental cut-offs or proof of educational effect. A valid file is allowed into the existing pipeline only after human story, shot-feasibility and caregiver review per `story-rules.md`. The user must still approve any paid generation and review the media. `workflow.mjs qc` produces `outputs/qa-report.json` and small `outputs/qc-thumbs/` previews; a version-3 pilot/final is gated on current technical evidence plus per-clip human review recorded in `workflow-state.json` under `qc`. The assembled final requires a separate current `qcFinal` review before delivery is marked current.

`workflow.mjs story-plan <project>` is read-only and requires **no assets**. It forecasts scene count, planned runtime (after seams), rough words/rate speech time, selected pilot, whole-second model request duration and blockers. The first run is tentative; after recording/importing narration run it again for measured speech, actual scene duration and overlap/30s admission for Seedance 2.6 Flash. A v3 project uses narration-first staging; clip-native audio alone cannot satisfy the preview/speaker gate. `shot.pacing` is an editorial expectation, **not** an exact timestamp instruction to the generative video model. Editing only `speechStartSeconds` or `pacing` will require updated preview/approvals but does not stale the original paid clip unless its requested duration grows.

`workflow.mjs prompt-audit <project> [--scene ID]` compiles the **same prompt text** used by the provider image/video adapters, plus model/role/reference status, timing, voice and actionable blockers. It is read-only and never emits image data or secrets. Run it before story approval and after images are imported to check actual first-frame dimensions/ratio. The v3 authorization and paid submission paths reject deterministic prompt contradictions; human review must still verify semantic consistency between the first image, motion, acting, role and plot. See `prompt-audit.md`.

## Preferences

Current general defaults are 9:16 fullscreen artwork and delivery, pauseSeconds 0.6, minSceneSeconds 3, Edge TTS `kid-cute` and optional burned-in bilingual captions. The toddler scaffold instead selects strict review, a warm adult narrator preset, no automatic word-card ending, clean video with SRT files for the caregiver, and `audioMix: {duckMusic:true, musicGain:0.12}`. Existing preferences merge with defaults. Explicit model environment overrides remain supported. Legacy `transitionSeconds` fades *individual* scenes and stays unchanged for v1/v2; v3 uses only per-seam `shot.seamFromPrevious`.

Voice engines: import, edge-tts, say (macOS), or clip-audio. No cloud TTS key or endpoint is assumed. `voice.name`, `voice.rate`, and the version-3 cast's chosen voice participate in narration invalidation. The story's cast voice takes precedence over preset role mapping when no scene override is present.

Use a user-selected preferences file to reuse settings between projects. Do not store secrets in it. The route belongs to brief.json, not the reusable voice/style settings. Reusable role anchors are imported separately as media; do not silently upload them.

## Execution ledger and dependencies

- Store assets under keys anchor:main, image:<id>, audio:<id>, clip:<id>.
- Each record contains a relative path, content digest, input fingerprint and creation time. Never treat existence alone as validity.
- Anchor depends on style, character bible, artwork ratio and image settings.
- Image depends on its scene prompt, style, artwork ratio, image settings and current anchor digest.
- Narration depends on its English line, speaker, cast voice and voice settings.
- Clip depends on its motion prompt, image digest, rounded requested duration and video settings, **not** on edit-only seam, speech placement or editorial pacing configuration. For v3 duration is at least the authored `durationSeconds` and may grow if measured narration plus speech offset and pause requires more time; v1/v2 keep their previous narration-timed behavior.
- Version-3 QC decisions depend on the exact current clip, image and narration digests. Any change to one of these invalidates approval; black/freeze detection is a warning, not an automatic semantic pass.
- Preview/final depend on story, preferences and current media; rendered output digests protect reuse of externally edited output files.
- Approval tokens identify exact reviewed content. Grants scope authorization to the story and provider settings, expire after 24 hours, and bound all attempts, task counts and video seconds.
- Journal a submission before POST. Keep unknown/submitting tasks blocked until reconciliation. Never automatically repeat an ambiguous POST.
- Download to a temporary file, probe it, then move into place and record it. A failed download keeps the existing provider job recoverable.

Version 1 stub workflow-state files are upgraded in memory. Existing assets remain on disk and must be registered once; old byteplus-ark-state.json is retained for manual task recovery, not silently converted into approvals or new generation requests.

## Delivery

`outputs/preview.mp4`, `final.mp4` or `motion-book.mp4` plus corresponding `.en.srt`, `.zh.srt`, `.bilingual.srt`, `.timeline.json`, and delivery-report.json. Version-3 video adds `outputs/qa-report.json` and `outputs/qc-thumbs/` (first/middle/last frames and before/middle/after seam thumbnails). Timeline JSON contains per-scene incoming/outgoing overlap and exact caption times, plus seam types/durations. It is an editable scene/media manifest, not a native editor project. Preserve project media for revisions.
