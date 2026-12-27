import path from 'node:path';
import { current, approved, probe, requireValid, storyPlan, videoModelForScene } from './project.mjs';
import { resolveVoice } from './media.mjs';
import { requestedShotSeconds } from './generation-plan.mjs';

const words = text => String(text || '').trim().split(/\s+/).filter(Boolean).length;
const sentence = text => String(text || '').trim().replace(/[.!?]\s*$/, '');
function getScene(project, id) {
  const scene = project.story.scenes.find(item => item.id === id);
  if (!scene) throw new Error(`Unknown scene ${id}`);
  return scene;
}

// These builders are the single source of truth for both the read-only audit and provider payloads.
export function buildImagePrompt(project, kind, id = 'main') {
  const scene = kind === 'anchor' ? null : getScene(project, id);
  const castDetails = kind === 'anchor' && project.story.schemaVersion === 3
    ? ` Character designs: ${project.story.cast.filter(actor => actor.id !== 'narrator').map(actor => `${actor.id}: ${sentence(actor.visualDescription)}`).join('; ')}.`
    : '';
  const anchorDescription = project.story.schemaVersion === 3
    ? sentence(project.story.visualBible.anchorDescription) : project.story.visualBible.anchorDescription;
  const prompt = kind === 'anchor'
    ? `${anchorDescription}.${castDetails} Show all recurring characters full body, side by side. Clear silhouettes and accessories for consistent reuse.`
    : scene.imagePrompt;
  const mustKeep = Array.isArray(project.story.visualBible?.mustKeep) && project.story.visualBible.mustKeep.length
    ? `\nMust keep consistent: ${project.story.visualBible.mustKeep.join(', ')}.` : '';
  const setting = project.story.visualBible?.setting ? `\nWorld: ${project.story.visualBible.setting}.` : '';
  const shotOpening = kind === 'image' && project.story.schemaVersion === 3
    ? `\nShot setting: ${sentence(scene.shot.setting)}. Framing: ${sentence(scene.shot.framing)}. Visible characters: ${scene.shot.characterIds.join(', ')}. Opening state: ${sentence(scene.shot.startState)}. Restrictions: ${scene.shot.negativeConstraints.join('; ')}.`
    : kind === 'image' && scene?.shot?.startState
      ? `\nOpening state: ${scene.shot.startState}. Keep the same blocking, bed side, window and light position as the previous shot unless the story marks a new space.`
      : '';
  return `${project.story.stylePrefix}\n${prompt}${setting}${shotOpening}${mustKeep}\nComposition aspect ratio ${project.config.artRatio}. No text or letters.`;
}

export function buildPackedVideoPrompt(project, sceneIds) {
  if (!sceneIds?.length) throw new Error('Packed video prompt needs at least one scene.');
  if (sceneIds.length === 1) return buildVideoPrompt(project, sceneIds[0]);
  let cursor = 0;
  const parts = sceneIds.map((id, index) => {
    const scene = getScene(project, id);
    const seconds = requestedShotSeconds(project, scene);
    const start = cursor; cursor += seconds;
    const cut = index === 0
      ? `Shot ${id} from ${start}s to ${cursor}s. Start from the provided first frame.`
      : `Cut at ${start}s to shot ${id}, from ${start}s to ${cursor}s.`;
    return `${cut} ${buildVideoPrompt(project, id)}`;
  });
  return [
    `Generate one ${cursor}s video that contains exactly ${sceneIds.length} shots in this order.`,
    'The shot list, order, cut points and durations are already decided. Do not add, drop, merge, reorder or invent shots.',
    'Keep each shot at its written duration. Do not stretch one shot to fill the whole clip.',
    parts.join('\n'),
  ].join('\n');
}

