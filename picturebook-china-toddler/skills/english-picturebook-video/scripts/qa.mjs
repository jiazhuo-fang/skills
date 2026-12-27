import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { current, probe, sceneDuration, write, requireValid, resolveBin, qcAccepted, digest, renderKey, inside } from './project.mjs';

const ffmpeg = resolveBin('ffmpeg', 'FFMPEG');
function runMedia(args) {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-y', ...args], { encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`QC ffmpeg failed: ${result.error?.message || result.stderr?.slice(-1000)}`);
  return result.stderr || '';
}
function relative(project, file) { return path.relative(project.root, file); }

function summary(project) {
  const report = {
    schemaVersion: 1,
    title: project.story.title,
    note: 'Local checks and 320px thumbnails are diagnostic only. A human must watch every shot, inspect the visual joke, listen to each role and record a reasoned decision. No images are embedded in this report.',
    scenes: project.story.scenes.map(scene => {
      const record = project.state.qc?.[scene.id];
      return {
        id: scene.id, speaker: scene.speaker || null, voiceRole: project.story.cast?.find(actor => actor.id === scene.speaker)?.voiceRole || null,
        viewerShouldNotice: scene.shot?.viewerShouldNotice || null,
        mustSee: scene.shot?.acceptance?.mustSee || [],
        rejectIf: scene.shot?.acceptance?.rejectIf || [],
        technicalPass: record?.technicalPass ?? null,
        warnings: record?.warnings || [],
        thumbnails: record?.thumbnails || null,
        review: record?.review || null,
        accepted: qcAccepted(project, scene.id),
      };
    }),
  };
  report.readyForFinal = report.scenes.every(scene => scene.accepted);
  const final = project.state.qcFinal;
  const output = project.state.outputs.final;
  if (final) {
    const accepted = Boolean(output && final.digest === output.digest && final.key === output.key && final.review?.decision === 'pass' &&
      output.key === renderKey(project, 'final') && digest(inside(project.root, output.path)) === output.digest);
    report.final = { technicalPass: final.technicalPass, warnings: final.warnings, seamThumbnails: final.seamThumbnails, review: final.review || null, accepted };
    report.readyForDelivery = report.readyForFinal && accepted;
  } else report.readyForDelivery = false;
  write(path.join(project.root, 'outputs/qa-report.json'), report);
  return report;
}

