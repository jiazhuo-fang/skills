import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { hash, current, approved, fingerprint, recordAsset, sceneDuration, requireValid, probe, videoModelForScene, pilotSceneId, storyPlan, videoMaxSeconds, run, resolveBin } from './project.mjs';
import { auditPrompts, buildImagePrompt, buildPackedVideoPrompt, buildVideoPrompt } from './prompt-contract.mjs';
import { getAdapter, resolveChannelId, channelIsAutomatic, listChannels } from './providers/registry.mjs';
import { generationPlan, unitForScene } from './generation-plan.mjs';
import { loadEnv } from './secrets.mjs';

export { loadEnv, listChannels, resolveChannelId, channelIsAutomatic };

export function scope(project) {
  return hash([project.story.title, (project.story.scenes || []).length, project.config.image, project.config.video, project.config.artRatio, resolveChannelId(project),
    ...(project.story.schemaVersion === 3 ? [pilotSceneId(project)] : [])]);
}

export function authorize(project, limits) {
  requireValid(project);
  if (project.story.schemaVersion === 3) {
    const report = storyPlan(project);
    if (report.blockers.length) throw new Error(`Fix story-plan blockers before authorizing media: ${report.blockers.join('; ')}`);
  }
  const prompts = auditPrompts(project);
  if (prompts.blockers.length) throw new Error(`Fix prompt-audit blockers before authorizing media: ${prompts.blockers.join('; ')}`);
  if (!approved(project, 'story')) throw new Error('Approve the reviewed story before authorizing paid media.');
  const imageRequests = Number(limits.images || 0); const videoRequests = Number(limits.videos || 0); const videoSeconds = Number(limits.seconds || 0); const maxAttempts = Number(limits.attempts || 2);
  if (![imageRequests, videoRequests, videoSeconds, maxAttempts].every(Number.isInteger) || imageRequests < 0 || videoRequests < 0 || videoSeconds < 0 || maxAttempts < 1 || maxAttempts > 5 || (videoRequests > 0 && videoSeconds < 4)) throw new Error('Use nonnegative integer image/video/second limits and 1–5 attempts. Video authorization needs seconds too.');
  if (project.story.schemaVersion === 3 && (imageRequests || videoRequests) && !storyPlan(project).allNarrationMeasured)
    throw new Error('Measure and review all v3 narration before authorizing paid image or video requests.');
  const grant = { id: crypto.randomUUID(), scope: scope(project), imageRequests, videoRequests, videoSeconds, maxAttempts, expiresAt: Date.now() + 24 * 3600 * 1000 };
  project.state.grants.push(grant); project.save(); return { ...grant, channel: resolveChannelId(project), note: 'Request/second cap, not a currency cost cap. Includes retries. Only record this after user authorization.' };
}

function reserve(project, kind, scene, fp, duration) {
  const related = project.state.requests.filter(r => r.kind === kind && r.scene === scene && r.fingerprint === fp);
  const unresolved = related.find(r => ['submitting', 'unknown', 'queued', 'running', 'succeeded'].includes(r.status));
  if (unresolved) throw new Error(`${kind} ${scene} has a known or uncertain request. Resume/download or reconcile it before another submission.`);
  const grant = [...project.state.grants].reverse().find(g => {
    if (g.scope !== scope(project) || g.expiresAt < Date.now() || related.length >= g.maxAttempts) return false;
    const used = project.state.requests.filter(r => r.grant === g.id);
    return kind === 'video' ? used.filter(r => r.kind === 'video').length < g.videoRequests && used.filter(r => r.kind === 'video').reduce((n, r) => n + (r.duration || 0), 0) + duration <= g.videoSeconds : used.filter(r => r.kind !== 'video').length < g.imageRequests;
  });
  if (!grant) throw new Error('No current authorization covers this request, retry count or video duration. Review the plan and authorize a bounded batch.');
  const record = { id: crypto.randomUUID(), grant: grant.id, kind, scene, fingerprint: fp, duration, status: 'submitting', createdAt: new Date().toISOString(), channel: resolveChannelId(project) };
  project.state.requests.push(record); project.save(); return record;
}

