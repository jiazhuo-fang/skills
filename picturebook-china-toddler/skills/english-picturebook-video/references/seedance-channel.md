# Seedance channel

Use this after the story has been reviewed and approved. The agent calls `workflow.mjs` only. Scripts load `~/.picturebook-video.env` and talk to Volcengine Ark Beijing.

## Default model

The main video model is **Seedance 2.6 Flash**:

- Model ID: `doubao-seedance-2-6-flash-261215`
- Create: `POST https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks`
- Query: `GET https://ark.cn-beijing.volces.com/api/v3/contents/generations/tasks/{id}`
- Duration: 4–30 seconds
- Default resolution: 720p

Picturebook shots use **first-frame image-to-video**, matching the official create-task rules for Seedance 2.6 Flash. Before the call, the skill decides which consecutive shots fit in one request, writes one multi-shot text prompt with explicit order, cut points and durations, and submits that packed prompt from the first shot's approved first frame. Seedance generates the shots already written by the skill. The adapter requests `return_last_frame`. After download, a packed video is split back into per-shot clips for QC. A later unit may start from the previous last frame when `shot.chainPreviousLastFrame` is true, or when a classical-poem unit continues in the same space. QC then compares that chained frame with the approved still.

- `POST /contents/generations/tasks` with `role: first_frame`
- `ratio` must be `adaptive`; the output keeps the first-frame aspect ratio
- `duration` is an integer from 4 to 30
- `resolution` is `480p`, `720p` or `1080p`
- first-frame images must be 300–6000 px, aspect ratio 0.4–2.5, and under 30 MB
- request body must stay under 64 MB
- `generate_audio` stays `false` unless clip audio was explicitly selected
- query with `GET /contents/generations/tasks/{id}` and download `content.video_url` immediately; the URL lasts 24 hours and 2.6-series downloads are capped at 100

Seedance 2.6 Flash also supports omni-reference (`reference_image` / `reference_video` / `reference_audio`). That mode is mutually exclusive with first-frame generation and is not the default per-scene picturebook path.

Images use the same Ark key and host:

- `POST https://ark.cn-beijing.volces.com/api/v3/images/generations`

## Call sequence

```bash
node scripts/workflow.mjs channel <project> --set seedance
node scripts/workflow.mjs doctor <project>
node scripts/workflow.mjs plan <project>
node scripts/workflow.mjs authorize <project> --images <n> --videos <n> --seconds <n> --confirm
node scripts/workflow.mjs anchor <project>
node scripts/workflow.mjs approve <project> --stage anchor --confirm
node scripts/workflow.mjs images <project>
node scripts/workflow.mjs preview <project>
node scripts/workflow.mjs approve <project> --stage preview --confirm
node scripts/workflow.mjs videos <project> --scene <pilot-id>
node scripts/workflow.mjs poll <project>
```

## Internal path

1. `workflow.mjs` loads `~/.picturebook-video.env`.
2. The project channel resolves to `seedance`.
3. `media-api.mjs` checks story approval, grants, fingerprints and current assets.
4. `providers/seedance.mjs` sends Ark Beijing image and video requests with `ARK_API_KEY`.
5. Successful downloads are probed and registered as local PNG/MP4 files.

## Readiness

`doctor` reports whether the home credentials file exists and whether the Ark credential is present. An empty `ARK_API_KEY` means Seedance is not ready yet. Ask the user to fill `~/.picturebook-video.env` locally. Do not open that file and do not request the key in chat.