export function assessScene(project, id) {
  requireValid(project);
  const scene = project.story.scenes.find(item => item.id === id);
  if (!scene) throw new Error(`Unknown scene ${id}`);
  const image = current(project, 'image', id); const clip = current(project, 'clip', id); const audio = current(project, 'audio', id);
  if (!image || !clip || !audio) throw new Error(`${id}: current image, clip and separate approved narration are required for video QC`);
  const file = path.join(project.root, clip.path);
  const info = probe(file);
  const video = info.streams.find(stream => stream.codec_type === 'video');
  const warnings = [];
  const technicalPass = Boolean(video && info.duration > 0 && video.width > 0 && video.height > 0 && probe(path.join(project.root, audio.path)).streams.some(stream => stream.codec_type === 'audio'));
  if (!technicalPass) throw new Error(`${id}: clip or narration has missing/invalid streams`);
  const actualRatio = video.width / video.height;
  const [rw, rh] = project.config.artRatio.split(':').map(Number);
  if (Math.abs(actualRatio - rw / rh) / (rw / rh) > .08) warnings.push('Clip aspect ratio differs from artwork; inspect cropping and characters.');
  if (info.duration < sceneDuration(project, scene) * .75) warnings.push('Clip is much shorter than narration timing; inspect the held last frame.');
  const thumbsDir = path.join(project.root, 'outputs/qc-thumbs');
  fs.mkdirSync(thumbsDir, { recursive: true });
  const thumbnails = {};
  for (const [label, time] of [['first', 0], ['middle', info.duration / 2], ['last', Math.max(0, info.duration - .12)]]) {
    const target = path.join(thumbsDir, `${id}-${label}.jpg`);
    runMedia(['-loglevel', 'error', '-ss', time.toFixed(3), '-i', file, '-vf', 'scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2', '-frames:v', '1', '-q:v', '6', target]);
    thumbnails[label] = relative(project, target);
  }
  const scan = runMedia(['-nostats', '-loglevel', 'info', '-i', file,
    '-vf', 'blackdetect=d=0.25:pix_th=0.10,freezedetect=n=-50dB:d=1.5',
    '-an', '-f', 'null', '-']);
  const blackIntervals = [...scan.matchAll(/black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g)]
    .map(match => ({ start: Number(match[1]), end: Number(match[2]) }));
  const freezeStarts = [...scan.matchAll(/freeze_start:\s*([0-9.]+)/g)].map(match => Number(match[1]));
  if (blackIntervals.length) warnings.push(`${blackIntervals.length} black interval(s) flagged; verify whether any are intentional.`);
  if (freezeStarts.length) warnings.push(`${freezeStarts.length} freeze interval(s) flagged; a planned hold is not necessarily a failure.`);
  if (scene.shot?.chainPreviousLastFrame === true) {
    const previous = project.story.scenes[project.story.scenes.findIndex(item => item.id === id) - 1];
    const chained = previous ? path.join(project.root, 'assets/last-frames', `${previous.id}.png`) : null;
    if (!chained || !fs.existsSync(chained)) warnings.push('Last-frame chaining was requested, but the previous last frame is missing.');
    else {
      const chainedThumb = path.join(thumbsDir, `${id}-chained-first.jpg`);
      const stillThumb = path.join(thumbsDir, `${id}-approved-still.jpg`);
      runMedia(['-loglevel', 'error', '-i', chained, '-vf', 'scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2', '-frames:v', '1', '-q:v', '6', chainedThumb]);
      runMedia(['-loglevel', 'error', '-i', path.join(project.root, image.path), '-vf', 'scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2', '-frames:v', '1', '-q:v', '6', stillThumb]);
      thumbnails.chainedFirst = relative(project, chainedThumb);
      thumbnails.approvedStill = relative(project, stillThumb);
      warnings.push('Last-frame chaining replaced the submitted first frame; compare the chained frame with the approved still before accepting.');
    }
  }
  project.state.qc ||= {};
  const previous = project.state.qc[id];
  const sameInputs = previous?.clipDigest === clip.digest && previous?.imageDigest === image.digest && previous?.audioDigest === audio.digest;
  project.state.qc[id] = {
    clipDigest: clip.digest, imageDigest: image.digest, audioDigest: audio.digest,
    technicalPass, duration: info.duration, width: video.width, height: video.height,
    blackIntervals, freezeStarts, warnings, thumbnails,
    ...(sameInputs && previous.review ? { review: previous.review } : {}),
  };
  project.save();
  return summary(project);
}

export function reviewScene(project, id, decision, note) {
  if (!['pass', 'fail'].includes(decision) || typeof note !== 'string' || note.trim().length < 10)
    throw new Error('Review requires --decision pass|fail and a specific --note of at least 10 characters');
  const record = project.state.qc?.[id];
  if (!record?.technicalPass || record.clipDigest !== current(project, 'clip', id)?.digest ||
      record.imageDigest !== current(project, 'image', id)?.digest || record.audioDigest !== current(project, 'audio', id)?.digest)
    throw new Error(`${id}: run QC against current image, clip and narration before human review`);
  if (decision === 'pass' && /motion is small|no animation|seam jump|missing moon|teleport|动作很小|没有动画|接缝跳跃/i.test(note))
    throw new Error('A pass note cannot describe a failed shot. Record fail or replace the clip.');
  record.review = { decision, note: note.trim(), reviewedAt: new Date().toISOString() };
  project.save();
  return summary(project);
}

export function assessAll(project) {
  requireValid(project);
  for (const scene of project.story.scenes) if (current(project, 'clip', scene.id)) assessScene(project, scene.id);
  return summary(project);
}

