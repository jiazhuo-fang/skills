import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SKILL_BIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin');
export function resolveBin(name, envKey) {
  if (envKey && process.env[envKey]) return process.env[envKey];
  const ext = process.platform === 'win32' ? '.exe' : '';
  const candidates = [
    path.join(SKILL_BIN, `${name}${ext}`),
    path.join(os.homedir(), '.local', 'bin', `${name}${ext}`),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return name;
}

export const voicePresets = {
  'storyteller-warm': { name: 'en-US-JennyNeural', rate: 135, speakers: { narrator: 'en-US-JennyNeural', child: 'en-US-AnaNeural', adult: 'en-US-GuyNeural' } },
  'kid-cute': { name: 'en-US-AnaNeural', rate: 135, speakers: { narrator: 'en-US-AnaNeural', child: 'en-US-AnaNeural', adult: 'en-US-JennyNeural' } },
  'british-gentle': { name: 'en-GB-SoniaNeural', rate: 135, speakers: { narrator: 'en-GB-SoniaNeural', child: 'en-GB-MaisieNeural', adult: 'en-GB-RyanNeural' } },
  'bilingual-dialogue': { name: 'en-US-JennyNeural', rate: 135, speakers: { narrator: 'en-US-JennyNeural', child: 'en-US-AnaNeural', bunny: 'en-US-AnaNeural', mama: 'en-US-AriaNeural', adult: 'en-US-GuyNeural' } },
  'chinese-narrator': { name: 'zh-CN-XiaoxiaoNeural', rate: 135, speakers: { narrator: 'zh-CN-XiaoxiaoNeural', child: 'zh-CN-XiaoyiNeural', adult: 'zh-CN-YunxiNeural' } },
};
export const defaults = {
  profile: 'vertical-short', route: 'manual-seedance', reviewMode: 'strict', layout: 'fullscreen', audienceAge: '4-8', englishLevel: 'pre-A1 to A1',
  sceneCount: 5, artRatio: '9:16', outputRatio: '9:16', pauseSeconds: 0.6, minSceneSeconds: 3, transitionSeconds: 0.3, endingCard: false,
  voice: { engine: 'edge-tts', preset: 'kid-cute', name: '', rate: 135, speakers: {} },
  captions: { font: process.platform === 'darwin' ? 'PingFang SC' : 'Arial Unicode MS', fontDir: '', englishSize: 86, chineseSize: 64, burnIn: true },
  image: { model: 'doubao-seedream-5-0-flash-260915', size: '2K', maxConcurrent: 2 },
  video: {
    model: 'doubao-seedance-2-6-flash-261215',
    pilotModel: 'doubao-seedance-2-6-flash-261215',
    batchModel: 'doubao-seedance-2-6-flash-261215',
    modelStrategy: 'uniform',
    targetSeconds: 4,
    resolution: '720p',
    maxConcurrent: 2,
    generateAudio: false,
  },
};
export const SEEDANCE_FLASH_MODEL = 'doubao-seedance-2-6-flash-261215';
export function videoMaxSeconds(model) {
  const id = String(model || '');
  if (id.includes('2-6') || id.includes('2-5')) return 30;
  return 15;
}
function normalizeVideoModels(config) {
  config.video ||= {};
  for (const key of ['model', 'pilotModel', 'batchModel']) {
    if (!config.video[key] || /dreamina-seedance-2-0/.test(config.video[key])) config.video[key] = SEEDANCE_FLASH_MODEL;
  }
  if (!config.video.modelStrategy) config.video.modelStrategy = 'uniform';
}
export function pilotSceneId(project) {
  return project.story.videoPlan?.pilotSceneId || project.story.scenes?.[0]?.id;
}
export function videoModelForScene(project, sceneId) {
  const v = project.config.video || {};
  if (v.modelStrategy === 'smart-budget') {
    return sceneId === pilotSceneId(project) ? (v.pilotModel || v.model) : (v.batchModel || v.model);
  }
  return v.model;
}
export function hash(value) { return crypto.createHash('sha256').update(typeof value === 'string' ? value : JSON.stringify(value)).digest('hex'); }
export function digest(file) { return fs.existsSync(file) ? hash(fs.readFileSync(file).toString('base64')) : null; }
export function read(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { throw new Error(`Invalid JSON in ${file}: ${error.message}`); }
}
export function write(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(value, null, 2)}\n`); fs.renameSync(temporary, file);
}
export function merge(base, change = {}) {
  const result = structuredClone(base);
  for (const [key, value] of Object.entries(change)) result[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(base[key] || {}, value) : value;
  return result;
}
export function configFor(project) {
  const brief = read(path.join(project, 'brief.json'), {});
  const saved = read(path.join(project, 'preferences.json'), {});
  const config = merge(merge(defaults, brief.settings || {}), saved);
  normalizeVideoModels(config);
  if (process.env.ARK_IMAGE_MODEL) config.image.model = process.env.ARK_IMAGE_MODEL;
  if (process.env.ARK_VIDEO_MODEL || process.env.LAS_VIDEO_MODEL) config.video.model = process.env.ARK_VIDEO_MODEL || process.env.LAS_VIDEO_MODEL;
  return config;
}
export function openProject(directory) {
  const root = path.resolve(directory); const story = read(path.join(root, 'storyboard.json'));
  if (!story) throw new Error('Missing storyboard.json. Initialize a project first.');
  const stateFile = path.join(root, 'workflow-state.json'); const old = read(stateFile, {});
  const state = old.schemaVersion === 2 ? old : { schemaVersion: 2, approvals: {}, assets: {}, requests: [], grants: [], outputs: {} };
  state.approvals ||= {}; state.assets ||= {}; state.requests ||= []; state.grants ||= []; state.outputs ||= {};
  return { root, story, config: configFor(root), state, save: () => write(stateFile, state) };
}
export function run(program, args, options = {}) {
  const result = spawnSync(program, args.map(String), { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw new Error(`${path.basename(program)} failed: ${result.error?.message || result.stderr?.slice(-1800) || result.stdout}`);
  return result.stdout;
}
export function probe(file) {
  const result = JSON.parse(run(resolveBin('ffprobe', 'FFPROBE'), ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]));
  return { duration: Number(result.format?.duration || 0), streams: result.streams || [] };
}
export function audioDuration(project, scene) {
  const record = current(project, 'audio', scene.id);
  return record ? probe(path.join(project.root, record.path)).duration : null;
}
export function sceneDuration(project, scene) {
  const actual = audioDuration(project, scene);
  if (project.story.schemaVersion === 3) {
    const planned = Number(scene.durationSeconds || 5);
    return Math.max(planned, project.config.minSceneSeconds, actual === null ? 0 : actual + Number(scene.shot?.speechStartSeconds || 0) + project.config.pauseSeconds);
  }
  return actual === null ? Number(scene.durationSeconds || 5) : Math.max(project.config.minSceneSeconds, actual + project.config.pauseSeconds);
}
export function storyPlan(project) {
  requireValid(project);
  const fps = 30; const toddler = project.story.schemaVersion === 3;
  const rate = Number(project.config.voice.rate || 135);
  const frame = value => Math.round(value * fps) / fps;
  const blockers = []; const warnings = [];
  if (toddler && project.config.voice.engine === 'clip-audio')
    blockers.push('v3 requires separate narration before image/video review; clip-audio cannot provide a pre-animation voice preview. Use edge-tts or import per-scene audio.');
  let plannedTotal = 0; let measuredTotal = 0; let fullyMeasured = true; let requestedVideoSeconds = 0;
  const endingCardSeconds = project.config.endingCard && project.story.focusWords?.length ? 3.5 : 0;
  const scenes = project.story.scenes.map((scene, index) => {
    const incoming = index && toddler && scene.shot.seamFromPrevious?.type !== 'cut'
      ? frame(Number(scene.shot.seamFromPrevious?.durationSeconds || 0)) : 0;
    const outgoing = toddler && index + 1 < project.story.scenes.length &&
      project.story.scenes[index + 1].shot.seamFromPrevious?.type !== 'cut'
      ? frame(Number(project.story.scenes[index + 1].shot.seamFromPrevious?.durationSeconds || 0)) : 0;
    const target = Math.ceil(Number(scene.durationSeconds) * fps) / fps;
    const brief = read(path.join(project.root, 'brief.json'), {}).creativeBrief;
    const spoken = brief?.language?.spoken || project.story.spokenLanguage || 'en';
    const line = spoken.startsWith('zh') ? (scene.chinese || scene.english || '') : (scene.english || '');
    const words = spoken.startsWith('zh')
      ? Math.max(1, [...String(line).replace(/\s+/g, '')].length / 2)
      : (line.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length || 0);
    const estimate = Math.round(words * 60 / rate * 100) / 100;
    const speechOffset = toddler ? Number(scene.shot?.speechStartSeconds || 0) : 0;
    const measured = audioDuration(project, scene);
    const actual = measured === null ? null : Math.ceil(sceneDuration(project, scene) * fps) / fps;
    const duration = actual ?? target;
    const model = videoModelForScene(project, scene.id);
    const maximum = videoMaxSeconds(model);
    const requested = Math.max(4, Math.ceil(duration));
    requestedVideoSeconds += requested;
    plannedTotal += target - incoming;
    measuredTotal += duration - incoming;
    if (measured === null) {
      fullyMeasured = false;
      if (toddler && estimate + speechOffset + project.config.pauseSeconds + incoming + outgoing > target + .2)
        warnings.push(`${scene.id}: estimated speech plus pauses/overlaps may exceed ${target.toFixed(2)}s; listen and measure before authorizing video`);
    } else if (toddler) {
      if (speechOffset + incoming + outgoing > duration - measured + 1 / 60)
        blockers.push(`${scene.id}: narration leaves insufficient quiet time for incoming/outgoing transitions`);
      if (duration > target + .2)
        warnings.push(`${scene.id}: measured narration expands the shot from ${target.toFixed(2)}s to ${duration.toFixed(2)}s; review acting, holds and total pacing`);
    }
    if (requested > maximum) blockers.push(`${scene.id}: ${requested}s requested exceeds ${maximum}s for ${model}; shorten/split this shot or choose a supported model`);
    if (/dreamina-seedance-2-0/.test(model)) blockers.push(`${scene.id}: Seedance 2.6 Flash is the default video model; replace obsolete ${model}`);
    if (toddler && target < 4) blockers.push(`${scene.id}: planned ${target.toFixed(2)}s is below the current model's 4s minimum; split/merge deliberately`);
    return {
      id: scene.id, beat: scene.beat || null, speaker: scene.speaker || null, plannedSeconds: target,
      measuredSpeechSeconds: measured, estimatedSpeechSeconds: estimate, estimatedSpeechIsNotTtsMeasurement: measured === null,
      incomingSeconds: incoming, outgoingSeconds: outgoing, speechStartSeconds: speechOffset, effectiveSeconds: duration,
      model, requestedVideoSeconds: requested, modelMaximumSeconds: maximum,
      ...(scene.shot?.pacing ? { pacing: scene.shot.pacing } : {}),
    };
  });
  return {
    title: project.story.title, sceneCount: scenes.length, pilotSceneId: pilotSceneId(project),
    plannedTotalSeconds: frame(plannedTotal + endingCardSeconds), measuredTotalSeconds: fullyMeasured ? frame(measuredTotal + endingCardSeconds) : null,
    endingCardSeconds,
    estimatedRequestedVideoSeconds: requestedVideoSeconds,
    allNarrationMeasured: fullyMeasured, blockers, warnings, scenes,
    note: 'Word/rate speech time is a rough planning heuristic, not a TTS result. Replan after registering every narration. Scene duration is a minimum target for schema v3; visual performance and child comprehension still require human review.',
  };
}
export function fingerprint(project, kind, id = 'main') {
  const s = project.story.scenes?.find(item => item.id === id);
  const c = project.config;
  if (kind === 'anchor') return hash([project.story.stylePrefix, project.story.visualBible, c.artRatio, c.image,
    ...(project.story.schemaVersion === 3 ? [project.story.cast?.map(({ id: actorId, visualDescription }) => [actorId, visualDescription])] : [])]);
  if (!s) throw new Error(`Unknown scene ${id}`);
  if (kind === 'audio') {
    const spoken = read(path.join(project.root, 'brief.json'), {}).creativeBrief?.language?.spoken || project.story.spokenLanguage || 'en';
    const line = spoken.startsWith('zh') ? (s.chinese || s.english) : (s.english || s.chinese);
    return hash(project.story.schemaVersion === 3
      ? [line, s.speaker || null, s.voice || null, project.story.cast?.find(actor => actor.id === s.speaker)?.voice || null, c.voice]
      : [line, s.speaker || null, s.voice || null, c.voice]);
  }
  if (kind === 'image') return hash([s.imagePrompt, project.story.stylePrefix, project.story.visualBible?.mustKeep || [], c.artRatio, c.image, current(project, 'anchor')?.digest || null,
    ...(project.story.schemaVersion === 3 ? [s.shot?.setting, s.shot?.framing, s.shot?.startState, s.shot?.characterIds, s.shot?.negativeConstraints] : [])]);
  if (kind === 'clip') {
    const { seamFromPrevious, pacing, speechStartSeconds, ...shotContent } = s.shot || {};
    const scenes = project.story.scenes || [];
    const index = scenes.findIndex(item => item.id === id);
    const previous = index > 0 ? scenes[index - 1] : null;
    const chained = previous && s.shot?.chainPreviousLastFrame === true
      ? digest(path.join(project.root, 'assets/last-frames', `${previous.id}.png`))
      : null;
    return hash([s.motionPrompt, c.artRatio, Math.ceil(sceneDuration(project, s)), videoModelForScene(project, id), c.video.resolution, current(project, 'image', id)?.digest || null, chained,
    ...(project.story.schemaVersion === 3 ? [shotContent, project.story.visualBible?.mustKeep || [],
      ...((c.video.generateAudio || c.voice.engine === 'clip-audio')
        ? [s.english, s.speaker, project.story.cast?.find(actor => actor.id === s.speaker)?.voiceStyle]
        : [])] : [])]);
  }
  throw new Error(`Unknown asset kind ${kind}`);
}
export function current(project, kind, id = 'main') {
  const item = project.state.assets[`${kind}:${id}`];
  if (!item || item.fingerprint !== fingerprint(project, kind, id)) return null;
  const file = inside(project.root, item.path);
  if (!fs.existsSync(file) || digest(file) !== item.digest) return null;
  if (kind === 'image' && !current(project, 'anchor')) return null;
  if (kind === 'clip' && !current(project, 'image', id)) return null;
  return item;
}
export function recordAsset(project, kind, id, file, metadata = {}) {
  project.state.assets[`${kind}:${id}`] = { ...metadata, path: path.relative(project.root, file), fingerprint: fingerprint(project, kind, id), digest: digest(file), createdAt: new Date().toISOString() };
  project.save(); return project.state.assets[`${kind}:${id}`];
}
export function inside(root, relative) {
  const resolved = path.resolve(root, relative);
  if (!resolved.startsWith(`${root}${path.sep}`)) throw new Error('Asset path must stay inside the project.');
  return resolved;
}
export function storyKey(project) { return hash(project.story); }
export function storyReviewConfirmed(project) {
  const file = path.join(project.root, 'outputs/story-review.json');
  if (!fs.existsSync(file)) return false;
  try {
    const review = JSON.parse(fs.readFileSync(file, 'utf8'));
    return review?.storyKey === storyKey(project) && project.state.approvals['story-review'] === storyKey(project);
  } catch {
    return false;
  }
}
export function qcAccepted(project, id) {
  const record = project.state.qc?.[id];
  return Boolean(record?.technicalPass && record.review?.decision === 'pass' &&
    record.clipDigest === current(project, 'clip', id)?.digest &&
    record.imageDigest === current(project, 'image', id)?.digest &&
    record.audioDigest === current(project, 'audio', id)?.digest);
}
export function approved(project, stage) {
  const fast = project.story.schemaVersion !== 3 && project.config.reviewMode === 'fast';
  if (stage === 'story') {
    const brief = read(path.join(project.root, 'brief.json'), {}).creativeBrief;
    if (!brief || brief.confirmed !== true) return false;
    return storyReviewConfirmed(project) && project.state.approvals.story === storyKey(project);
  }
  if (stage === 'anchor') return Boolean(current(project, 'anchor') && (project.state.approvals.anchor === current(project, 'anchor').digest || (fast && approved(project, 'story'))));
  if (stage === 'preview') {
    if (fast && approved(project, 'story') && approved(project, 'anchor') && (project.story.scenes || []).every(s => current(project, 'image', s.id) && current(project, 'audio', s.id))) return true;
    return Boolean(project.state.outputs.preview?.key === renderKey(project, 'preview') && project.state.outputs.preview.digest === digest(path.join(project.root, project.state.outputs.preview.path)) && project.state.approvals.preview === project.state.outputs.preview.key);
  }
  if (stage === 'pilot') {
    if (fast && approved(project, 'preview')) return true;
    const id = pilotSceneId(project); const clip = id && current(project, 'clip', id);
    return Boolean(clip && project.state.approvals.pilot === clip.digest &&
      (project.config.reviewMode === 'fast' || qcAccepted(project, id)));
  }
  return false;
}
export function renderKey(project, mode) {
  return hash([project.story, project.config, mode, (project.story.scenes || []).map(s => [current(project, 'image', s.id)?.digest, current(project, 'audio', s.id)?.digest, mode === 'final' ? current(project, 'clip', s.id)?.digest : null]), digest(path.join(project.root, 'assets/audio/music.wav'))]);
}
function poemMotionTooSmall(motionPrompt) {
  const text = String(motionPrompt || '');
  const large = /(stands?|walks?|points?|turns?|opens?|looks up|raises?|steps?|reaches?|lifts?|looks out|leans out|gets up|sits up|抬头|起身|指向|望向)/i.test(text);
  const tiny = /(brightens?|gaze stays|leans closer|slowly lowers|stays still|looks down toward|slowly brightens)/i.test(text);
  return tiny && !large;
}
function genericCharacterName(name) {
  return /^(旅人|traveler|the traveler|quiet traveler|adult traveler|小孩|哥哥|主角)$/i.test(String(name || '').trim());
}
function validateContentCreation(story, scenes, errors) {
  const present = value => typeof value === 'string' && value.trim().length > 0;
  const pack = story.contentCreation;
  if (!pack || typeof pack !== 'object') {
    errors.push('contentCreation is required before scenes can be reviewed');
    return;
  }
  const audience = pack.audienceAnalysis || {};
  for (const key of ['childProfile', 'caregiverProfile', 'sensory', 'attention', 'cognition', 'emotion', 'language', 'lifeTransfer', 'inspiration']) {
    if (!present(audience[key])) errors.push(`contentCreation.audienceAnalysis.${key} is required`);
  }
  const director = pack.directorStatement || {};
  for (const key of ['theme', 'coreEmotion', 'childGrasp', 'styleRationale']) {
    if (!present(director[key])) errors.push(`contentCreation.directorStatement.${key} is required`);
  }
  const world = pack.worldBible || {};
  for (const key of ['floorPlan', 'lightAndColor', 'cameraSide']) {
    if (!present(world[key])) errors.push(`contentCreation.worldBible.${key} is required`);
  }
  if (!Array.isArray(world.pointableObjects) || world.pointableObjects.length < 2 || world.pointableObjects.some(item => !present(item)))
    errors.push('contentCreation.worldBible.pointableObjects must list at least two objects a child can point to');
  if (!Array.isArray(pack.characterBible) || !pack.characterBible.length)
    errors.push('contentCreation.characterBible must name at least one character');
  else for (const character of pack.characterBible) {
    for (const key of ['name', 'silhouette', 'visualDescription', 'want', 'obstacle', 'arc']) {
      if (!present(character?.[key])) errors.push(`contentCreation.characterBible.${key} is required`);
    }
    if (genericCharacterName(character?.name))
      errors.push('contentCreation.characterBible needs a specific name and silhouette, not a generic role label');
  }
  if (!present(pack.storySpine)) errors.push('contentCreation.storySpine is required');
  if (!Array.isArray(pack.beatBoard) || pack.beatBoard.length !== scenes.length)
    errors.push('contentCreation.beatBoard must contain one beat for every scene');
  else for (const [index, beat] of pack.beatBoard.entries()) {
    if (beat?.id !== scenes[index]?.id) errors.push(`contentCreation.beatBoard[${index}] must match scene ${scenes[index]?.id}`);
    for (const key of ['want', 'obstacle', 'turn', 'childCanPointTo']) {
      if (!present(beat?.[key])) errors.push(`contentCreation.beatBoard ${beat?.id || index}: ${key} is required`);
    }
  }
  if (story.profile === 'classical-poem') {
    const guide = pack.caregiverGuide || {};
    for (const key of ['before', 'during', 'after', 'offscreenPlay']) {
      if (!present(guide[key])) errors.push(`contentCreation.caregiverGuide.${key} is required`);
    }
  }
}
export function validate(story) {
  const errors = []; const warnings = []; const scenes = Array.isArray(story.scenes) ? story.scenes : [];
  if (![1, 2, 3].includes(story.schemaVersion)) errors.push('schemaVersion must be 1, 2 or 3');
  const poem = story.profile === 'classical-poem';
  if (poem) {
    if (!story.sourceWork?.title?.trim() || !story.sourceWork?.text?.trim()) errors.push('classical-poem stories need sourceWork.title and sourceWork.text');
    if (!story.learningGoal?.trim()) errors.push('classical-poem stories need a learningGoal');
    if (!String(story.visualBible?.setting || '').trim()) errors.push('classical-poem visualBible.setting must name era, structure, window and ground plane');
    const world = `${story.visualBible?.setting || ''} ${story.visualBible?.anchorDescription || ''} ${(story.visualBible?.mustKeep || []).join(' ')}`;
    if (!/timber|lattice|courtyard|Tang|ancient|木构|庭院|直棂|唐代|古代/i.test(world))
      errors.push('classical-poem visual bible must name period architecture, not a modern empty room');
  }
  if (scenes.length) validateContentCreation(story, scenes, errors);
  for (const field of ['title', 'profile', 'stylePrefix']) if (!String(story[field] || '').trim()) errors.push(`${field} is required`);
  if (!story.visualBible?.anchorDescription?.trim()) errors.push('visualBible.anchorDescription is required');
  const expected = Number(story.sceneCount || scenes.length);
  if (!Number.isInteger(expected) || expected < 1 || expected > 24 || expected !== scenes.length) errors.push('Provide 1–24 scenes matching sceneCount');
  const toddler = story.schemaVersion === 3;
  const present = value => typeof value === 'string' && value.trim().length > 0;
  const cast = Array.isArray(story.cast) ? story.cast : [];
  const actors = new Map();
  const castVoices = new Set();
  if (toddler) {
    if (story.profile !== 'china-toddler-2-3') errors.push('v3 profile must be china-toddler-2-3');
    const audience = story.audience || {};
    if (audience.market !== 'CN' || audience.homeLanguage !== 'zh-CN' || !Array.isArray(audience.ageMonths) || audience.ageMonths.length !== 2 || audience.ageMonths[0] !== 24 || audience.ageMonths[1] !== 36) errors.push('v3 audience must specify CN, zh-CN and ageMonths [24,36]');
    if (!['new', 'some'].includes(audience.englishStartingPoint)) errors.push('v3 audience.englishStartingPoint must be new or some');
    if (!['parent', 'other-caregiver'].includes(audience.caregiver)) errors.push('v3 audience.caregiver must be parent or other-caregiver');
    for (const key of ['childNeed', 'caregiverNeed', 'developmentGoal', 'observableResponse', 'usageMoment', 'playfulMechanic', 'resolution']) {
      if (!present(story.creativeIntent?.[key])) errors.push(`v3 creativeIntent.${key} is required`);
    }
    if (story.spokenLanguage !== 'zh-CN' && !present(story.creativeIntent?.englishPhrase))
      errors.push('v3 creativeIntent.englishPhrase is required unless the story is explicitly Chinese-only');
    for (const key of ['before', 'during', 'after', 'offscreenPlay']) {
      if (!present(story.creativeIntent?.parentGuide?.[key])) errors.push(`v3 creativeIntent.parentGuide.${key} is required`);
    }
    if (story.creativeIntent?.screenUse !== 'caregiver-reference') errors.push('v3 creativeIntent.screenUse must be caregiver-reference');
    if (!present(story.videoPlan?.pilotSceneId) || !scenes.some(s => s.id === story.videoPlan.pilotSceneId)) errors.push('v3 videoPlan.pilotSceneId must identify an expressive/risky scene');
    if (!cast.length) errors.push('v3 cast must contain at least one speaking character');
    for (const actor of cast) {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(actor?.id || '') || actors.has(actor.id)) errors.push(`Invalid or duplicate cast id: ${actor?.id}`);
      if (!present(actor?.voice)) errors.push(`${actor?.id}: cast voice is required`);
      else if (castVoices.has(actor.voice)) errors.push(`${actor.id}: distinct speaking roles need distinct cast voices`);
      else castVoices.add(actor.voice);
      if (!present(actor?.voiceStyle)) errors.push(`${actor?.id}: cast voiceStyle is required`);
      if (!['child', 'caregiver', 'peer', 'narrator'].includes(actor?.voiceRole)) errors.push(`${actor?.id}: cast voiceRole must be child, caregiver, peer or narrator`);
      if (actor?.id === 'narrator' && actor.voiceRole !== 'narrator') errors.push('narrator cast id must have narrator voiceRole');
      if (actor?.id !== 'narrator' && !present(actor?.visualDescription)) errors.push(`${actor?.id}: cast visualDescription is required`);
      if (actor?.id) actors.set(actor.id, actor);
    }
    if (cast.length > 3) warnings.push('v3: more than three speaking roles; consider simplifying for this age group');
    if (scenes.length > 8) warnings.push('v3: more than eight scenes; check child and caregiver attention');
  }
  const ids = new Set();
  for (const [index, s] of scenes.entries()) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(s.id || '') || ids.has(s.id)) errors.push(`Invalid or duplicate scene id: ${s.id}`);
    ids.add(s.id);
    for (const key of ['title', 'imagePrompt', 'motionPrompt']) if (!String(s[key] || '').trim()) errors.push(`${s.id}: ${key} is required`);
    if (!String(s.english || '').trim() && !String(s.chinese || '').trim()) errors.push(`${s.id}: a spoken line is required`);
    const duration = Number(s.durationSeconds);
    if (!Number.isFinite(duration) || duration < 2 || duration > 30) errors.push(`${s.id}: durationSeconds must be 2–30`);
    const words = s.english?.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g)?.length || 0;
    if (toddler) {
      if (words < 2 || words > 9) warnings.push(`${s.id}: ${words} English words; review toddler listening load`);
      if (duration < 4) errors.push(`${s.id}: v3 durationSeconds must be at least 4 for the supported video models`);
      if (duration > 8) warnings.push(`${s.id}: shot longer than 8s; check pacing and interaction`);
      if (!['hook', 'explore', 'surprise', 'resolve', 'settle'].includes(s.beat)) errors.push(`${s.id}: beat must be hook, explore, surprise, resolve or settle`);
      if (!present(s.speaker) || !actors.has(s.speaker)) errors.push(`${s.id}: speaker must reference a cast id`);
      if (!['narration', 'dialogue'].includes(s.lineType)) errors.push(`${s.id}: lineType must be narration or dialogue`);
      if (s.speaker === 'narrator' && s.lineType !== 'narration') errors.push(`${s.id}: narrator must use narration lineType`);
      if (s.speaker !== 'narrator' && s.lineType === 'narration') errors.push(`${s.id}: character speech must use dialogue lineType`);
      if (s.voice && actors.get(s.speaker)?.voice !== s.voice) errors.push(`${s.id}: scene.voice must agree with cast voice`);
      const shot = s.shot || {};
      for (const key of ['setting', 'framing', 'camera', 'startState', 'visibleAction', 'endState', 'performanceCue', 'viewerShouldNotice']) {
        if (!present(shot[key])) errors.push(`${s.id}: shot.${key} is required`);
      }
      const pacing = shot.pacing;
      if (!pacing || !['setupSeconds', 'actionSeconds', 'reactionSeconds'].every(key => Number.isFinite(pacing[key]) && pacing[key] >= 0))
        errors.push(`${s.id}: shot.pacing requires nonnegative setupSeconds, actionSeconds and reactionSeconds`);
      else if (Number.isFinite(duration) && Math.abs(pacing.setupSeconds + pacing.actionSeconds + pacing.reactionSeconds - duration) > .05)
        errors.push(`${s.id}: shot.pacing must allocate the full planned durationSeconds`);
      if (shot.speechStartSeconds !== undefined && (!Number.isFinite(shot.speechStartSeconds) || shot.speechStartSeconds < 0 || shot.speechStartSeconds >= duration - .3))
        errors.push(`${s.id}: shot.speechStartSeconds must leave time for the spoken line`);
      for (const key of ['mustSee', 'rejectIf']) {
        if (!Array.isArray(shot.acceptance?.[key]) || !shot.acceptance[key].length || shot.acceptance[key].some(item => !present(item)))
          errors.push(`${s.id}: shot.acceptance.${key} must list observable criteria`);
      }
      if (!Array.isArray(shot.characterIds) || !shot.characterIds.length || shot.characterIds.some(id => !actors.has(id) || id === 'narrator')) errors.push(`${s.id}: shot.characterIds must name visible cast characters`);
      if (Array.isArray(shot.characterIds) && shot.characterIds.length > 3) warnings.push(`${s.id}: more than three visible characters`);
      if (!Array.isArray(shot.negativeConstraints) || !shot.negativeConstraints.length || shot.negativeConstraints.some(value => !present(value))) errors.push(`${s.id}: shot.negativeConstraints needs at least one nonempty constraint`);
      if (index === 0) {
        if (shot.continuityFromPrevious !== 'opening' || shot.fromSceneId !== undefined) errors.push(`${s.id}: first shot must start with opening and no fromSceneId`);
        if (shot.seamFromPrevious !== undefined) errors.push(`${s.id}: first shot cannot have a seamFromPrevious`);
      } else {
        if (!['same_space', 'match_action', 'new_space'].includes(shot.continuityFromPrevious) || shot.fromSceneId !== scenes[index - 1].id) errors.push(`${s.id}: shot must reference the immediately preceding scene and a valid continuity type`);
        if (shot.continuityFromPrevious === 'same_space' && shot.setting !== scenes[index - 1].shot?.setting) errors.push(`${s.id}: same_space must keep the previous shot.setting`);
        if (['same_space', 'match_action'].includes(shot.continuityFromPrevious) && shot.startState !== scenes[index - 1].shot?.endState) errors.push(`${s.id}: continuing shot.startState must equal the previous shot.endState`);
        if (shot.seamFromPrevious !== undefined) {
          const seam = shot.seamFromPrevious;
          if (!['cut', 'crossfade', 'fadeblack', 'wipeleft', 'wiperight'].includes(seam?.type)) errors.push(`${s.id}: invalid seamFromPrevious.type`);
          else if (seam.type === 'cut' ? seam.durationSeconds !== 0 : !Number.isFinite(seam.durationSeconds) || seam.durationSeconds < 1 / 30 || seam.durationSeconds > 1.5)
            errors.push(`${s.id}: seamFromPrevious.durationSeconds must be 0 for cut or 0.033–1.5 for transitions`);
          if (shot.continuityFromPrevious === 'match_action' && seam.type !== 'cut') errors.push(`${s.id}: match_action requires a cut to preserve movement`);
          if (shot.continuityFromPrevious === 'same_space' && seam.type === 'fadeblack') warnings.push(`${s.id}: fadeblack suggests a time/space change; review continuity`);
        }
      }
      if (s.interaction && (!present(s.interaction.caregiverCue) || !present(s.interaction.childMayDo))) errors.push(`${s.id}: interaction needs caregiverCue and childMayDo`);
    } else {
      if (String(s.english || '').trim() && (words < 4 || words > 12)) warnings.push(`${s.id}: ${words} English words; default target is 4–12`);
      if (/\b\d+(?:\.\d+)?\s*(?:seconds?|secs?)\b/i.test(s.motionPrompt || ''))
        warnings.push(`${s.id}: motionPrompt still hard-codes seconds; the adapter supplies the requested duration`);
      const shot = s.shot || {};
      for (const key of ['startState', 'visibleAction', 'endState', 'camera', 'viewerShouldNotice']) {
        if (!present(shot[key])) errors.push(`${s.id}: shot.${key} is required`);
      }
      if (!Array.isArray(shot.acceptance?.rejectIf) || !shot.acceptance.rejectIf.length)
        errors.push(`${s.id}: shot.acceptance.rejectIf must list observable failures`);
      if (poem) {
        if (!Array.isArray(shot.acceptance?.mustSee) || !shot.acceptance.mustSee.length || shot.acceptance.mustSee.some(item => !present(item)))
          errors.push(`${s.id}: classical-poem shots need acceptance.mustSee`);
        for (const key of ['setting', 'framing', 'shotSize', 'cameraAngle', 'screenDirection', 'blocking', 'floorMarks', 'performanceCue', 'sound', 'aiRisk', 'fallback']) {
          if (!present(shot[key])) errors.push(`${s.id}: classical-poem shot.${key} is required`);
        }
        if (index === 0) {
          if (shot.continuityFromPrevious && shot.continuityFromPrevious !== 'opening')
            errors.push(`${s.id}: first poem shot must start with opening`);
        } else {
          if (!['same_space', 'match_action', 'new_space'].includes(shot.continuityFromPrevious))
            errors.push(`${s.id}: poem shots need continuityFromPrevious`);
          if (shot.continuityFromPrevious === 'same_space' && shot.setting !== scenes[index - 1].shot?.setting)
            errors.push(`${s.id}: same_space must keep the previous shot.setting`);
          if (['same_space', 'match_action'].includes(shot.continuityFromPrevious) && shot.startState !== scenes[index - 1].shot?.endState)
            errors.push(`${s.id}: continuing poem shot.startState must equal the previous shot.endState`);
        }
        if (poemMotionTooSmall(s.motionPrompt))
          errors.push(`${s.id}: poem motionPrompt needs one large visible action, not only a brighten, lean, gaze or slow bow`);
        if (String(shot.startState || '').trim() && String(shot.startState).trim() === String(shot.endState || '').trim())
          errors.push(`${s.id}: first frame cannot already be the end state`);
      }
    }
  }
  if (!toddler && scenes.length) {
    if (!String(story.learningGoal || '').trim()) errors.push('General and poem stories need learningGoal');
    if (!present(story.videoPlan?.pilotSceneId) || !scenes.some(scene => scene.id === story.videoPlan.pilotSceneId))
      errors.push('videoPlan.pilotSceneId must identify the hardest expressive scene');
  }
  if (toddler && scenes.length) {
    if (scenes[0].beat !== 'hook' || !['resolve', 'settle'].includes(scenes.at(-1).beat) || !scenes.some(s => s.beat === 'resolve')) errors.push('v3 story needs a hook, a resolution and a closing resolve/settle');
    if (!scenes.some(s => s.interaction)) errors.push('v3 story needs at least one caregiver/child interaction');
    const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const phrase = normalize(story.creativeIntent?.englishPhrase);
    if (phrase && !scenes.some(s => normalize(s.english).includes(phrase))) errors.push('v3 creativeIntent.englishPhrase must be spoken in a scene');
    if (!phrase && story.spokenLanguage !== 'zh-CN') errors.push('v3 creativeIntent.englishPhrase is required unless the story is explicitly Chinese-only');
  }
  return { valid: errors.length === 0, title: story.title, sceneCount: scenes.length, totalDurationSeconds: scenes.reduce((n, s) => n + Number(s.durationSeconds || 0), 0), errors, warnings };
}
export function requireValid(project) {
  const report = validate(project.story); if (!report.valid) throw new Error(report.errors.join('\n')); return report;
}
export function status(project) {
  const scenes = project.story.scenes || [];
  const validation = validate(project.story);
  const timing = project.story.schemaVersion === 3 && validation.valid ? storyPlan(project) : null;
  const assets = Object.fromEntries(['image', 'audio', 'clip'].map(kind => [kind, scenes.map(s => ({ id: s.id, status: current(project, kind, s.id) ? 'ready' : project.state.assets[`${kind}:${s.id}`] ? 'stale' : 'missing' }))]));
  const gates = Object.fromEntries(['story', 'anchor', 'preview', 'pilot'].map(stage => [stage, approved(project, stage)]));
  const illustrated = read(path.join(project.root, 'brief.json'), {}).route === 'local-motion-book';
  const deliveryMode = illustrated ? 'motion-book' : 'final';
  const strictQc = !illustrated && project.config.reviewMode !== 'fast';
  const pendingQc = strictQc ? scenes.filter(s => current(project, 'clip', s.id) && !qcAccepted(project, s.id)).map(s => s.id) : [];
  const delivered = project.state.outputs[deliveryMode];
  const renderedCurrent = delivered && delivered.key === renderKey(project, deliveryMode) && delivered.digest === digest(path.join(project.root, delivered.path));
  const finalReviewCurrent = illustrated || project.config.reviewMode === 'fast' || Boolean(delivered && project.state.qcFinal &&
    project.state.qcFinal.digest === delivered.digest && project.state.qcFinal.key === delivered.key && project.state.qcFinal.review?.decision === 'pass');
  const complete = renderedCurrent && !pendingQc.length && finalReviewCurrent;
  const reviewFile = path.join(project.root, 'outputs/story-review.json');
  const review = fs.existsSync(reviewFile) ? read(reviewFile, null) : null;
  const reviewCurrent = Boolean(review && review.storyKey === storyKey(project));
  const reviewConfirmed = project.state.approvals['story-review'] === storyKey(project);
  const reviewDelivered = fs.existsSync(path.join(project.root, 'outputs/story-review-delivery.json')) && read(path.join(project.root, 'outputs/story-review-delivery.json'), null)?.storyKey === storyKey(project);
  const userConfirmedReview = project.state.reviewConfirmation?.storyKey === storyKey(project);
  const brief = read(path.join(project.root, 'brief.json'), {}).creativeBrief;
  const next = !brief ? 'Infer the creative brief from the user request' : brief.confirmed !== true ? 'Confirm or correct the creative brief before drafting or approving the story' : !validation.valid ? 'Write and validate the storyboard' : timing?.blockers.length ? `Fix story timing/production blockers: ${timing.blockers.join('; ')}` : complete ? (project.config.reviewMode === 'fast' && !illustrated ? 'Draft delivery is current; this is not strict delivery' : 'Delivery is current') : !reviewCurrent || !reviewDelivered ? 'Generate and present the story review canvas, then wait for confirmation' : !userConfirmedReview ? 'Present the story review canvas and wait for the user to confirm or request edits' : !reviewConfirmed ? 'Record the user confirmation, then approve the story review' : !gates.story ? 'Review the story canvas and approve the story only after the user confirms' : timing && assets.audio.some(x => x.status !== 'ready') ? 'Generate or import narration, then replan measured timing before image generation' : !current(project, 'anchor') ? 'Generate or import the character anchor' : !gates.anchor ? 'Review and approve the anchor' : assets.image.some(x => x.status !== 'ready') ? 'Generate or import missing/stale scene images' : assets.audio.some(x => x.status !== 'ready') ? 'Generate or import narration' : !gates.preview ? 'Render, review and approve the preview' : illustrated ? 'Render the illustrated motion-book' : !gates.pilot ? `Generate, QC and approve pilot scene ${pilotSceneId(project)}` : assets.clip.some(x => x.status !== 'ready') ? 'Resume remaining video tasks' : pendingQc.length ? `Run QC and review clips: ${pendingQc.join(', ')}` : renderedCurrent && !finalReviewCurrent ? 'Run final QC and review seams, subtitles and dialogue' : 'Render the final animation';
  return { title: project.story.title, pilotSceneId: pilotSceneId(project), approvals: gates, assets, ...(timing ? { storyTiming: { plannedTotalSeconds: timing.plannedTotalSeconds, measuredTotalSeconds: timing.measuredTotalSeconds, allNarrationMeasured: timing.allNarrationMeasured, blockers: timing.blockers, warnings: timing.warnings }, pendingQc } : {}), nextAction: next, requests: project.state.requests.map(({ id, kind, scene, status, taskId }) => ({ id, kind, scene, status, taskId })), outputs: Object.fromEntries(Object.entries(project.state.outputs).map(([mode, output]) => [mode, { ...output, current: output.key === renderKey(project, mode) && output.digest === digest(path.join(project.root, output.path)) }])) };
}
export function lock(project) {
  const file = path.join(project.root, '.workflow.lock');
  try { fs.writeFileSync(file, `${process.pid}\n`, { flag: 'wx' }); } catch { throw new Error('Another workflow command holds .workflow.lock. If its process has ended, remove that lock before resuming.'); }
  let released = false;
  const release = () => { if (!released) { fs.rmSync(file, { force: true }); released = true; } };
  process.on('exit', release); return release;
}
