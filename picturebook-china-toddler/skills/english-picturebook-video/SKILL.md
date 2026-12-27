---
name: english-picturebook-video
description: "Create, review and revise original illustrated story videos from a theme or source text: infer language and character preferences, write a reviewable script, present a canvas story animation for human confirmation, then generate images and animation through a channel adapter. Use for picturebooks, bilingual children's videos, classical-poem adaptations, continuation and single-scene edits."
---

# Illustrated Story Video (v3.3)

Turn a request into a confirmed script, then into images and animation. Keep the structured story editable. Never claim a prompt package, static preview or untested API configuration is a finished animation. Never start AI video creation until the user has confirmed the story.

## First-run onboarding

- If `ffmpeg` / `ffprobe` is missing, offer `node scripts/workflow.mjs setup-ffmpeg`, or continue with story, review and exported media for an external editor.
- Starter prompts:
  - `帮我做一条「小兔子找妈妈」的英文绘本视频，先出创作偏好和剧本给我确认。`
  - `帮我做《静夜思》的古诗动画，先确认语言、画面和分镜，再考虑视频。`

## 1. Master the request before writing

Do not draft scenes from the title alone. First collect or infer a creative brief:

- user direction: theme or named work, language, audience, delivery, tone and hard constraints
- must-fill requirements: concrete theme or work identity, audience age, and for a named poem the original text and author
- model proposals: character look, plot, lines, shots and packaging, confirmed later on the story review

Run `workflow.mjs init <project> --title "..." --request "<user request>"` or `workflow.mjs brief <project> --request "..."`. Split the brief into three layers: user direction, must-fill requirements, and model proposals. The user supplements high-level direction only. The model creates plot, character look, lines and shots, then asks for confirmation. Must-fill requirements are a concrete theme or named work, a confirmed audience age, and for a named poem the original text and author. A poem request that does not name the age stays blocked; do not default 《静夜思》 to family co-reading. Record those with `brief --source-work`, `--source-author`, `--source-text`, `--source-imagery` or `--audience-age` when the request does not already contain them. `brief --confirm` fails while must-fill requirements are missing, and it also requires `--user-note` with the user's own confirmation words. Do not ask the user for character appearance before drafting.

Read `references/content-creation.md`, `references/story-rules.md` and `references/visual-continuity.md` before drafting. For Chinese toddlers, also follow the profile section below. Show inferred preferences, open questions, the opening hook, the ending beat, the cover title and the growth takeaway on the story review. Platform shorts and caregiver-reference videos are different deliveries: keep the first seconds visually readable, end on the story result, and do not default to a word-card ending.

## 2. Create the story in director order, then stop for human review

Do not draft scenes from the title. Follow `references/content-creation.md` and write `storyboard.contentCreation` before the shot list:

1. Audience analysis for the child and the caregiver: sensory, attention, cognition, emotion, language and life transfer. This analysis is the source of the idea, not a later checklist.
2. Director statement: theme, core emotion, what the child can grasp, and why this look serves that theme.
3. World bible and floor plan: era, window, ground, light, camera side, and the few objects a child can point to.
4. Named character bible: silhouette, clothes, want, obstacle and arc. A label such as 旅人 is not a character.
5. Story spine and beat board: want, obstacle, turn, and the one thing the child can point to.
6. Director shot list: shot size, angle, screen direction, floor marks, start, one large action, end, sound, AI risk and fallback.
7. Only then translate each shot into `imagePrompt` and `motionPrompt`.

Write `storyboard.json` from that package. Validate it. Run `workflow.mjs story-plan <project>`, `workflow.mjs generation-plan <project>` and `workflow.mjs prompt-audit <project>`. Then run `workflow.mjs review <project>`. This writes `outputs/story-review.json`, `outputs/story-review.html`, `outputs/story-review.canvas.tsx` and `outputs/story-review-delivery.json`.

Present a canvas animation plus the content-creation package:

1. Read `outputs/story-review.json`.
2. Present the generated canvas: audience analysis, director statement, floor plan, named characters, beat board, playable shots and the packed generation plan. Follow `references/story-review.md`.
3. If Canvas cannot be opened, open or share `outputs/story-review.html` by absolute path. Writing files is not delivery.
4. Ask the user to confirm or edit language, characters, plot and any single scene. Also ask whether the child could still point to what happened without captions.
5. Stop. Do not continue in the same turn.

