# Provider channels and adapters

The skill talks to one upper API. Model-specific HTTP lives behind adapters.

## Public commands

```bash
node scripts/workflow.mjs channels
node scripts/workflow.mjs channel <project> --set seedance
node scripts/workflow.mjs doctor <project>
node scripts/workflow.mjs plan <project>
node scripts/workflow.mjs authorize <project> --images 6 --videos 5 --seconds 25 --confirm
node scripts/workflow.mjs anchor <project>
node scripts/workflow.mjs videos <project> --scene 01
```

`workflow.mjs` loads local credentials, resolves the project channel, and calls `media-api.mjs`. The agent should not import adapter files or construct provider payloads.

## Channel contract

Each adapter in `scripts/providers/` exports:

- `id`, `label`, `aliases`
- `credentialNames`
- `credentialStatus()` returning booleans only
- `capabilities(model)` returning duration limits and packing support
- `createImage(...)`
- `createVideoTask(...)`
- `getVideoTask(taskId)`

Current channels:

- `manual` / `manual-seedance`: no paid calls; export prompts and `register` returned media
- `seedance` / `byteplus-ark`: Volcengine Ark Beijing Seedream images and Seedance 2.6 Flash video
- `local-motion-book`: illustrated local render, no generative video

To add a model later, implement the same contract, register it in `providers/registry.mjs`, and keep workflow commands unchanged.

## Secret handling

- Keys stay in `~/.picturebook-video.env`.
- Scripts call `loadEnv()` and read that fixed file themselves.
- Command output may say the file or a credential is present or missing. It must never include the secret value.
- The agent must not read `~/.picturebook-video.env`, `printenv`, or ask the user to paste a key into chat.
- Seedance call order is in `seedance-channel.md`.