function imageData(project, record) {
  const buffer = fs.readFileSync(path.join(project.root, record.path));
  if (buffer.length >= 30 * 1024 * 1024) throw new Error('Reference image exceeds the official 30 MB Seedance limit. Resize before submitting.');
  return `data:image/png;base64,${buffer.toString('base64')}`;
}

export function assertDownloadUrl(url) {
  const parsed = new URL(url);
  if (parsed.username || parsed.password) throw new Error('Download URL must not contain credentials.');
  if (parsed.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
    throw new Error('Download URL must use HTTPS.');
  }
}

async function fetchMedia(url) {
  assertDownloadUrl(url);
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error(`Download returned HTTP ${response.status}. Resume download without submitting again.`);
  return Buffer.from(await response.arrayBuffer());
}

function writeNormalizedImage(temp, file) {
  run(resolveBin('ffmpeg', 'FFMPEG'), ['-hide_banner', '-loglevel', 'error', '-y', '-i', temp, '-frames:v', '1', file]);
}

async function download(project, record, kind, id, url) {
  const folder = kind === 'anchor' ? 'anchors' : kind === 'image' ? 'images' : 'clips'; const ext = kind === 'clip' ? 'mp4' : 'png';
  const file = path.join(project.root, 'assets', folder, `${kind === 'anchor' ? 'character-anchor' : id}.${ext}`);
  const temp = path.join(path.dirname(file), `.${path.basename(file, `.${ext}`)}.part.${ext}`); fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temp, await fetchMedia(url));
  try {
    if (kind !== 'clip') writeNormalizedImage(temp, file);
    const info = probe(kind === 'clip' ? temp : file);
    if (!info.streams.some(s => s.codec_type === 'video') || (kind === 'clip' && info.duration <= 0)) throw new Error('Downloaded file is not valid media');
    const expected = kind === 'clip' && record.unitId
      ? hash((record.sceneIds || [id]).map(sceneId => fingerprint(project, 'clip', sceneId)))
      : fingerprint(project, kind, id);
    if (expected !== record.fingerprint) { record.status = 'stale'; project.save(); throw new Error('Inputs changed while this request was running. Output cannot be registered as current.'); }
    if (kind === 'clip') fs.renameSync(temp, file);
    record.status = 'downloaded'; recordAsset(project, kind, id, file, { source: resolveChannelId(project), requestId: record.id });
  } finally { fs.rmSync(temp, { force: true }); }
}

async function downloadLastFrame(project, sceneId, url) {
  if (!url) return null;
  const folder = path.join(project.root, 'assets/last-frames');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `${sceneId}.png`);
  const temp = path.join(folder, `.${sceneId}.part.png`);
  fs.writeFileSync(temp, await fetchMedia(url));
  try { writeNormalizedImage(temp, file); }
  finally { fs.rmSync(temp, { force: true }); }
  return file;
}

function splitPackedClip(project, packedFile, unit) {
  const total = probe(packedFile).duration;
  if (!(total > 0)) throw new Error('Packed clip duration is missing.');
  let cursor = 0;
  for (const shot of unit.shots) {
    const share = shot.requestedSeconds / unit.requestedSeconds;
    const duration = Math.max(0.2, total * share);
    const start = Math.min(cursor, Math.max(0, total - 0.2));
    const file = path.join(project.root, 'assets/clips', `${shot.id}.mp4`);
    const temp = path.join(project.root, 'assets/clips', `.${shot.id}.part.mp4`);
    run(resolveBin('ffmpeg', 'FFMPEG'), ['-hide_banner', '-loglevel', 'error', '-y', '-ss', start.toFixed(3), '-t', duration.toFixed(3), '-i', packedFile, '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', temp]);
    fs.renameSync(temp, file);
    recordAsset(project, 'clip', shot.id, file, { source: resolveChannelId(project), packedUnit: unit.id });
    cursor += duration;
  }
}

function estimateCredits() {
  return null;
}