export function assessFinal(project) {
  requireValid(project);
  const output = project.state.outputs.final;
  if (!output || output.key !== renderKey(project, 'final') || digest(inside(project.root, output.path)) !== output.digest)
    throw new Error('Render a current final video before running final QC');
  const file = inside(project.root, output.path);
  const info = probe(file);
  const timelinePath = path.join(project.root, 'outputs/final.timeline.json');
  if (!fs.existsSync(timelinePath)) throw new Error('Final timeline is missing');
  const timeline = JSON.parse(fs.readFileSync(timelinePath, 'utf8'));
  let technicalPass = info.streams.some(stream => stream.codec_type === 'video') &&
    info.streams.some(stream => stream.codec_type === 'audio') &&
    Math.abs(info.duration - timeline.totalDurationSeconds) < .35;
  if (!technicalPass) throw new Error('Final video streams or duration do not match the timeline');
  const warnings = [];
  const scan = runMedia(['-nostats', '-loglevel', 'info', '-i', file, '-vf', 'blackdetect=d=0.08:pix_th=0.12', '-an', '-f', 'null', '-']);
  const blackIntervals = [...scan.matchAll(/black_start:([0-9.]+)\s+black_end:([0-9.]+)\s+black_duration:([0-9.]+)/g)]
    .map(match => ({ start: Number(match[1]), end: Number(match[2]), duration: Number(match[3]) }));
  const interiorBlack = blackIntervals.filter(item => item.start > 0.2 && item.end < info.duration - 0.2);
  if (project.story.profile === 'classical-poem' && interiorBlack.length) {
    technicalPass = false;
    warnings.push(`Poem film has ${interiorBlack.length} interior black interval(s); same-space seams must not fade through black.`);
  }
  const seamThumbnails = [];
  const dir = path.join(project.root, 'outputs/qc-thumbs');
  fs.mkdirSync(dir, { recursive: true });
  for (const [index, scene] of timeline.scenes.slice(1).entries()) {
    const transition = timeline.transitions?.[index];
    const duration = transition?.durationSeconds || 0;
    const seam = { from: timeline.scenes[index].id, to: scene.id, type: transition?.type || 'cut', durationSeconds: duration, before: '', after: '' };
    for (const side of duration ? ['before', 'middle', 'after'] : ['before', 'after']) {
      const offset = side === 'before' ? -0.2 : side === 'middle' ? duration / 2 : duration + 0.2;
      const time = Math.max(0, Math.min(info.duration - .04, scene.start + offset));
      const target = path.join(dir, `final-seam-${seam.from}-${seam.to}-${side}.jpg`);
      runMedia(['-loglevel', 'error', '-ss', time.toFixed(3), '-i', file, '-vf', 'scale=320:320:force_original_aspect_ratio=decrease:force_divisible_by=2', '-frames:v', '1', '-q:v', '6', target]);
      seam[side] = relative(project, target);
    }
    seamThumbnails.push(seam);
  }
  for (const lang of ['en', 'zh', 'bilingual']) {
    if (!fs.existsSync(path.join(project.root, `outputs/final.${lang}.srt`))) warnings.push(`Missing final.${lang}.srt`);
  }
  const previous = project.state.qcFinal;
  project.state.qcFinal = {
    digest: output.digest, key: output.key, technicalPass, duration: info.duration, seamThumbnails, warnings, blackIntervals,
    ...(previous?.digest === output.digest && previous.key === output.key && previous.review ? { review: previous.review } : {}),
  };
  project.save();
  return summary(project);
}

export function reviewFinal(project, decision, note) {
  if (!['pass', 'fail'].includes(decision) || typeof note !== 'string' || note.trim().length < 10)
    throw new Error('Final review requires --decision pass|fail and a specific --note of at least 10 characters');
  const output = project.state.outputs.final;
  if (!project.state.qcFinal?.technicalPass || !output || project.state.qcFinal.digest !== output.digest ||
      project.state.qcFinal.key !== output.key ||
      output.key !== renderKey(project, 'final') || digest(inside(project.root, output.path)) !== output.digest)
    throw new Error('Run final QC against the current rendered output before reviewing it');
  if (decision === 'pass' && /seam jump|teleport|fade through black|接缝跳跃|黑场/i.test(note))
    throw new Error('A final pass note cannot describe a failed seam. Record fail or reassemble after continuity is fixed.');
  project.state.qcFinal.review = { decision, note: note.trim(), reviewedAt: new Date().toISOString() };
  project.save();
  return summary(project);
}
