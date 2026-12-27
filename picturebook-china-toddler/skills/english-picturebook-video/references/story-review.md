# Story review canvas

Use this after `workflow.mjs review <project>` and before any image or video generation.

## What to present

1. User direction, must-fill requirements and model proposals: language, captions, audience, named work, original text, background facts, delivery mode, and any missing requirements. Character look and plot are proposals for confirmation, not a pre-draft questionnaire.
2. The content-creation package: audience analysis, director statement, floor plan, named characters, story spine and beat board.
3. A playable scene sequence: title, spoken line, shot size, blocking, what happens, why the beat exists.
4. The real generation plan: which shots the skill packed into each Seedance request, with authored durations and split reasons.
5. A short explanation of the whole plot in the user's language.
6. An invitation to confirm or request a local edit. Ask whether the child could still point to what happened without captions.

`workflow.mjs review` writes `outputs/story-review.canvas.tsx`. Present that canvas:

- import only from `cursor/canvas`
- embed the review JSON data inline
- play, pause and step through scenes
- show audience analysis, director statement, floor plan, named characters and beat board
- show preference reasons next to the animated scene card
- show the packed generation plan
- do not fetch files or network resources

If Canvas cannot be opened, open or share `outputs/story-review.html` by absolute path. Writing review files without presenting them is not delivery.

## Confirmation gate

Do not run `confirm-review` or `approve --stage story-review --confirm` until the user confirms the current review in their own words. Record those words with `workflow.mjs confirm-review <project> --user-note "..."`. `--confirm` alone is not a user attestation. A request to start formal production, run a regression, or review after the film exists is not story confirmation. If the user edits the brief or storyboard, regenerate the review and present it again. Image, narration and video commands stay blocked until delivery, user confirmation, `story-review` and `story` all match the current story key.