export function plan(project) {
  requireValid(project);
  const adapter = getAdapter(project);
  const videos = project.story.scenes.map(s => {
    const model = videoModelForScene(project, s.id);
    const requestedSeconds = Math.max(4, Math.ceil(sceneDuration(project, s)));
    const needed = !current(project, 'clip', s.id);
    return {
      scene: s.id,
      needed,
      model,
      tier: String(model).toLowerCase().includes('flash') ? 'flash' : String(model).toLowerCase().includes('mini') ? 'mini' : 'standard',
      requestedSeconds,
      estimatedCredits: null,
    };
  });
  return {
    channel: adapter.id,
    credentials: adapter.credentialStatus(),
    modelStrategy: project.config.video?.modelStrategy || 'uniform',
    pilotSceneId: pilotSceneId(project),
    ...(project.story.schemaVersion === 3 ? { storyTiming: storyPlan(project) } : {}),
    images: [{ kind: 'anchor', scene: 'main', needed: !current(project, 'anchor') }, ...project.story.scenes.map(s => ({ kind: 'image', scene: s.id, needed: !current(project, 'image', s.id) }))],
    videos,
    generationPlan: generationPlan(project),
    neededVideoRequests: generationPlan(project).units.filter(unit => unit.sceneIds.some(sceneId => !current(project, 'clip', sceneId))).length,
    neededVideoSeconds: generationPlan(project).units.filter(unit => unit.sceneIds.some(sceneId => !current(project, 'clip', sceneId))).reduce((sum, unit) => sum + unit.requestedSeconds, 0),
    totalEstimatedVideoCredits: null,
    gates: { story: approved(project, 'story'), anchor: approved(project, 'anchor'), preview: approved(project, 'preview'), pilot: approved(project, 'pilot') },
    note: 'No requests made. Monetary cost is unknown until the current provider price is verified. Video request counts follow generation units, not stretched shot lengths.',
  };
}

export async function generateImage(project, kind, id = 'main') {
  requireValid(project);
  if (!approved(project, 'story')) throw new Error('Approve the reviewed story before generating images.');
  if (current(project, kind, id)) return { reused: true };
  if (project.story.schemaVersion === 3) {
    const timing = storyPlan(project);
    if (!timing.allNarrationMeasured || timing.blockers.length)
      throw new Error('Review the v3 story and register/measure every narration before paid anchor or scene image generation.');
  }
  const imagePrompts = auditPrompts(project);
  if (imagePrompts.blockers.length) throw new Error(`Fix prompt-audit blockers before paid image generation: ${imagePrompts.blockers.join('; ')}`);
  if (kind === 'image' && !approved(project, 'anchor')) throw new Error('Approve the current story and character anchor first.');
  const adapter = getAdapter(project);
  const credentials = adapter.credentialStatus();
  if (!credentials.image) throw new Error('Image credentials for the selected channel are missing.');
  const recovering = project.state.requests.find(r => r.kind === kind && r.scene === id && r.fingerprint === fingerprint(project, kind, id) && r.status === 'succeeded' && r.url);
  if (recovering) { await download(project, recovering, kind, id, recovering.url); return { recovered: `${kind}:${id}` }; }
  const record = reserve(project, kind, id, fingerprint(project, kind, id), null);
  let result;
  try {
    result = await adapter.createImage({
      prompt: buildImagePrompt(project, kind, id),
      referenceDataUrl: kind === 'image' ? imageData(project, current(project, 'anchor')) : null,
      model: project.config.image.model,
      size: project.config.image.size,
    });
  } catch (error) {
    record.status = error.definite ? 'failed' : 'unknown'; project.save(); throw error;
  }
  record.url = result.url; record.usage = result.usage || null;
  if (!record.url) { record.status = 'unknown'; project.save(); throw new Error('Image response had no URL. Reconcile provider console before resubmitting.'); }
  record.status = 'succeeded'; project.save();
  await download(project, record, kind, id, record.url);
  return { generated: `${kind}:${id}`, channel: adapter.id };
}

