import { sceneDuration, requireValid, videoModelForScene } from './project.mjs';
import { getAdapter } from './providers/registry.mjs';
import { defaultCapabilities } from './providers/contract.mjs';

export function channelCapabilities(project, model = videoModelForScene(project, project.story.scenes?.[0]?.id)) {
  const adapter = getAdapter(project);
  return typeof adapter.capabilities === 'function' ? adapter.capabilities(model) : defaultCapabilities(model);
}

export function requestedShotSeconds(project, scene) {
  return Math.max(4, Math.ceil(sceneDuration(project, scene)));
}

function resolvedContinuity(previous, scene) {
  const declared = scene.shot?.continuityFromPrevious;
  if (declared) return declared;
  if (!previous) return 'opening';
  if (scene.shot?.setting && previous.shot?.setting) {
    return scene.shot.setting === previous.shot.setting ? 'same_space' : 'new_space';
  }
  return 'same_space';
}

function joinDecision(previous, scene, capabilities) {
  if (!capabilities.supportsMultiShotPrompt || !capabilities.adapterPackingReady) {
    return { ok: false, reason: 'current model plans one shot per generation' };
  }
  const continuity = resolvedContinuity(previous, scene);
  if (!['same_space', 'match_action'].includes(continuity)) {
    return { ok: false, reason: `${scene.id}: packing requires same_space or match_action` };
  }
  if (previous.speaker && scene.speaker && previous.speaker !== scene.speaker) {
    return { ok: false, reason: `${scene.id}: speaker change starts a new generation unit` };
  }
  if (continuity === 'match_action' && previous.shot?.endState && scene.shot?.startState && previous.shot.endState !== scene.shot.startState) {
    return { ok: false, reason: `${scene.id}: match_action start/end mismatch` };
  }
  return { ok: true, reason: null };
}

function packUnits(project) {
  const scenes = project.story.scenes || [];
  const units = [];
  const blockers = [];
  let current = null;
  let previous = null;

  for (const scene of scenes) {
    const model = videoModelForScene(project, scene.id);
    const capabilities = channelCapabilities(project, model);
    const requestedSeconds = requestedShotSeconds(project, scene);
    if (requestedSeconds > capabilities.maxDurationSeconds) {
      blockers.push(`${scene.id}: ${requestedSeconds}s exceeds ${capabilities.maxDurationSeconds}s for ${model}; split this shot before packing`);
    }
    const shot = {
      id: scene.id,
      durationSeconds: Number(scene.durationSeconds || 0),
      requestedSeconds,
      speaker: scene.speaker || null,
      continuityFromPrevious: resolvedContinuity(previous, scene),
    };
    const join = previous ? joinDecision(previous, scene, capabilities) : { ok: false, reason: 'opening' };
    const wouldExceed = current ? current.requestedSeconds + requestedSeconds > capabilities.maxDurationSeconds : false;
    if (current && join.ok && !wouldExceed && current.model === model) {
      current.sceneIds.push(scene.id);
      current.shots.push(shot);
      current.requestedSeconds += requestedSeconds;
    } else {
      if (current) units.push(current);
      current = {
        id: `g${String(units.length + 1).padStart(2, '0')}`,
        model,
        sceneIds: [scene.id],
        shots: [shot],
        requestedSeconds,
        maxDurationSeconds: capabilities.maxDurationSeconds,
        splitReason: previous ? (wouldExceed ? `${scene.id}: packed duration would exceed ${capabilities.maxDurationSeconds}s` : join.reason) : 'opening',
      };
    }
    previous = scene;
  }
  if (current) units.push(current);
  return { units, blockers };
}

export function generationPlan(project) {
  requireValid(project);
  const capabilities = channelCapabilities(project);
  const packed = packUnits(project);
  const packingReady = Boolean(capabilities.supportsMultiShotPrompt && capabilities.adapterPackingReady);
  const units = packingReady ? packed.units : (project.story.scenes || []).map((scene, index) => ({
    id: `s${scene.id}`,
    model: videoModelForScene(project, scene.id),
    sceneIds: [scene.id],
    shots: [{
      id: scene.id,
      durationSeconds: Number(scene.durationSeconds || 0),
      requestedSeconds: requestedShotSeconds(project, scene),
      speaker: scene.speaker || null,
      continuityFromPrevious: scene.shot?.continuityFromPrevious || (index ? 'unspecified' : 'opening'),
    }],
    requestedSeconds: requestedShotSeconds(project, scene),
    maxDurationSeconds: channelCapabilities(project, videoModelForScene(project, scene.id)).maxDurationSeconds,
    splitReason: 'one shot per Seedance request',
  }));
  return {
    channel: getAdapter(project).id,
    model: capabilities.model,
    capabilities,
    shotCount: (project.story.scenes || []).length,
    unitCount: units.length,
    requestedVideoSeconds: units.reduce((sum, unit) => sum + unit.requestedSeconds, 0),
    units,
    recommendedPacking: {
      unproven: !packingReady,
      unitCount: packed.units.length,
      units: packed.units,
      note: packingReady
        ? 'Skill packed consecutive shots into text prompts before the Seedance call. Seedance receives the already composed shot list; it does not decide the packing.'
        : 'Packing is unavailable on this channel. Execution stays one shot per request.',
    },
    blockers: packed.blockers,
    adapterPackingReady: packingReady,
    note: packingReady
      ? 'Skill decides which shots share one Seedance request, writes the multi-shot text, and submits that packed prompt. Shot duration stays authored.'
      : 'Execution uses one shot per request. Shot duration stays authored.',
  };
}

export function unitForScene(project, sceneId) {
  const plan = generationPlan(project);
  const unit = plan.units.find(item => item.sceneIds.includes(sceneId));
  if (!unit) throw new Error(`Unknown scene ${sceneId}`);
  return unit;
}