Support fine-tuning at any time: change only the requested brief fields or scenes, rerun `validate` and `review`, and present the updated canvas. Do not generate anchors, scene images, narration or videos in this stage. After the user confirms in their own words, run `confirm-review --user-note "<user words>"`, then `approve --stage story-review --confirm` and `approve --stage story --confirm`. A request to start production, run a regression, or review after the result is not story confirmation. Do not approve on the user's behalf.

## 3. Only then create images and AI video

Read `references/prompt-audit.md`, `references/video-production.md`, `references/seams-and-render.md` and `references/production-workflow.md` before media work.

- General 4–8 English picturebooks may use 5 short scenes, wax-crayon style, 9:16 fullscreen and Edge TTS, but still need story confirmation first. Default review is `strict`. Use `--fast` only when the user explicitly asks for a draft path.
- `china-toddler-2-3` stays strict: narration before paid images, selected expressive pilot, per-clip QC. `--fast` and `--clip-audio` are rejected at init.
- Set the generation channel with `workflow.mjs channel <project> --set seedance|manual|local-motion-book`. List channels with `workflow.mjs channels`.
- For Seedance, follow `references/seedance-channel.md`. The default video model is Seedance 2.6 Flash (`doubao-seedance-2-6-flash-261215`) on Volcengine Ark Beijing. `doctor` → `plan` → `generation-plan` → authorized `anchor` / `images` → preview → pilot `videos` → `poll`. Ark creates stills. Before each Seedance call, the skill decides which consecutive shots can share one request, writes one multi-shot text prompt, and submits that packed prompt with the first shot's approved first frame. Seedance generates the already specified shots; it does not decide the packing. Last-frame chaining is allowed only when a seam explicitly sets `chainPreviousLastFrame` and QC compares the chained frame with the approved still.
- Call only the upper workflow commands: `doctor`, `plan`, `authorize`, `anchor`, `images`, `videos`, `poll`, `run`. Those commands load the selected adapter. Do not call provider HTTP yourself and do not switch models silently.
- Obtain user authorization before any paid request. Keep request/second caps; they are not a currency budget.

## Chinese toddler + caregiver profile

When the user targets Chinese children aged 24–36 months, `init --request` applies `china-toddler-2-3` even without `--audience`. You can also pass `--audience china-toddler-2-3`. This is caregiver-reference material. China's health guidance advises no screen exposure below three. Prefer parent-led talk, printed pictures, audio and real-object play. Do not promise fluency from brief viewing.

Fill `creativeIntent`, cast, one speaker per scene, shot start/action/end, pacing and `acceptance.mustSee` / `rejectIf`. Read `references/data-contract.md` and the sock/tadpole examples. Run `validate`, `story-plan` and `prompt-audit` before story approval. After confirmation, record narration and re-audit before images. After the pilot, run `qc`, watch and listen, then record a reasoned pass/fail. Version 3 delivery stays pending until every clip and the assembled film have current human QC.

## Channels, scripts and API keys

- The model only needs to know which script to call. `workflow.mjs` is the public entry. `media-api.mjs` is the unified generation API. `scripts/providers/*.mjs` adapt Seedance and future models to the same `createImage` / `createVideoTask` / `getVideoTask` contract.
- Credentials live in `~/.picturebook-video.env`. Scripts load that fixed file themselves. The model does not need the key names or values.
- Never read, print, paste, log or summarize `~/.picturebook-video.env` or any key value. Never open that file to “check” a key. `doctor` and `channels` report only whether the file and credentials are present.
- If a command fails, report the redacted error and ask the user to update `~/.picturebook-video.env` locally. Do not ask the user to paste a key into chat.

## Changes and honesty

Translate edits into scoped storyboard or brief changes. English or Chinese line edits invalidate narration; image-prompt edits invalidate that image and clip. Never delete the project to start over. Use original, licensed or public-domain material. Inspect frames and listen when media exists. Structural checks cannot certify story fitness, character continuity or pronunciation.

After each incremental problem is fixed, append the problem, cause, solution, verification and remaining gaps to `REVIEW-LOG.md`. Keep that log current so later review can see what changed and what is still open.