export async function generateImagesBatch(project, scenes = project.story.scenes) {
  requireValid(project);
  const limit = Math.max(1, Math.min(4, Number(project.config.image?.maxConcurrent || 2)));
  const pending = scenes.filter(s => !current(project, 'image', s.id));
  const results = [];
  const batchLimit = project.story.profile === 'classical-poem' ? 1 : limit;
  for (let i = 0; i < pending.length; i += batchLimit) {
    const chunk = pending.slice(i, i + batchLimit);
    results.push(...await Promise.all(chunk.map(s => generateImage(project, 'image', s.id))));
  }
  return results;
}

function previousUnit(project, unit) {
  const units = generationPlan(project).units;
  const index = units.findIndex(item => item.id === unit.id);
  return index > 0 ? units[index - 1] : null;
}

function firstFrameForUnit(project, unit) {
  const previous = previousUnit(project, unit);
  const firstScene = project.story.scenes.find(scene => scene.id === unit.sceneIds[0]);
  const continuity = firstScene?.shot?.continuityFromPrevious;
  const poemChain = project.story.profile === 'classical-poem' && ['same_space', 'match_action'].includes(continuity);
  if (previous && (firstScene?.shot?.chainPreviousLastFrame === true || poemChain)) {
    const chained = path.join(project.root, 'assets/last-frames', `${previous.sceneIds.at(-1)}.png`);
    if (fs.existsSync(chained)) return { path: chained, chained: true };
  }
  const image = current(project, 'image', unit.sceneIds[0]);
  if (!image) throw new Error(`Current scene image is missing for ${unit.sceneIds[0]}.`);
  return { path: path.join(project.root, image.path), chained: false, record: image };
}

export async function submitVideo(project, id) {
  requireValid(project);
  const unit = unitForScene(project, id);
  if (unit.sceneIds.every(sceneId => current(project, 'clip', sceneId))) return { reused: true, unit: unit.id };
  if (!approved(project, 'story') || !approved(project, 'anchor') || !approved(project, 'preview')) throw new Error('Approve current story, anchor and preview before animation.');
  const pilotUnit = unitForScene(project, pilotSceneId(project));
  if (unit.id !== pilotUnit.id && !approved(project, 'pilot')) throw new Error(project.story.schemaVersion === 3
    ? `Review and approve pilot scene ${pilotSceneId(project)} before batching the rest.`
    : 'Review and approve the first animation before batching the rest.');
  const adapter = getAdapter(project);
  if (!adapter.credentialStatus().video) throw new Error('Video credentials for the selected channel are missing.');
  for (const sceneId of unit.sceneIds) {
    if (!current(project, 'image', sceneId)) throw new Error(`Current scene image is missing for ${sceneId}.`);
    const prompts = auditPrompts(project, sceneId);
    if (prompts.blockers.length) throw new Error(`Fix prompt-audit blockers before paid video generation: ${prompts.blockers.join('; ')}`);
  }
  const frameSource = firstFrameForUnit(project, unit);
  const frame = probe(frameSource.path).streams.find(stream => stream.codec_type === 'video');
  if (!frame?.width || !frame?.height || Math.min(frame.width, frame.height) < 300 || Math.max(frame.width, frame.height) > 6000) {
    throw new Error(`${unit.sceneIds[0]}: first-frame image must be 300–6000 px on each side for Seedance.`);
  }
  const aspect = frame.width / frame.height;
  if (aspect < 0.4 || aspect > 2.5) throw new Error(`${unit.sceneIds[0]}: first-frame aspect ratio must be between 0.4 and 2.5 for Seedance.`);
  const duration = unit.requestedSeconds;
  const model = unit.model;
  const maxDuration = videoMaxSeconds(model);
  if (duration > maxDuration) throw new Error(`Generation unit ${unit.id} requires ${duration}s; split its shots or choose a model that supports it.`);
  const withAudio = Boolean(project.config.video?.generateAudio || project.config.voice?.engine === 'clip-audio');
  const record = reserve(project, 'video', unit.id, hash(unit.sceneIds.map(sceneId => fingerprint(project, 'clip', sceneId))), duration);
  record.sceneIds = unit.sceneIds;
  record.unitId = unit.id;
  project.save();
  let result;
  try {
    result = await adapter.createVideoTask({
      prompt: buildPackedVideoPrompt(project, unit.sceneIds),
      firstFrameDataUrl: `data:image/png;base64,${fs.readFileSync(frameSource.path).toString('base64')}`,
      model,
      duration,
      resolution: project.config.video.resolution,
      generateAudio: withAudio,
      returnLastFrame: true,
    });
  } catch (error) { record.status = error.definite ? 'failed' : 'unknown'; project.save(); throw error; }
  record.taskId = result.taskId;
  if (!record.taskId) { record.status = 'unknown'; project.save(); throw new Error('Video response had no task ID. Reconcile before resubmitting.'); }
  record.status = 'queued'; project.save(); return { submitted: unit.sceneIds, unit: unit.id, taskId: result.taskId, channel: adapter.id };
}

