# BytePlus Ark/LAS production route

Use the user's Volcengine Ark Beijing credential. The default video model is Seedance 2.6 Flash `doubao-seedance-2-6-flash-261215`. Obsolete Dreamina Seedance 2.0 IDs are rejected locally before submission. Availability and account access must still be verified in the provider console.

## Prerequisites

- Node.js 22+, FFmpeg/FFprobe with ASS subtitles.
- Put image and video credentials in `~/.picturebook-video.env`. Scripts load that file. Do not assume the two keys are interchangeable.
- Approved original storyboard, narration source and explicit authorization for paid submissions.

Fill `~/.picturebook-video.env` locally, set the channel to `seedance`, then run:

```bash
node scripts/workflow.mjs doctor /path/to/story
node scripts/workflow.mjs plan /path/to/story
```

Doctor makes no provider requests or remote key checks. Plan spends no credits. Before narration exists, video durations are estimates.

For v3, first run `workflow.mjs validate`, read-only `story-plan` **and** read-only `prompt-audit`; resolve prompt/rate/shot contradictions, then approve the story. Run `workflow.mjs run <project> --until audio` or import **all** narration files. Rerun `story-plan`, `prompt-audit` and `plan` with measured voice lengths before authorizing image or video requests; after first-frame images exist, audit once more for real dimensions and aspect ratio. The subsequent general-route command sequence below starts with the anchor only **after** this v3 narration-first gate. Do not copy the numeric grant example without using your measured scene count and rounded request seconds.

## Batch authorization

Only after the user approves the displayed scope, record a bounded grant. Example for seven image requests, six video requests and 36 requested video seconds:

```bash
node scripts/workflow.mjs authorize /path/to/story --images 7 --videos 6 --seconds 36 --attempts 2 --confirm
```

Use limits matching the actual plan and authorization, not this example blindly. Grants expire in 24 hours; they include retries and do not reset on resume. Per-input attempts are also capped. These are task/second limits, not a currency ceiling. Enforcing a currency ceiling requires a separately verified price model; never invent a price.

## Production

```bash
node scripts/workflow.mjs approve /path/to/story --stage story --confirm
node scripts/workflow.mjs anchor /path/to/story
# Review the actual anchor:
node scripts/workflow.mjs approve /path/to/story --stage anchor --confirm
node scripts/workflow.mjs run /path/to/story --until preview
# Import or generate any missing narration, then run again.
# Review and listen to preview.mp4:
node scripts/workflow.mjs approve /path/to/story --stage preview --confirm
node scripts/workflow.mjs run /path/to/story --until final --watch --max-wait 50
# Review the actual selected pilot (01 for this general example; v3 may choose another ID):
node scripts/workflow.mjs qc /path/to/story --scene 01
node scripts/workflow.mjs qc /path/to/story --scene 01 --decision pass --note "The intended action, reveal and role voice are clear."
node scripts/workflow.mjs approve /path/to/story --stage pilot --confirm
node scripts/workflow.mjs run /path/to/story --until final --watch --max-wait 50
# For v3, collect and review EVERY remaining current clip before the final render:
node scripts/workflow.mjs qc /path/to/story --all
node scripts/workflow.mjs qc /path/to/story --scene 01 --decision pass --note "Visible action and role audio checked." 
# After reviewing and signing off every other shot, run final and inspect seams:
node scripts/workflow.mjs run /path/to/story --until final
node scripts/workflow.mjs qc /path/to/story --final
node scripts/workflow.mjs qc /path/to/story --final --decision pass --note "Viewed the assembled clip and checked seams, captions and voices."
```

The IDs above are examples: get the actual `pilotSceneId` from `status`/`plan` and record a reasoned judgment for every scene in the v3 storyboard. Continue run calls while known tasks remain. Images use a bounded queue. Videos use at most video.maxConcurrent outstanding tasks (default two); the selected pilot's QC review precedes the remaining scenes in strict v3. One current user-authorized grant covers multiple submissions without repeated per-scene spending questions.

## API behavior

- Ark: POST /images/generations, configured model and size preset, artwork ratio in the prompt, style prefix in anchor and scene prompts. Attach approved local PNG bytes as a data URL for consistency.
- Ark: POST /contents/generations/tasks with a first_frame image, ratio adaptive, explicit rounded duration and resolution, generate_audio=false by default, and return_last_frame=true. The skill packs consecutive shots into one text prompt before the call. Seedance receives that already written shot list. A later shot may start from the previous last frame only when that seam explicitly requests chaining. Use the separate approved narration in the final video. See `video-production.md`.
- Local reference bytes avoid dependence on expiring provider URLs. They are transferred only to the configured provider, without publishing them to an unrelated host.
- Journal before POST; save task IDs before polling and output URLs before downloading. Probe downloads before registration. A failed download is recoverable without a new generation request.
- Adapter duration bounds: 4–30 seconds for Seedance 2.6 Flash. Each shot uses its authored duration; 30 seconds is the single-generation ceiling, not a target. Other families need deliberate adapter support.
- POST timeout/ambiguous failure becomes unknown and blocks replacement until reconciliation. Explicit 4xx rejection becomes failed. Resume safe queries/downloads separately.

Official references checked for this update:

- https://docs.byteplus.com/en/docs/modelark/image-generation-api
- https://docs.byteplus.com/en/docs/Byteplus_LAS/video_gen_enhanced

Local and simulated-provider tests do not certify a user's real model access, quota or billing.

## Compatibility

byteplus-ark.mjs forwards to workflow.mjs: video becomes videos and status becomes poll. Old per-command --confirm does not replace the new persistent grant. Approve/authorize explicitly through workflow.mjs. See production-workflow.md for old asset registration and uncertain-task reconciliation.
