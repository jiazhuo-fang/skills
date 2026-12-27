# Provider selection

- Manual Seedance: export prompts; generate media in the user's chosen service; register approved images, clips and narration. Local preview and composition need no video API.
- BytePlus Ark/LAS: set the channel to `seedance`, read byteplus-ark.md and provider-adapters.md; configure separate image/video credentials locally; run doctor and plan; record the authorized batch. Use workflow.mjs for execution/recovery.
- Future models: add an adapter that implements the shared provider contract. Keep calling workflow.mjs; do not teach the agent a new HTTP surface.
- Connected tools: use only available configured connectors and their actual generation/voice rules, then register local outputs. A scene manifest is not a native ChatCut or other editor project.
- Narration: import per-line audio from a configured voice connector/recording, or explicitly select macOS say. No cloud TTS endpoint is assumed. A voice connector may charge separately from the Ark/LAS grant.
- Illustrated output: explicitly select local-motion-book or render --motion-book. It adds slow image motion, voice and captions; it is not generative character animation.

Keep secrets in `~/.picturebook-video.env`, never prompts/storyboard/preferences/command arguments/Git. Scripts load that file; the agent only calls workflow commands.