export async function poll(project) {
  const adapter = getAdapter(project);
  const updates = [];
  for (const record of project.state.requests) {
    if (record.kind !== 'video' && record.status === 'succeeded' && record.url) { await download(project, record, record.kind, record.scene, record.url); updates.push({ scene: record.scene, status: record.status }); continue; }
    if (record.kind !== 'video' || !record.taskId || !['queued', 'running', 'succeeded'].includes(record.status)) continue;
    if (!adapter.credentialStatus().video) throw new Error('Video credentials for the selected channel are missing.');
    const result = await adapter.getVideoTask(record.taskId);
    record.status = result.status; record.usage = result.usage || record.usage; record.error = result.error || null; project.save();
    if (record.status === 'succeeded' && result.videoUrl) {
      const unit = generationPlan(project).units.find(item => item.id === (record.unitId || record.scene)) || unitForScene(project, record.scene);
      if (unit.sceneIds.length === 1) await download(project, record, 'clip', unit.sceneIds[0], result.videoUrl);
      else {
        const packed = path.join(project.root, 'assets/clips', `${unit.id}.mp4`);
        fs.mkdirSync(path.dirname(packed), { recursive: true });
        fs.writeFileSync(packed, await fetchMedia(result.videoUrl));
        if (probe(packed).duration <= 0) throw new Error('Downloaded packed clip is not valid media');
        const expected = hash(unit.sceneIds.map(sceneId => fingerprint(project, 'clip', sceneId)));
        if (expected !== record.fingerprint) { record.status = 'stale'; project.save(); throw new Error('Inputs changed while this request was running. Output cannot be registered as current.'); }
        splitPackedClip(project, packed, unit);
        record.status = 'downloaded'; project.save();
      }
      if (result.lastFrameUrl) await downloadLastFrame(project, unit.sceneIds.at(-1), result.lastFrameUrl);
    }
    if (record.status === 'failed') throw new Error(`${record.scene}: Seedance task failed${result.error?.message ? `: ${result.error.message}` : ''}`);
    updates.push({ scene: record.scene, unit: record.unitId || record.scene, status: record.status });
  }
  return updates;
}

export async function resumeVideos(project, only = null) {
  const updates = await poll(project);
  const active = project.state.requests.filter(r => r.kind === 'video' && ['queued', 'running', 'succeeded', 'submitting', 'unknown'].includes(r.status));
  if (active.some(r => ['submitting', 'unknown'].includes(r.status))) throw new Error('A submission has uncertain status. Reconcile it before creating more tasks.');
  let slots = Math.max(0, Number(project.config.video.maxConcurrent) - active.length);
  const units = generationPlan(project).units;
  const selected = only ? [unitForScene(project, only)]
    : project.story.schemaVersion === 3
      ? [unitForScene(project, pilotSceneId(project)), ...units.filter(unit => !unit.sceneIds.includes(pilotSceneId(project)))]
      : units;
  if (only && !project.story.scenes.some(scene => scene.id === only)) throw new Error(`Unknown scene ${only}`);
  for (const unit of selected) {
    if (!slots || unit.sceneIds.every(sceneId => current(project, 'clip', sceneId)) || active.some(record => (record.unitId || record.scene) === unit.id || unit.sceneIds.includes(record.scene))) continue;
    if (!unit.sceneIds.includes(pilotSceneId(project)) && !approved(project, 'pilot')) continue;
    updates.push(await submitVideo(project, unit.sceneIds[0])); slots--;
  }
  return updates;
}
