import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { current, recordAsset, sceneDuration, audioDuration, renderKey, run, probe, write, requireValid, digest, resolveBin, voicePresets, approved, qcAccepted, read } from './project.mjs';
import { spokenLanguage, spokenText, captionLanguage, voiceFitsLanguage } from './request-fit.mjs';
const ffmpeg = (args, options) => run(resolveBin('ffmpeg', 'FFMPEG'), ['-hide_banner', '-loglevel', 'error', '-y', ...args], options);
export function importAsset(project, kind, id, source) {
  if (!['anchor', 'image', 'audio', 'clip', 'music'].includes(kind)) throw new Error('kind must be anchor, image, audio, clip or music');
  if (kind !== 'anchor' && kind !== 'music' && !project.story.scenes.some(s => s.id === id)) throw new Error(`Unknown scene ${id}`);
  if (kind === 'image' && !current(project, 'anchor')) throw new Error('Register a current anchor before scene images.');
  if (kind === 'clip' && !current(project, 'image', id)) throw new Error('Register the current scene image before its clip.');
  source = path.resolve(source);
  const info = probe(source);
  const mediaType = ['audio', 'music'].includes(kind) ? 'audio' : 'video';
  if (!info.streams.some(s => s.codec_type === mediaType)) throw new Error(`Source has no ${mediaType} stream`);
  const folder = { anchor: 'anchors', image: 'images', audio: 'audio', clip: 'clips', music: 'audio' }[kind];
  const extension = ['anchor', 'image'].includes(kind) ? 'png' : kind === 'clip' ? 'mp4' : 'wav';
  const name = kind === 'anchor' ? 'character-anchor' : kind === 'music' ? 'music' : id;
  const file = path.join(project.root, 'assets', folder, `${name}.${extension}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = path.join(path.dirname(file), `.${name}.${process.pid}.${extension}`);
  const hasAudioStream = info.streams.some(s => s.codec_type === 'audio');
  const keepClipAudio = kind === 'clip' && hasAudioStream && (project.config.voice?.engine === 'clip-audio' || project.config.video?.generateAudio);
  try {
    if (['anchor', 'image'].includes(kind)) ffmpeg(['-i', source, '-frames:v', '1', temp]);
    else if (kind === 'clip') ffmpeg(['-i', source, '-map', '0:v:0', '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', temp]);
    else ffmpeg(['-i', source, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', temp]);
    if (['audio', 'clip', 'music'].includes(kind) && probe(temp).duration <= 0) throw new Error('Source duration must be positive');
    fs.renameSync(temp, file);
  } finally { fs.rmSync(temp, { force: true }); }
  if (kind !== 'music') recordAsset(project, kind, kind === 'anchor' ? 'main' : id, file, { source: 'import' });
  // When using native clip audio (e.g. Seedance / Doubao built-in English voiceover), automatically extract and register the clip's audio track!
  if (keepClipAudio) {
    importAsset(project, 'audio', id, source);
  }
  return file;
}
export function resolveVoice(project, scene, engine) {
  const preset = voicePresets[project.config.voice.preset || 'storyteller-warm'] || voicePresets['storyteller-warm'];
  const speakers = { ...(preset.speakers || {}), ...(project.config.voice.speakers || {}) };
  return scene.voice
    || (project.story.schemaVersion === 3 && project.story.cast?.find(actor => actor.id === scene.speaker)?.voice)
    || (scene.speaker && speakers[scene.speaker])
    || project.config.voice.name
    || (engine === 'edge-tts' ? preset.name : '');
}
export function narrate(project) {
  requireValid(project);
  if (!approved(project, 'story')) throw new Error('Approve the reviewed story before generating or importing narration.');
  const engine = project.config.voice.engine;
  const spoken = spokenLanguage(project);
  if (engine === 'clip-audio') {
    return { generated: [], engine: 'clip-audio', note: 'Using built-in voiceover from animated video clips (auto-extracted when clips are registered).' };
  }
  if (!['say', 'edge-tts'].includes(engine)) throw new Error('No TTS service configured. Select edge-tts (recommended free neural voice), clip-audio (built-in video voiceover), macOS say, or import audio per scene.');
  if (engine === 'say' && process.platform !== 'darwin') throw new Error('The say engine requires macOS. Use edge-tts or import audio from a voice connector.');
  const count = [];
  for (const scene of project.story.scenes) {
    if (current(project, 'audio', scene.id)) continue;
    const voiceName = resolveVoice(project, scene, engine);
    const line = spokenText(project, scene);
    if (!line.trim()) throw new Error(`${scene.id}: spoken line is missing for ${spoken}.`);
    if (engine === 'edge-tts' && !voiceFitsLanguage(voiceName, spoken))
      throw new Error(`${scene.id}: voice ${voiceName || '(missing)'} cannot read ${spoken} narration. Choose a matching voice or import audio.`);
    const dir = path.join(project.root, 'assets/audio');
    fs.mkdirSync(dir, { recursive: true });
    if (engine === 'edge-tts') {
      const target = path.join(dir, `${scene.id}.mp3`);
      const pct = Math.max(-50, Math.min(100, Math.round(((project.config.voice.rate - 145) / 145) * 100)));
      const rateFlag = `${pct >= 0 ? '+' : ''}${pct}%`;
      try {
        run(resolveBin('edge-tts', 'EDGE_TTS'), ['--voice', voiceName, `--rate=${rateFlag}`, '--text', line, '--write-media', target]);
        importAsset(project, 'audio', scene.id, target);
        count.push(scene.id);
      } finally { fs.rmSync(target, { force: true }); }
    } else {
      const target = path.join(dir, `${scene.id}.aiff`);
      const text = path.join(dir, `${scene.id}.txt`);
      fs.writeFileSync(text, line);
      const args = ['-r', project.config.voice.rate, '-f', text, '-o', target];
      if (voiceName) args.unshift('-v', voiceName);
      try { run('say', args); importAsset(project, 'audio', scene.id, target); count.push(scene.id); }
      finally { fs.rmSync(target, { force: true }); fs.rmSync(text, { force: true }); }
    }
  }
  return { generated: count, engine, note: engine === 'edge-tts' ? 'Free Edge neural voice; no paid TTS API key required.' : 'Local system voice; no paid TTS API request.' };
}
function timestamp(seconds, ass = false) {
  const units = ass ? 100 : 1000; let t = Math.round(seconds * units);
  const h = Math.floor(t / (3600 * units)); t %= 3600 * units;
  const m = Math.floor(t / (60 * units)); t %= 60 * units;
  const s = Math.floor(t / units); const f = t % units;
  return `${ass ? h : String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${ass ? '.' : ','}${String(f).padStart(ass ? 2 : 3, '0')}`;
}
const clean = text => String(text).replace(/[\\{}]/g, '').replace(/[\r\n]+/g, ' ');
function wrap(text, max, chinese = false) {
  text = clean(text);
  if (chinese) {
    const lines = []; let line = '';
    const noStart = /^[。，、！？；：”’》）】.,!?;:]$/;
    for (const ch of [...text]) {
      if (line.length >= max && !noStart.test(ch)) { lines.push(line); line = ch; }
      else line += ch;
    }
    if (line) lines.push(line);
    return lines.join('\\N');
  }
  const lines = ['']; for (const word of text.split(/\s+/)) { const last = lines.length - 1; if (lines[last].length + word.length + 1 > max && lines[last]) lines.push(word); else lines[last] += `${lines[last] ? ' ' : ''}${word}`; } return lines.join('\\N');
}
function resolveFontDir(project) {
  const custom = project.config.captions?.fontDir ? path.resolve(project.config.captions.fontDir) : null;
  if (custom && fs.existsSync(custom)) return custom;
  const bundled = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/fonts');
  if (fs.existsSync(bundled) && fs.readdirSync(bundled).some(f => /\.(ttf|otf|ttc)$/i.test(f))) return bundled;
  return null;
}
function assFilter(captionName, fontDir) {
  if (!fontDir) return `ass=${captionName}`;
  const escaped = fontDir.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
  return `ass=${captionName}:fontsdir='${escaped}'`;
}
function assHeader(width, height, captions, fullscreen = true) {
  const scale = width / 1080;
  if (fullscreen) {
    return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 2\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: English,${clean(captions.font)},${captions.englishSize * scale},&H00B8F3FF,&H00B8F3FF,&H00101B2B,&H80000000,-1,0,0,0,100,100,0.5,0,1,${5.5 * scale},${2.5 * scale},2,${56 * scale},${56 * scale},${Math.round(height * .165)},1\nStyle: Chinese,${clean(captions.font)},${captions.chineseSize * scale},&H00FFFFFF,&H00FFFFFF,&H00101B2B,&H80000000,-1,0,0,0,100,100,0.5,0,1,${4.5 * scale},${2.0 * scale},2,${56 * scale},${56 * scale},${Math.round(height * .11)},1\nStyle: CardTitle,${clean(captions.font)},${96 * scale},&H00B8F3FF,&H00B8F3FF,&H00101B2B,&H80000000,-1,0,0,0,100,100,1,0,1,${5.5 * scale},${2.5 * scale},5,${60 * scale},${60 * scale},0,1\nStyle: CardWords,${clean(captions.font)},${66 * scale},&H00FFFFFF,&H00FFFFFF,&H00101B2B,&H80000000,-1,0,0,0,100,100,1,0,1,${4.5 * scale},${2.2 * scale},5,${60 * scale},${60 * scale},0,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  }
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: ${width}\nPlayResY: ${height}\nWrapStyle: 2\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: English,${clean(captions.font)},${captions.englishSize * scale},&H00352F27,&H00352F27,&H00FFF8EF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,2,${40 * scale},${40 * scale},${height * .14},1\nStyle: Chinese,${clean(captions.font)},${captions.chineseSize * scale},&H006E6459,&H006E6459,&H00FFF8EF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,${40 * scale},${40 * scale},${height * .065},1\nStyle: CardTitle,${clean(captions.font)},${84 * scale},&H00352F27,&H00352F27,&H00FFF8EF,&H00000000,-1,0,0,0,100,100,0,0,1,0,0,5,${40 * scale},${40 * scale},0,1\nStyle: CardWords,${clean(captions.font)},${56 * scale},&H006E6459,&H006E6459,&H00FFF8EF,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,${40 * scale},${40 * scale},0,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
}
export function buildTimeline(project, mode) {
  requireValid(project);
  const seamMode = project.story.schemaVersion === 3;
  let position = 0;
  const transitions = [];
  const scenes = [];
  for (const [index, scene] of project.story.scenes.entries()) {
    const image = current(project, 'image', scene.id); const audio = current(project, 'audio', scene.id);
    if (!image || !audio) throw new Error(`${scene.id}: current image and narration are required. Register imported assets first.`);
    const clip = mode === 'final' ? current(project, 'clip', scene.id) : null;
    if (mode === 'final' && !clip) throw new Error(`${scene.id}: current animation clip required. Use preview or motion-book explicitly for still-image output.`);
    const duration = Math.ceil(sceneDuration(project, scene) * 30) / 30;
    const seam = index && seamMode ? (scene.shot.seamFromPrevious || { type: 'cut', durationSeconds: 0 }) : { type: 'cut', durationSeconds: 0 };
    const overlap = seam.type === 'cut' ? 0 : Math.round(seam.durationSeconds * 30) / 30;
    if (index && overlap >= Math.min(duration, scenes[index - 1].duration) - 1 / 30)
      throw new Error(`${scene.id}: transition overlap exceeds a usable scene duration`);
    const start = position - overlap;
    const speechStartSeconds = seamMode ? Number(scene.shot.speechStartSeconds || 0) : 0;
    const row = { id: scene.id, start, end: start + duration, duration, english: scene.english, chinese: scene.chinese, image: image.path, audio: audio.path, clip: clip?.path || null,
      ...(seamMode ? { incomingSeconds: overlap, speechStartSeconds, captionStart: start + overlap + speechStartSeconds, transitionFromPrevious: { type: seam.type, durationSeconds: overlap } } : {}) };
    if (index && seamMode) transitions.push({ from: scenes[index - 1].id, to: scene.id, type: seam.type, durationSeconds: overlap, start, end: start + overlap });
    position = row.end; scenes.push(row);
  }
  if (seamMode) {
    for (const [index, row] of scenes.entries()) {
      row.outgoingSeconds = index < scenes.length - 1 ? scenes[index + 1].incomingSeconds : 0;
      const spoken = audioDuration(project, project.story.scenes[index]);
      row.captionEnd = Math.min(row.end - row.outgoingSeconds, row.captionStart + spoken + .18);
      if (row.speechStartSeconds + row.incomingSeconds + row.outgoingSeconds > row.duration - spoken + 1 / 60)
        throw new Error(`${row.id}: transitions overlap narration; increase pauseSeconds or use a cut. Speech is never silently cropped.`);
    }
  }
  return { schemaVersion: 2, title: project.story.title, mode, fps: 30, totalDurationSeconds: position, outputRatio: project.config.outputRatio, scenes, ...(seamMode ? { transitions } : {}) };
}
export function render(project, mode = 'preview') {
  if (!['preview', 'final', 'motion-book'].includes(mode)) throw new Error('Unknown render mode');
  if (mode === 'final' && project.story.scenes.some(scene => !current(project, 'clip', scene.id)))
    throw new Error('animation clip required');
  if (mode === 'final' && project.config.reviewMode !== 'fast' &&
      (!approved(project, 'preview') || !project.story.scenes.every(scene => qcAccepted(project, scene.id))))
    throw new Error('Strict final render requires approved preview and current QC + human review for every clip. Run workflow.mjs qc --all, then review each scene.');
  const timeline = buildTimeline(project, mode); const key = renderKey(project, mode);
  const previous = project.state.outputs[mode];
  if (previous?.key === key && previous.digest === digest(path.join(project.root, previous.path))) return { ...previous, reused: true };
  const [rw, rh] = project.config.outputRatio.split(':').map(Number);
  if (!rw || !rh || rw / rh < .4 || rw / rh > 2.5) throw new Error('Invalid outputRatio');
  const width = mode === 'preview' ? 540 : 1080; const height = Math.round(width * rh / rw / 2) * 2;
  const fullscreen = (project.config.layout || 'fullscreen') === 'fullscreen';
  const burnIn = project.config.captions?.burnIn !== false;
  const artHeight = fullscreen ? height : Math.floor(height * .73 / 2) * 2;
  const output = path.join(project.root, 'outputs'); const work = path.join(output, '.render', `${mode}-${key.slice(0, 12)}`);
  fs.mkdirSync(work, { recursive: true });
  const segments = [];
  const fontDir = resolveFontDir(project);
  const poemCut = project.story.profile === 'classical-poem';
  const trBase = poemCut ? 0 : Math.max(0, Math.min(1, Number(project.config.transitionSeconds ?? 0.3)));
  const seamMode = project.story.schemaVersion === 3;
  for (const [sceneIndex, scene] of timeline.scenes.entries()) {
    const name = `${scene.id}.mp4`; const captionName = `${scene.id}.ass`;
    const header = assHeader(width, height, project.config.captions, fullscreen);
    const captionsWanted = captionLanguage(project);
    const captionEvents = [
      captionsWanted.includes('en') && scene.english ? `Dialogue: 0,0:00:00.00,${timestamp(scene.duration, true)},English,,0,0,0,,${wrap(scene.english, 22)}` : '',
      captionsWanted.includes('zh') && scene.chinese ? `Dialogue: 0,0:00:00.00,${timestamp(scene.duration, true)},Chinese,,0,0,0,,${wrap(scene.chinese, 15, true)}` : '',
    ].filter(Boolean).join('\n');
    fs.writeFileSync(path.join(work, captionName), `${header}${captionEvents}\n`);
    const visual = path.join(project.root, scene.clip || scene.image);
    const input = scene.clip ? ['-i', visual] : ['-loop', '1', '-framerate', '30', '-i', visual];
    const totalFrames = Math.max(30, Math.round(scene.duration * 30));
    const moveType = sceneIndex % 4;
    const motionExpr = moveType === 0
      ? `z='min(1+0.10*on/${totalFrames},1.10)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2'`
      : moveType === 1
        ? `z='max(1.10-0.10*on/${totalFrames},1.0)':x='iw/2-iw/zoom/2':y='ih/2-ih/zoom/2'`
        : moveType === 2
          ? `z='1.08':x='(iw-iw/zoom)*on/${totalFrames}':y='ih/2-ih/zoom/2'`
          : `z='1.08':x='(iw-iw/zoom)*(1-on/${totalFrames})':y='ih/2-ih/zoom/2'`;
    const zoom = mode === 'motion-book' ? `,zoompan=${motionExpr}:d=1:s=${width}x${artHeight}:fps=30` : '';
    const fit = fullscreen
      ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}${zoom},setsar=1,fps=30`
      : `scale=${width}:${artHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${artHeight}:(ow-iw)/2:(oh-ih)/2:color=0xfff8ef${zoom},pad=${width}:${height}:0:0:color=0xfff8ef,setsar=1,fps=30`;
    let pacing = `,tpad=stop_mode=clone:stop_duration=${scene.duration}`;
    if (scene.clip) {
      const clipDur = probe(visual).duration;
      if (clipDur > 0 && clipDur < scene.duration && scene.duration / clipDur <= 1.25) {
        pacing = `,setpts=${(scene.duration / clipDur).toFixed(4)}*PTS,tpad=stop_mode=clone:stop_duration=0.25`;
      }
    }
    const tr = Math.min(trBase, scene.duration / 4);
    const vFade = !seamMode && tr > 0 ? `,fade=t=in:st=0:d=${tr.toFixed(2)},fade=t=out:st=${Math.max(0, scene.duration - tr).toFixed(2)}:d=${tr.toFixed(2)}` : '';
    const aFade = !seamMode && tr > 0 ? `,afade=t=in:st=0:d=0.05,afade=t=out:st=${Math.max(0, scene.duration - 0.08).toFixed(2)}:d=0.08` : '';
    const subVignette = fullscreen && burnIn
      ? `,drawbox=x=0:y=ih*0.66:w=iw:h=ih*0.34:color=black@0.12:t=fill,drawbox=x=0:y=ih*0.76:w=iw:h=ih*0.24:color=black@0.14:t=fill,drawbox=x=0:y=ih*0.86:w=iw:h=ih*0.14:color=black@0.14:t=fill`
      : '';
    const subFilter = burnIn && !seamMode ? `${subVignette},${assFilter(captionName, fontDir)}` : '';
    const vf = `${fit}${pacing}${subFilter}${vFade}`;
    const delay = seamMode ? scene.incomingSeconds + scene.speechStartSeconds : 0;
    const audioDelay = delay > 0 ? `,adelay=delays=${Math.round(delay * 1000)}:all=1` : '';
    const target = path.join(work, name);
    ffmpeg([...input, '-i', path.join(project.root, scene.audio), '-vf', vf, '-af', `loudnorm=I=-18:TP=-2:LRA=7${audioDelay},apad,atrim=duration=${scene.duration}${aFade}`, '-map', '0:v:0', '-map', '1:a:0', '-t', scene.duration, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', mode === 'preview' ? '26' : '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', target], { cwd: work });
    segments.push(name);
  }
  let extraDuration = 0;
  if (project.config.endingCard && Array.isArray(project.story.focusWords) && project.story.focusWords.length) {
    const cardDuration = 3.5;
    const cardAss = 'ending-card.ass';
    const cardMp4 = 'ending-card.mp4';
    const header = assHeader(width, height, project.config.captions, fullscreen);
    const words = project.story.focusWords.map(w => clean(w)).join('  ·  ');
    const titleY = Math.round(height * 0.42);
    const wordsY = Math.round(height * 0.54);
    const cx = Math.round(width / 2);
    fs.writeFileSync(path.join(work, cardAss), `${header}Dialogue: 0,0:00:00.00,${timestamp(cardDuration, true)},CardTitle,,0,0,0,,{\\pos(${cx},${titleY})}Today's Words\nDialogue: 0,0:00:00.00,${timestamp(cardDuration, true)},CardWords,,0,0,0,,{\\pos(${cx},${wordsY})}${wrap(words, 24)}\n`);
    const vFade = trBase > 0 ? `,fade=t=in:st=0:d=${trBase.toFixed(2)},fade=t=out:st=${(cardDuration - trBase).toFixed(2)}:d=${trBase.toFixed(2)}` : '';
    const lastImg = path.join(project.root, timeline.scenes[timeline.scenes.length - 1].image);
    const bgInput = fullscreen ? ['-loop', '1', '-framerate', '30', '-i', lastImg] : ['-f', 'lavfi', '-i', `color=c=0xfff8ef:s=${width}x${height}:r=30:d=${cardDuration}`];
    const bgFilter = fullscreen ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},gblur=sigma=22,eq=brightness=-0.16,setsar=1,fps=30,` : '';
    ffmpeg([...bgInput, '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo:d=${cardDuration}`, '-vf', `${bgFilter}${assFilter(cardAss, fontDir)}${vFade}`, '-t', cardDuration, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', mode === 'preview' ? '26' : '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', path.join(work, cardMp4)], { cwd: work });
    segments.push(cardMp4);
    extraDuration = cardDuration;
  }
  const expectedTotal = timeline.totalDurationSeconds + extraDuration;
  fs.writeFileSync(path.join(work, 'segments.txt'), segments.map(s => `file '${s}'`).join('\n'));
  const joined = path.join(work, 'joined.mp4');
  const hasOverlap = seamMode && timeline.transitions.some(seam => seam.durationSeconds > 0);
  if (!seamMode || (!hasOverlap && !burnIn)) {
    ffmpeg(['-f', 'concat', '-safe', '1', '-i', 'segments.txt', '-c', 'copy', '-movflags', '+faststart', joined], { cwd: work });
  } else {
    const durations = [...timeline.scenes.map(s => s.duration), ...(extraDuration ? [extraDuration] : [])];
    const graph = [];
    for (let i = 0; i < segments.length; i++) {
      graph.push(`[${i}:v]fps=30,format=yuv420p,settb=AVTB,trim=duration=${durations[i]},setpts=PTS-STARTPTS[v${i}]`);
      graph.push(`[${i}:a]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${durations[i]},asetpts=PTS-STARTPTS[a${i}]`);
    }
    let videoLabel = 'v0'; let audioLabel = 'a0'; let length = durations[0];
    for (let i = 1; i < segments.length; i++) {
      const overlap = i < timeline.scenes.length ? timeline.scenes[i].incomingSeconds : 0;
      const nextVideo = `vjoin${i}`; const nextAudio = `ajoin${i}`;
      if (overlap) {
        const type = { crossfade: 'fade', fadeblack: 'fadeblack', wipeleft: 'wipeleft', wiperight: 'wiperight' }[timeline.transitions[i - 1].type];
        graph.push(`[${videoLabel}][v${i}]xfade=transition=${type}:duration=${overlap.toFixed(6)}:offset=${(length - overlap).toFixed(6)}[${nextVideo}]`);
        graph.push(`[${audioLabel}][a${i}]acrossfade=d=${overlap.toFixed(6)}:c1=tri:c2=tri[${nextAudio}]`);
      } else {
        graph.push(`[${videoLabel}][${audioLabel}][v${i}][a${i}]concat=n=2:v=1:a=1[${nextVideo}][${nextAudio}]`);
      }
      videoLabel = nextVideo; audioLabel = nextAudio;
      length += durations[i] - overlap;
    }
    if (burnIn) {
      const captionAss = 'full-timeline.ass';
      const captionsWanted = captionLanguage(project);
      const events = timeline.scenes.map(s => [
        captionsWanted.includes('en') && s.english ? `Dialogue: 0,${timestamp(s.captionStart, true)},${timestamp(s.captionEnd, true)},English,,0,0,0,,${wrap(s.english, 22)}` : '',
        captionsWanted.includes('zh') && s.chinese ? `Dialogue: 0,${timestamp(s.captionStart, true)},${timestamp(s.captionEnd, true)},Chinese,,0,0,0,,${wrap(s.chinese, 15, true)}` : '',
      ].filter(Boolean).join('\n')).join('\n');
      fs.writeFileSync(path.join(work, captionAss), `${assHeader(width, height, project.config.captions, fullscreen)}${events}`);
      const vignette = fullscreen ? ',drawbox=x=0:y=ih*0.66:w=iw:h=ih*0.34:color=black@0.12:t=fill' : '';
      graph.push(`[${videoLabel}]${vignette ? vignette.slice(1) + ',' : ''}${assFilter(captionAss, fontDir)}[vfinal]`);
      videoLabel = 'vfinal';
    }
    ffmpeg([...segments.flatMap(s => ['-i', s]), '-filter_complex', graph.join(';'),
      '-map', `[${videoLabel}]`, '-map', `[${audioLabel}]`, '-t', expectedTotal,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', mode === 'preview' ? '26' : '20',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', joined], { cwd: work });
  }
  const target = path.join(output, `${mode}.mp4`); const temporary = path.join(work, 'finished.mp4');
  const music = path.join(project.root, 'assets/audio/music.wav');
  if (fs.existsSync(music)) {
    const mix = seamMode && project.config.audioMix?.duckMusic
      ? `[1:a]volume=${project.config.audioMix.musicGain}[bg];[bg][0:a]sidechaincompress=threshold=0.035:ratio=5:attack=80:release=400[duck];[0:a][duck]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]`
      : `[1:a]volume=${seamMode ? project.config.audioMix?.musicGain ?? .12 : .12}[bg];[0:a][bg]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[a]`;
    ffmpeg(['-i', joined, '-stream_loop', '-1', '-i', music, '-filter_complex', mix, '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-t', expectedTotal, '-movflags', '+faststart', temporary]);
  } else fs.copyFileSync(joined, temporary);
  const info = probe(temporary);
  if (!info.streams.some(s => s.codec_type === 'video') || !info.streams.some(s => s.codec_type === 'audio') || Math.abs(info.duration - expectedTotal) > .35) throw new Error('Rendered output did not pass stream/duration verification');
  fs.renameSync(temporary, target);
  // Generate a ready-to-upload cover image from Scene 1 + story title.
  const coverTarget = path.join(output, 'cover.png');
  const coverAss = 'cover.ass';
  fs.writeFileSync(path.join(work, coverAss), `${assHeader(width, height, project.config.captions, fullscreen)}Dialogue: 0,0:00:00.00,0:00:01.00,English,,0,0,0,,${wrap(project.story.title, 26)}\n`);
  const coverFit = fullscreen
    ? `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},setsar=1,${assFilter(coverAss, fontDir)}`
    : `scale=${width}:${artHeight}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${artHeight}:(ow-iw)/2:(oh-ih)/2:color=0xfff8ef,pad=${width}:${height}:0:0:color=0xfff8ef,setsar=1,${assFilter(coverAss, fontDir)}`;
  ffmpeg(['-i', path.join(project.root, timeline.scenes[0].image), '-vf', coverFit, '-frames:v', '1', coverTarget], { cwd: work });
  const captionsWanted = captionLanguage(project);
  const languages = [
    ...(captionsWanted.includes('en') ? ['en'] : []),
    ...(captionsWanted.includes('zh') ? ['zh'] : []),
    ...(captionsWanted.includes('en') && captionsWanted.includes('zh') ? ['bilingual'] : []),
  ];
  for (const language of languages) {
    const contents = timeline.scenes.map((s, index) => `${index + 1}\n${timestamp(s.captionStart ?? s.start)} --> ${timestamp(s.captionEnd ?? s.end)}\n${language === 'en' ? s.english : language === 'zh' ? s.chinese : `${s.english}\n${s.chinese}`}\n`).join('\n');
    fs.writeFileSync(path.join(output, `${mode}.${language}.srt`), contents);
  }
  write(path.join(output, `${mode}.timeline.json`), { ...timeline, totalDurationSeconds: expectedTotal, endingCard: extraDuration > 0 });
  const segmentsDir = path.join(output, `${mode}-segments`);
  fs.mkdirSync(segmentsDir, { recursive: true });
  for (const seg of segments) fs.copyFileSync(path.join(work, seg), path.join(segmentsDir, seg));
  const result = { key, digest: digest(target), path: path.relative(project.root, target), segmentsDir: path.relative(project.root, segmentsDir), cover: path.relative(project.root, coverTarget), totalDurationSeconds: expectedTotal, createdAt: new Date().toISOString(), width, height, verified: true };
  project.state.outputs[mode] = result; project.save();
  write(path.join(output, 'delivery-report.json'), { output: result, mode, generatedVideo: mode === 'final', sceneCount: timeline.scenes.length, requests: project.state.requests.map(({ kind, scene, status, usage }) => ({ kind, scene, status, usage })), cost: 'Currency cost is unknown; use provider billing. Request limits are not a currency budget.' });
  const brief = read(path.join(project.root, 'brief.json'), {}).creativeBrief;
  write(path.join(output, 'publish-package.json'), {
    title: project.story.title,
    deliveryMode: brief?.deliveryMode || (project.story.schemaVersion === 3 ? 'caregiver-reference' : 'family-picturebook'),
    cover: path.relative(project.root, coverTarget),
    coverRationale: 'Cover currently uses the first scene still plus the story title and must be reviewed before publishing.',
    firstShot: project.story.scenes[0]?.id || null,
    captionSafeNote: 'Captions sit in the lower band; confirm they do not hide the key action.',
    aiAssistanceDisclosure: 'This film was planned and assembled with AI-assisted image or video generation and needs human review before publishing.',
    platformPackaging: brief?.deliveryMode === 'platform-short',
    note: brief?.deliveryMode === 'caregiver-reference' || project.story.schemaVersion === 3
      ? 'Toddler caregiver-reference delivery is not auto-packaged as a platform short.'
      : 'No algorithm or viral-performance claim is made.',
  });
  fs.rmSync(work, { recursive: true, force: true });
  return result;
}
