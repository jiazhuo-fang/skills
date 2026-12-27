export const CHANNEL_IDS = ['manual', 'seedance', 'local-motion-book'];

export function assertAdapter(adapter) {
  for (const key of ['id', 'label', 'aliases', 'credentialNames', 'credentialStatus']) {
    if (adapter?.[key] == null) throw new Error(`Provider adapter is missing ${key}`);
  }
  return adapter;
}

export function unsupported(channel, action) {
  throw new Error(`Channel ${channel} does not submit ${action} requests. Export prompts or register local media instead.`);
}

export function defaultCapabilities(model = '') {
  const id = String(model || '');
  const maxDurationSeconds = id.includes('2-6') || id.includes('2-5') ? 30 : 15;
  return {
    model: id || null,
    minDurationSeconds: 4,
    maxDurationSeconds,
    supportsFirstFrame: true,
    supportsLastFrameReturn: false,
    supportsOmniReference: false,
    supportsMultiShotPrompt: false,
    adapterPackingReady: false,
  };
}
