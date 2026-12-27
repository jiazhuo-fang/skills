import { httpsBase, requireSecret, secretPresent, redact } from '../secrets.mjs';
import { SEEDANCE_FLASH_MODEL, videoMaxSeconds } from '../project.mjs';

const ARK_BASE = 'https://ark.cn-beijing.volces.com/api/v3';
const FLASH_RESOLUTIONS = new Set(['480p', '720p', '1080p']);
const TASK_STATUSES = new Set(['queued', 'running', 'cancelled', 'succeeded', 'failed', 'expired']);
const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
const MAX_BODY_BYTES = 64 * 1024 * 1024;

function arkBase() {
  return httpsBase('ARK_BASE_URL', ARK_BASE);
}

function providerMessage(payload, status) {
  const detail = payload?.error?.message || payload?.message || payload?.error?.code || '';
  return redact(`Provider returned HTTP ${status}${detail ? `: ${detail}` : '. Check provider console for details.'}`);
}

async function request(url, body) {
  const key = requireSecret('ARK_API_KEY');
  const encoded = body ? JSON.stringify(body) : null;
  if (encoded && Buffer.byteLength(encoded) > MAX_BODY_BYTES) {
    throw new Error('Seedance request body exceeds the official 64 MB limit. Use a smaller first-frame image.');
  }
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(encoded ? { body: encoded } : {}),
    signal: AbortSignal.timeout(body ? 180000 : 30000),
  });
  const text = await response.text();
  let payload = {};
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = {}; }
  if (!response.ok) {
    const error = new Error(providerMessage(payload, response.status));
    error.definite = response.status >= 400 && response.status < 500;
    throw error;
  }
  return payload;
}

function assertFlashModel(model) {
  if (model !== SEEDANCE_FLASH_MODEL) {
    throw new Error(`Seedance video model must be ${SEEDANCE_FLASH_MODEL}.`);
  }
}

function assertFirstFrameDataUrl(url) {
  if (typeof url !== 'string' || !url) throw new Error('Seedance first-frame image is missing.');
  if (url.startsWith('https://') || url.startsWith('asset://')) return;
  const match = url.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error('Seedance first-frame image must be a public URL or a lowercase data:image/...;base64 payload.');
  const bytes = Buffer.byteLength(match[2], 'base64');
  if (bytes <= 0 || bytes >= MAX_IMAGE_BYTES) throw new Error('Seedance first-frame image must be smaller than 30 MB.');
}

export function assertSeedanceVideoRequest({ model, duration, resolution, firstFrameDataUrl }) {
  assertFlashModel(model);
  if (!Number.isInteger(duration) || duration < 4 || duration > 30) {
    throw new Error('Seedance 2.6 Flash duration must be an integer from 4 to 30 seconds.');
  }
  if (!FLASH_RESOLUTIONS.has(resolution)) {
    throw new Error('Seedance 2.6 Flash resolution must be 480p, 720p or 1080p.');
  }
  assertFirstFrameDataUrl(firstFrameDataUrl);
}

export const seedanceAdapter = {
  id: 'seedance',
  label: 'Volcengine Ark Seedance 2.6 Flash',
  aliases: ['seedance', 'byteplus-ark', 'ark'],
  credentialNames: ['ARK_API_KEY'],
  credentialStatus() {
    const ready = secretPresent('ARK_API_KEY');
    return { image: ready, video: ready, mode: 'paid' };
  },
  capabilities(model = SEEDANCE_FLASH_MODEL) {
    const flash = model === SEEDANCE_FLASH_MODEL;
    return {
      model,
      minDurationSeconds: 4,
      maxDurationSeconds: videoMaxSeconds(model),
      supportsFirstFrame: true,
      supportsLastFrameReturn: flash,
      supportsOmniReference: flash,
      supportsMultiShotPrompt: true,
      adapterPackingReady: true,
    };
  },
  async createImage({ prompt, referenceDataUrl, model, size }) {
    const body = { model, prompt, size, response_format: 'url', watermark: false, output_format: 'png' };
    if (referenceDataUrl) body.image = referenceDataUrl;
    const result = await request(`${arkBase()}/images/generations`, body);
    if (!result.data?.[0]?.url) {
      const error = new Error('Image response had no URL. Reconcile provider console before resubmitting.');
      error.unknown = true;
      throw error;
    }
    return { url: result.data[0].url, usage: result.usage || null };
  },
  async createVideoTask({ prompt, firstFrameDataUrl, model, duration, resolution, generateAudio, returnLastFrame = true }) {
    assertSeedanceVideoRequest({ model, duration, resolution, firstFrameDataUrl });
    if (!String(prompt || '').trim()) throw new Error('Seedance video prompt is required.');
    const body = {
      model,
      content: [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: firstFrameDataUrl }, role: 'first_frame' },
      ],
      resolution,
      ratio: 'adaptive',
      duration,
      generate_audio: Boolean(generateAudio),
      watermark: false,
      output_format: 'mp4',
      return_last_frame: Boolean(returnLastFrame),
    };
    const result = await request(`${arkBase()}/contents/generations/tasks`, body);
    if (!result.id) {
      const error = new Error('Video response had no task ID. Reconcile before resubmitting.');
      error.unknown = true;
      throw error;
    }
    return { taskId: result.id };
  },
  async getVideoTask(taskId) {
    if (!taskId) throw new Error('Seedance task ID is missing.');
    const result = await request(`${arkBase()}/contents/generations/tasks/${encodeURIComponent(taskId)}`);
    if (!TASK_STATUSES.has(result.status)) {
      throw new Error('Unrecognized provider status. No replacement task submitted.');
    }
    if (result.status === 'succeeded' && !result.content?.video_url) {
      throw new Error('Seedance task succeeded without a video URL. Query again before creating a replacement.');
    }
    return {
      status: result.status,
      videoUrl: result.content?.video_url || null,
      lastFrameUrl: result.content?.last_frame_url || null,
      error: result.error || null,
      usage: result.usage || null,
    };
  },
};