export function buildVideoPrompt(project, id) {
  const scene = getScene(project, id);
  const withAudio = Boolean(project.config.video?.generateAudio || project.config.voice?.engine === 'clip-audio');
  if (project.story.schemaVersion !== 3) {
    const shot = scene.shot || {};
    const directions = shot.visibleAction
      ? ` Start: ${shot.startState}. Main action: ${shot.visibleAction}. End: ${shot.endState}. Camera: ${shot.camera}.${shot.shotSize ? ` Shot size: ${shot.shotSize}.` : ''}${shot.cameraAngle ? ` Angle: ${shot.cameraAngle}.` : ''}${shot.screenDirection ? ` Screen direction: ${shot.screenDirection}.` : ''}${shot.blocking ? ` Blocking: ${shot.blocking}.` : ''}${shot.floorMarks ? ` Floor marks: ${shot.floorMarks}.` : ''} Keep visible: ${shot.viewerShouldNotice}. Required visible evidence: ${(shot.acceptance?.mustSee || []).join('; ')}. Reject if: ${(shot.acceptance?.rejectIf || []).join('; ')}. Keep: ${(project.story.visualBible?.mustKeep || []).join('; ')}.${project.story.visualBible?.setting ? ` World: ${project.story.visualBible.setting}.` : ''}`
      : '';
    return withAudio
      ? `${scene.motionPrompt}${directions} Include clear, warm narration reading: "${scene.chinese || scene.english}"`
      : `${scene.motionPrompt}${directions}`;
  }
  const shot = scene.shot;
  const actors = shot.characterIds.map(actorId => {
    const actor = project.story.cast.find(item => item.id === actorId);
    return `${actorId} (${sentence(actor.visualDescription)})`;
  }).join('; ');
  const shotDirections = `\nVisible subjects: ${actors}. One continuous shot in ${sentence(shot.setting)}. Start: ${sentence(shot.startState)}. Main action: ${sentence(shot.visibleAction)}. End: ${sentence(shot.endState)}. Framing: ${sentence(shot.framing)}. Camera: ${sentence(shot.camera)}. Performance: ${sentence(shot.performanceCue)}. Keep visible to the viewer: ${sentence(shot.viewerShouldNotice)}. Required visible evidence: ${shot.acceptance.mustSee.join('; ')}. Style and light: ${sentence(project.story.stylePrefix)}. Keep: ${(project.story.visualBible?.mustKeep || []).join('; ')}. Restrictions: ${shot.negativeConstraints.join('; ')}. Reject outputs where: ${shot.acceptance.rejectIf.join('; ')}. Do not invent extra cuts, subtitles, logos, watermarks or characters.`;
  const voiceStyle = project.story.cast.find(actor => actor.id === scene.speaker)?.voiceStyle;
  return withAudio
    ? `${scene.motionPrompt}${shotDirections} Include only ${scene.speaker} speaking in ${voiceStyle}: "${scene.english}"`
    : `${scene.motionPrompt}${shotDirections}`;
}

export function auditPrompts(project, only = null) {
  requireValid(project);
  const toddler = project.story.schemaVersion === 3;
  const selected = only ? project.story.scenes.filter(s => s.id === only) : project.story.scenes;
  if (!selected.length) throw new Error(`Unknown scene ${only}`);
  const timing = storyPlan(project);
  const blockers = [...timing.blockers];
  const warnings = [];
  if (toddler && project.config.video?.generateAudio)
    blockers.push('v3 uses separately reviewed narration; video.generateAudio=true may overwrite it with model-native audio. Disable native audio.');
  if (toddler && (!Array.isArray(project.story.visualBible?.mustKeep) || project.story.visualBible.mustKeep.length < 2))
    blockers.push('v3 visualBible.mustKeep needs at least two concrete identity/scene anchors');
  const anchorPrompt = buildImagePrompt(project, 'anchor');
  if (words(anchorPrompt) > 600) warnings.push('Anchor image prompt exceeds 600 words; simplify the visual bible');
  const [rw, rh] = project.config.artRatio.split(':').map(Number);
  const scenes = selected.map(scene => {
    const sceneBlockers = [];
    const sceneWarnings = [];
    const imagePrompt = buildImagePrompt(project, 'image', scene.id);
    const videoPrompt = buildVideoPrompt(project, scene.id);
    const image = current(project, 'image', scene.id);
    const audio = current(project, 'audio', scene.id);
    const actor = toddler ? project.story.cast.find(item => item.id === scene.speaker) : null;
    if (/\b\d+(?:\.\d+)?\s*(?:seconds?|secs?|s)\b/i.test(scene.motionPrompt))
      sceneBlockers.push('motionPrompt must not specify seconds: the measured narration and provider duration control the request');
    if (toddler && /(?:^|[.!?]\s+)(?:cut|switch)\s+to\s+/i.test(scene.motionPrompt))
      sceneBlockers.push('motionPrompt requests an internal cut, but this adapter generates one continuous shot per scene');
    for (const match of `${scene.imagePrompt} ${scene.motionPrompt}`.matchAll(/\b(?:aspect\s+ratio|vertical|portrait|horizontal|composition)\s*(\d{1,2})\s*:\s*(\d{1,2})|\b(\d{1,2})\s*:\s*(\d{1,2})\s+composition/gi)) {
      const left = match[1] || match[3]; const right = match[2] || match[4];
      const ratio = Number(left) / Number(right);
      if (Math.abs(ratio - rw / rh) / (rw / rh) > .04)
        sceneBlockers.push(`prompt requests ${left}:${right}, but artRatio is ${project.config.artRatio}`);
    }
    if (toddler) {
      if (/\b(?:locked|fixed|static)\b/i.test(scene.shot.camera) &&
          /(?:^|[.!?]\s+)(?:the\s+)?camera\s+(?:pans|tracks|orbits|zooms|tilts|pushes|pulls)\b/i.test(scene.motionPrompt))
        sceneWarnings.push('Freeform motionPrompt may contradict the locked camera; inspect and resolve manually');
      if (/(?:^|[.!?]\s+)(?:add|render|show|include)\s+(?:\w+\s+)?(?:subtitles?|captions?|on-screen text)\b/i.test(scene.motionPrompt))
        sceneWarnings.push('Freeform motionPrompt may request embedded text; subtitles belong to local compositing');
      if ((scene.motionPrompt.match(/\bthen\b/gi)?.length || 0) >= 2 && scene.shot.characterIds.length > 1)
        sceneWarnings.push('Multiple ordered motions and visible characters may overcrowd one generated shot; review setup/action/reaction pacing');
    }
    if (words(imagePrompt) > 600) sceneWarnings.push('Compiled image prompt exceeds 600 words; simplify it for Seedream');
    let firstFrame = { role: 'first_frame', current: Boolean(image), relativePath: image?.path || null };
    if (image && toddler) {
      const file = path.join(project.root, image.path);
      const stream = probe(file).streams.find(item => item.codec_type === 'video');
      if (!stream?.width || !stream?.height || Math.min(stream.width, stream.height) < 300)
        sceneBlockers.push('Current first-frame image must have both dimensions at least 300px');
      else if (Math.abs(stream.width / stream.height - rw / rh) / (rw / rh) > .08)
        sceneBlockers.push(`Current first-frame image ${stream.width}x${stream.height} differs from artRatio ${project.config.artRatio}; adaptive video may crop the story`);
      firstFrame = { ...firstFrame, width: stream?.width || null, height: stream?.height || null };
    }
    blockers.push(...sceneBlockers.map(issue => `${scene.id}: ${issue}`));
    warnings.push(...sceneWarnings.map(issue => `${scene.id}: ${issue}`));
    return {
      id: scene.id, imageModel: project.config.image.model, videoModel: videoModelForScene(project, scene.id),
      requestedVideoSeconds: timing.scenes.find(item => item.id === scene.id).requestedVideoSeconds,
      imagePrompt, videoPrompt,
      imageReference: { role: 'character_anchor', current: Boolean(current(project, 'anchor')), relativePath: current(project, 'anchor')?.path || null },
      firstFrame, imageSize: project.config.image.size, artRatio: project.config.artRatio, videoRatio: 'adaptive',
      videoResolution: project.config.video.resolution, generateAudio: Boolean(project.config.video.generateAudio || project.config.voice.engine === 'clip-audio'),
      speaker: scene.speaker || null, voice: resolveVoice(project, scene, project.config.voice.engine) || null,
      narrationCurrent: Boolean(audio), narrationPath: audio?.path || null,
      blockerCount: sceneBlockers.length, warnings: sceneWarnings,
    };
  });
  return {
    valid: blockers.length === 0, title: project.story.title, schemaVersion: project.story.schemaVersion,
    anchorPrompt, blockers, warnings, storyTiming: {
      plannedTotalSeconds: timing.plannedTotalSeconds, measuredTotalSeconds: timing.measuredTotalSeconds,
      allNarrationMeasured: timing.allNarrationMeasured,
    },
    readiness: {
      storyPromptReady: blockers.length === 0,
      paidImagesReady: blockers.length === 0 && timing.allNarrationMeasured && approved(project, 'story'),
      paidVideoReady: blockers.length === 0 && timing.allNarrationMeasured && approved(project, 'preview') &&
        selected.every(scene => Boolean(current(project, 'image', scene.id))),
    },
    scenes,
    note: 'Read-only compiled prompts, never image bytes, secrets or API requests. Structural conflicts can be caught; subject identity, physical plausibility, performance, irony and actual model compliance still require human approval.',
  };
}
