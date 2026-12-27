#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openProject, write, read, run, merge, defaults, lock, validate, requireValid, current, approved, storyKey, status, renderKey, resolveBin, pilotSceneId, qcAccepted, storyPlan } from './project.mjs';
import { importAsset, narrate, render } from './media.mjs';
import { assessScene, assessAll, reviewScene, assessFinal, reviewFinal } from './qa.mjs';
import { auditPrompts } from './prompt-contract.mjs';
import { loadEnv, authorize, plan, generateImage, generateImagesBatch, resumeVideos, poll, listChannels, resolveChannelId, channelIsAutomatic } from './provider.mjs';
import { setupFfmpeg } from './setup-ffmpeg.mjs';
import { inferCreativeBrief } from './creative-brief.mjs';
import { briefConfirmed, requestFit, spokenLanguage } from './request-fit.mjs';
import { missingRequirements } from './creative-brief.mjs';
import { buildStoryReview, confirmReview, currentReviewConfirmation, currentStoryReview, currentStoryReviewDelivery } from './story-review.mjs';
import { generationPlan } from './generation-plan.mjs';
import { redact, secretsFileStatus } from './secrets.mjs';
import { getAdapter } from './providers/registry.mjs';
function parse(args) {
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    if (!args[i].startsWith('--')) throw new Error(`Unexpected argument ${args[i]}`);
    const name = args[i].slice(2);
    flags[name] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
  }
  return flags;
}
function checkSettings(config) {
  for (const key of ['artRatio', 'outputRatio']) if (!/^\d{1,2}:\d{1,2}$/.test(config[key]) || config[key].split(':').map(Number).some(n => n <= 0)) throw new Error(`Invalid ${key}`);
  if (!['strict', 'fast'].includes(config.reviewMode || 'strict')) throw new Error('reviewMode must be strict or fast');
  if (!['fullscreen', 'storybook-card'].includes(config.layout || 'fullscreen')) throw new Error('layout must be fullscreen or storybook-card');
  if (!['import', 'say', 'edge-tts', 'clip-audio'].includes(config.voice.engine)) throw new Error('voice.engine must be import, say, edge-tts or clip-audio');
  if (!Number.isFinite(config.voice.rate) || config.voice.rate < 60 || config.voice.rate > 300) throw new Error('voice.rate must be 60–300 words per minute');
  if (config.image?.maxConcurrent !== undefined && (!Number.isInteger(config.image.maxConcurrent) || config.image.maxConcurrent < 1 || config.image.maxConcurrent > 4)) throw new Error('image.maxConcurrent must be 1–4');
  if (!Number.isInteger(config.video.maxConcurrent) || config.video.maxConcurrent < 1 || config.video.maxConcurrent > 4) throw new Error('video.maxConcurrent must be 1–4');
  if (!Number.isFinite(config.pauseSeconds) || config.pauseSeconds < 0 || config.pauseSeconds > 5) throw new Error('pauseSeconds must be 0–5');
  if (!Number.isFinite(config.minSceneSeconds) || config.minSceneSeconds < 1 || config.minSceneSeconds > 30) throw new Error('minSceneSeconds must be 1–30');
  if (config.transitionSeconds !== undefined && (!Number.isFinite(config.transitionSeconds) || config.transitionSeconds < 0 || config.transitionSeconds > 1.5)) throw new Error('transitionSeconds must be 0–1.5');
  if (config.audioMix && (typeof config.audioMix.duckMusic !== 'boolean' || !Number.isFinite(config.audioMix.musicGain) || config.audioMix.musicGain < 0 || config.audioMix.musicGain > .5)) throw new Error('audioMix needs duckMusic boolean and musicGain 0–0.5');
  for (const key of ['englishSize', 'chineseSize']) if (!Number.isFinite(config.captions[key]) || config.captions[key] < 12 || config.captions[key] > 100) throw new Error(`Invalid caption ${key}`);
}
export function approve(project, stage, options = {}) {
  requireValid(project);
  if (options.confirm !== true) {
    throw new Error('approve requires --confirm after the user has confirmed the current review, preview or clip.');
  }
  if (['story', 'story-and-anchor', 'story-review'].includes(stage) && !currentStoryReview(project)) {
    throw new Error('Generate and present the story review before approving. Run workflow.mjs review, then wait for the user to confirm or request edits.');
  }
  if (['story', 'story-and-anchor', 'story-review'].includes(stage) && !currentStoryReviewDelivery(project)) {
    throw new Error('Deliver the story review canvas before approving. Run workflow.mjs review, present the canvas, and wait for the user.');
  }
  if (['story', 'story-and-anchor', 'story-review'].includes(stage) && !currentReviewConfirmation(project)) {
    throw new Error('Record the user\'s confirmation with confirm-review --user-note before approving. Do not approve on the user\'s behalf.');
  }
  if (['story', 'story-and-anchor'].includes(stage) && project.state.approvals['story-review'] !== storyKey(project)) {
    throw new Error('Record story-review confirmation before approving the story. After the user accepts the canvas, run approve --stage story-review --confirm.');
  }
  if (['story', 'story-and-anchor', 'story-review'].includes(stage)) {
    if (!briefConfirmed(project)) throw new Error('Confirm the creative brief before approving the story review.');
    const fit = requestFit(project);
    if (!fit.valid) throw new Error(`Story does not fit the confirmed request:\n${fit.blockers.join('\n')}`);
  }
  if (['story', 'story-and-anchor'].includes(stage)) {
    if (project.story.schemaVersion === 3) {
      const report = storyPlan(project);
      if (report.blockers.length) throw new Error(`Story timing/production preflight failed:\n${report.blockers.join('\n')}`);
    }
    const prompts = auditPrompts(project);
    if (prompts.blockers.length) throw new Error(`Story prompt preflight failed:\n${prompts.blockers.join('\n')}`);
  }
  if (stage === 'story-and-anchor') {
    const anchorDigest = current(project, 'anchor')?.digest;
    if (!anchorDigest) throw new Error('Current anchor is missing');
    project.state.approvals.story = storyKey(project);
    project.state.approvals.anchor = anchorDigest;
    project.save();
    return { approved: ['story', 'anchor'] };
  }
  let key;
  if (stage === 'story') key = storyKey(project);
  else if (stage === 'anchor') { key = current(project, 'anchor')?.digest; if (!key) throw new Error('Current anchor is missing'); }
  else if (stage === 'preview') {
    const output = project.state.outputs.preview;
    if (!output || output.key !== renderKey(project, 'preview') || !fs.existsSync(path.join(project.root, output.path))) throw new Error('Render and review a current preview first');
    key = output.key;
  } else if (stage === 'pilot') {
    const id = pilotSceneId(project); key = current(project, 'clip', id)?.digest;
    if (!key) throw new Error(`Current pilot clip ${id} is missing`);
    if (project.config.reviewMode !== 'fast' && !qcAccepted(project, id)) throw new Error(`Pilot scene ${id} needs a current QC pass and human review before approval`);
  }
  else if (stage === 'story-review') {
    if (!currentStoryReview(project)) throw new Error('Generate a current story review before recording confirmation');
    key = storyKey(project);
  }
  else throw new Error('stage must be story-review, story, anchor, story-and-anchor, preview or pilot');
  project.state.approvals[stage] = key; project.save(); return { approved: stage };
}
function doctor(project) {
  const checks = {};
  for (const [name, executable] of [['ffmpeg', resolveBin('ffmpeg', 'FFMPEG')], ['ffprobe', resolveBin('ffprobe', 'FFPROBE')]]) {
    try { checks[name] = run(executable, ['-version']).split('\n')[0]; } catch { checks[name] = 'missing'; }
  }
  try { checks.subtitles = /\bass\s+V->V/.test(run(resolveBin('ffmpeg', 'FFMPEG'), ['-hide_banner', '-filters'])); } catch { checks.subtitles = false; }
  if (project.config.voice.engine === 'edge-tts') {
    try { run(resolveBin('edge-tts', 'EDGE_TTS'), ['--version']); checks.voice = `edge-tts ready (preset: ${project.config.voice.preset || 'storyteller-warm'})`; }
    catch { checks.voice = 'edge-tts selected but not found; run `node scripts/workflow.mjs setup-voice`'; }
  } else if (project.config.voice.engine === 'clip-audio') {
    checks.voice = 'clip-audio selected (auto-extracts built-in English voiceover from generated video clips)';
  } else {
    checks.voice = project.config.voice.engine === 'say' ? process.platform === 'darwin' ? 'macOS say selected (robotic fallback; recommend switching to edge-tts or clip-audio)' : 'say unavailable on this OS' : 'Import per-scene narration, or switch to edge-tts / clip-audio for natural voiceover';
  }
  checks.reviewMode = project.config.reviewMode || 'strict';
  checks.font = project.config.captions.font;
  const missingMediaTools = checks.ffmpeg === 'missing' || checks.ffprobe === 'missing';
  return {
    skillVersion: '3.2.0',
    checks,
    channel: resolveChannelId(project),
    credentialsPresent: getAdapter(project).credentialStatus(),
    secretsFile: secretsFileStatus(),
    requestsMade: 0,
    ...(missingMediaTools ? {
      fixHint: 'Run `node scripts/workflow.mjs setup-ffmpeg` to auto-install static ffmpeg/ffprobe into ~/.local/bin (no Homebrew needed). Or skip local rendering and import exported segments/SRT into any video editor.',
    } : {}),
    note: 'Local checks only; key validity, model access, billing and font glyph coverage are not remotely verified.',
  };
}
async function advance(project, flags) {
  requireValid(project);
  if (project.story.schemaVersion === 3 && storyPlan(project).blockers.length) return status(project);
  if (!currentStoryReview(project) || project.state.approvals['story-review'] !== storyKey(project) || !approved(project, 'story')) return status(project);
  const route = read(path.join(project.root, 'brief.json'), {}).route;
  const automatic = channelIsAutomatic(project);
  if (flags.until === 'audio') {
    if (project.story.scenes.some(s => !current(project, 'audio', s.id))) {
      if (project.config.voice.engine === 'import') return status(project);
      narrate(project);
    }
    return status(project);
  }
  if (automatic) await poll(project);
  if (project.story.schemaVersion === 3 && project.story.scenes.some(s => !current(project, 'audio', s.id))) {
    if (project.config.voice.engine === 'import') return status(project);
    narrate(project);
    if (storyPlan(project).blockers.length) return status(project);
  }
  if (project.story.schemaVersion === 3) {
    const audit = auditPrompts(project);
    if (audit.blockers.length) return { ...status(project), nextAction: 'Fix prompt-audit blockers before media generation', promptBlockers: audit.blockers };
  }
  if (!current(project, 'anchor')) { if (!automatic) return status(project); await generateImage(project, 'anchor'); }
  if (!approved(project, 'anchor')) return status(project);
  if (project.story.scenes.some(s => !current(project, 'image', s.id))) {
    if (!automatic) return status(project);
    await generateImagesBatch(project, project.story.scenes);
  }
  if (flags.until === 'images') return status(project);
  if (project.story.scenes.some(s => !current(project, 'audio', s.id))) {
    if (project.config.voice.engine === 'import') return status(project);
    narrate(project);
  }
  if (project.story.schemaVersion === 3 && storyPlan(project).blockers.length) return status(project);
  render(project, 'preview');
  if (flags.until !== 'final' || !approved(project, 'preview')) return status(project);
  if (route === 'local-motion-book' || resolveChannelId(project) === 'local-motion-book') { render(project, 'motion-book'); return status(project); }
  if (project.story.scenes.some(s => !current(project, 'clip', s.id))) {
    if (!automatic) return status(project);
    await resumeVideos(project);
  }
  if (project.story.scenes.every(s => current(project, 'clip', s.id)) &&
      (project.story.schemaVersion !== 3 || project.story.scenes.every(s => qcAccepted(project, s.id))))
    render(project, 'final');
  return status(project);
}
export async function main(args = process.argv.slice(2)) {
  const [command, directory, ...rest] = args;
  if (command === 'setup-ffmpeg') {
    const flags = parse([directory, ...rest].filter(Boolean));
    return await setupFfmpeg({ local: Boolean(flags.local), forceStatic: Boolean(flags.static) });
  }
  if (command === 'setup-voice') {
    try {
      const ver = run(resolveBin('edge-tts', 'EDGE_TTS'), ['--version']).trim();
      return { status: 'already-installed', engine: 'edge-tts', version: ver, presets: ['storyteller-warm', 'kid-cute', 'british-gentle', 'bilingual-dialogue'] };
    } catch {
      const py = process.platform === 'win32' ? 'python' : 'python3';
      try { run(py, ['-m', 'pip', 'install', '--user', '-U', 'edge-tts']); }
      catch { run(py, ['-m', 'pip', 'install', '-U', 'edge-tts']); }
      return { status: 'installed', engine: 'edge-tts', presets: ['storyteller-warm', 'kid-cute', 'british-gentle', 'bilingual-dialogue'], note: 'Free neural picturebook voices are ready. Set voice.engine to "edge-tts" in preferences.' };
    }
  }
  if (command === 'channels') {
    loadEnv();
    return { channels: listChannels(), secretsFile: secretsFileStatus(), note: 'Select a channel locally. Scripts load credentials from ~/.picturebook-video.env; never print API keys.' };
  }
  if (!command || !directory) throw new Error('Usage: node workflow.mjs <setup-ffmpeg|setup-voice|channels|init|batch-init|brief|review|channel|doctor|status|story-plan|generation-plan|prompt-audit|preferences|validate|approve|authorize|plan|register|narrate|preview|render|qc|anchor|images|videos|poll|run|invalidate|reconcile> <project> [options]');
  const flags = parse(rest); const root = path.resolve(directory);
  if (command === 'batch-init') {
    let themes = [];
    if (flags['themes-file']) {
      const loaded = read(path.resolve(flags['themes-file']));
      if (!Array.isArray(loaded) || !loaded.length) throw new Error('--themes-file must contain a non-empty JSON array of titles or {title, theme} objects');
      themes = loaded;
    } else if (typeof flags.themes === 'string') {
      themes = flags.themes.split('|').map(t => t.trim()).filter(Boolean);
    }
    if (!themes.length) throw new Error('Provide --themes "Title 1|Title 2" or --themes-file themes.json');
    fs.mkdirSync(root, { recursive: true });
    const created = [];
    for (let i = 0; i < themes.length; i++) {
      const item = typeof themes[i] === 'string' ? { title: themes[i], theme: themes[i] } : themes[i];
      const slug = String(item.slug || item.title || `episode-${i + 1}`).toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-').replace(/^-|-$/g, '') || `episode-${i + 1}`;
      const dir = path.join(root, `${String(i + 1).padStart(2, '0')}-${slug}`);
      const initArgs = ['init', dir, '--title', item.title || `Episode ${i + 1}`];
      if (flags.reuse) initArgs.push('--reuse', flags.reuse);
      if (flags.preferences) initArgs.push('--preferences', flags.preferences);
      if (flags.route) initArgs.push('--route', flags.route);
      if (flags.audience) initArgs.push('--audience', flags.audience);
      if (flags.fast) initArgs.push('--fast');
      const res = await main(initArgs);
      if (item.theme) {
        const briefPath = path.join(dir, 'brief.json');
        const brief = read(briefPath, {});
        brief.theme = item.theme;
        write(briefPath, brief);
      }
      created.push({ title: item.title, project: res.project, anchorReused: res.anchorReused });
    }
    return { batchRoot: root, count: created.length, created, nextAction: 'Draft storyboard.json for each episode, then run validate and preview.' };
  }
  if (command === 'init') {
    const previous = flags.reuse ? openProject(path.resolve(flags.reuse)) : null;
    const saved = flags.preferences ? read(path.resolve(flags.preferences)) : previous?.config;
    if (flags.preferences && !saved) throw new Error('Preferences file not found');
    if (flags.route && !['manual-seedance', 'manual', 'byteplus-ark', 'seedance', 'local-motion-book'].includes(flags.route)) throw new Error('Unknown route');
    if (flags.audience && flags.audience !== 'china-toddler-2-3') throw new Error('Unknown audience; use china-toddler-2-3');
    if (flags.audience && flags.fast) throw new Error('The toddler creative profile requires strict review; omit --fast');
    if (flags.fast && flags.request && /静夜思|春晓|登鹳雀楼|悯农|咏鹅|唐诗|宋词|古诗|诗经|绝句|律诗/.test(flags.request))
      throw new Error('Classical poem films require strict review; omit --fast');
    if (flags.audience && flags['clip-audio']) throw new Error('The toddler profile requires separately reviewable narration before animation; omit --clip-audio');
    const config = merge(defaults, saved || {});
    if (flags.fast) { config.reviewMode = 'fast'; config.endingCard = true; }
    if (flags.request) {
      const inferred = inferCreativeBrief(flags.request, {
        spokenLanguage: flags.language,
        audienceAge: flags.audience === 'china-toddler-2-3' ? '2-3' : flags['audience-age'],
        audienceProfile: flags.audience,
        characterPreference: flags.characters,
        background: flags.background,
        deliveryMode: flags.delivery,
      });
      if (inferred.language?.spoken?.startsWith('zh')) config.voice.preset = 'chinese-narrator';
      if (!flags.audience && inferred.audience?.profile === 'china-toddler-2-3') flags.audience = 'china-toddler-2-3';
      if (inferred.audience?.profile === 'classical-poem') config.transitionSeconds = 0;
      if (inferred.audience?.age && inferred.audience.age !== 'unspecified') config.audienceAge = inferred.audience.age;
    }
    if (flags.audience === 'china-toddler-2-3') {
      config.profile = 'china-toddler-2-3';
      config.audienceAge = '2-3';
      config.englishLevel = 'first contact; no performance targets';
      config.reviewMode = 'strict';
      config.endingCard = false;
      config.captions.burnIn = false;
      config.voice.preset = 'storyteller-warm';
      config.audioMix ||= { duckMusic: true, musicGain: 0.12 };
    }
    if (flags['voice-preset']) { config.voice.engine = 'edge-tts'; config.voice.preset = flags['voice-preset']; }
    if (flags['clip-audio']) { config.voice.engine = 'clip-audio'; config.video.generateAudio = true; }
    if (flags['no-burn-captions']) { config.captions.burnIn = false; }
    if (flags.layout) { config.layout = flags.layout; }
    checkSettings(config);
    run(process.execPath, [fileURLToPath(new URL('./init-project.mjs', import.meta.url)), root, '--title', flags.title || 'Untitled picturebook', ...(flags.audience ? ['--audience', flags.audience] : [])]);
    write(path.join(root, 'preferences.json'), config);
    const brief = read(path.join(root, 'brief.json'));
    if (flags.route) brief.route = flags.route === 'seedance' ? 'byteplus-ark' : flags.route === 'manual' ? 'manual-seedance' : flags.route;
    else if (previous) brief.route = read(path.join(previous.root, 'brief.json'), {}).route || 'manual-seedance';
    brief.channel = brief.route === 'byteplus-ark' ? 'seedance' : brief.route === 'local-motion-book' ? 'local-motion-book' : 'manual';
    if (flags.request) {
      brief.theme = flags.request;
      brief.creativeBrief = inferCreativeBrief(flags.request, {
        spokenLanguage: flags.language,
        audienceAge: flags.audience === 'china-toddler-2-3' ? '2-3' : flags['audience-age'],
        audienceProfile: flags.audience,
        characterPreference: flags.characters,
        background: flags.background,
        sourceWork: flags['source-work'],
        sourceAuthor: flags['source-author'],
        sourceText: flags['source-text'],
        sourceImagery: flags['source-imagery'],
        constraints: flags.constraints,
        deliveryMode: flags.delivery,
      });
    }
    if (brief.creativeBrief?.audience?.profile === 'classical-poem' && !(read(path.join(root, 'storyboard.json')).scenes || []).length) {
      const story = read(path.join(root, 'storyboard.json'));
      story.profile = 'classical-poem';
      story.spokenLanguage = 'zh-CN';
      write(path.join(root, 'storyboard.json'), story);
    }
    write(path.join(root, 'brief.json'), brief);
    let anchorReused = false;
    if (previous) {
      const story = read(path.join(root, 'storyboard.json'));
      story.stylePrefix = previous.story.stylePrefix; story.visualBible = previous.story.visualBible;
      write(path.join(root, 'storyboard.json'), story);
      if (approved(previous, 'anchor')) {
        const target = openProject(root);
        importAsset(target, 'anchor', 'main', path.join(previous.root, current(previous, 'anchor').path));
        target.state.approvals.anchor = current(target, 'anchor').digest; target.save(); anchorReused = true;
      }
    }
    return { project: root, preferencesReused: Boolean(saved), anchorReused, creativeBrief: brief.creativeBrief || null, nextAction: brief.creativeBrief ? 'Confirm or correct the inferred creative brief, then write the storyboard.' : 'Infer the creative brief from the user request, then write an original storyboard.' };
  }
  loadEnv(); const project = openProject(root); checkSettings(project.config);
  if (command === 'status') return status(project);
  if (command === 'doctor') return doctor(project);
  if (command === 'brief') {
    const brief = read(path.join(root, 'brief.json'), {});
    const request = flags.request || brief.theme || brief.creativeBrief?.request;
    const previousBrief = brief.creativeBrief;
    brief.creativeBrief = inferCreativeBrief(request, {
      spokenLanguage: flags.language,
      captionLanguage: flags.captions,
      languageMode: flags['language-mode'],
      audienceAge: flags['audience-age'] || ((previousBrief?.userProvided || []).includes('audience') ? previousBrief.audience?.age : undefined),
      audienceProfile: flags.audience || ((previousBrief?.userProvided || []).includes('audience') ? previousBrief.audience?.profile : undefined),
      characterPreference: flags.characters,
      background: flags.background,
      sourceWork: flags['source-work'],
      sourceAuthor: flags['source-author'],
      sourceText: flags['source-text'],
      sourceImagery: flags['source-imagery'],
      constraints: flags.constraints,
      tone: flags.tone,
      deliveryMode: flags.delivery,
    });
    if (flags.request) brief.theme = flags.request;
    const missing = missingRequirements(brief.creativeBrief);
    brief.creativeBrief.missingRequirements = missing;
    brief.creativeBrief.requirements.ready = missing.length === 0;
    if (flags.confirm === true) {
      if (missing.length) throw new Error(`Cannot confirm the brief while must-fill requirements are missing:\n${missing.join('\n')}`);
      if (typeof flags['user-note'] !== 'string' || flags['user-note'].trim().length < 4)
        throw new Error('brief --confirm requires --user-note with the user\'s own confirmation words.');
      brief.creativeBrief.confirmed = true;
      brief.creativeBrief.confirmedByNote = flags['user-note'].trim();
    } else brief.creativeBrief.confirmed = false;
    write(path.join(root, 'brief.json'), brief);
    if (brief.creativeBrief.confirmed && brief.creativeBrief.audience?.profile === 'china-toddler-2-3') {
      const story = read(path.join(root, 'storyboard.json'));
      if (!(story.scenes || []).length) {
        story.schemaVersion = 3;
        story.profile = 'china-toddler-2-3';
        story.audience ||= { market: 'CN', ageMonths: [24, 36], homeLanguage: 'zh-CN', englishStartingPoint: 'new', caregiver: 'parent' };
        story.videoPlan ||= { pilotSceneId: '' };
        story.creativeIntent ||= {
          childNeed: '', caregiverNeed: '', developmentGoal: '', observableResponse: '',
          englishPhrase: '', usageMoment: '', playfulMechanic: '', resolution: '',
          screenUse: 'caregiver-reference',
          parentGuide: { before: '', during: '', after: '', offscreenPlay: '' },
        };
        story.cast ||= [];
        write(path.join(root, 'storyboard.json'), story);
      }
    }
    return brief.creativeBrief;
  }
  if (command === 'review') return buildStoryReview(project);
  if (command === 'channel') {
    if (!flags.set) return { channel: resolveChannelId(project), available: listChannels() };
    const brief = read(path.join(root, 'brief.json'), {});
    const adapter = getAdapter(flags.set);
    brief.channel = adapter.id;
    brief.route = adapter.id === 'seedance' ? 'byteplus-ark' : adapter.id === 'local-motion-book' ? 'local-motion-book' : 'manual-seedance';
    write(path.join(root, 'brief.json'), brief);
    project.config.provider = { ...(project.config.provider || {}), channel: adapter.id };
    write(path.join(root, 'preferences.json'), project.config);
    return { channel: adapter.id, route: brief.route, credentialsPresent: adapter.credentialStatus() };
  }
  if (command === 'validate') return validate(project.story);
  if (command === 'story-plan') return storyPlan(project);
  if (command === 'generation-plan') return generationPlan(project);
  if (command === 'prompt-audit') return auditPrompts(project, flags.scene || null);
  if (command === 'plan') return plan(project);
  const release = lock(project);
  try {
    if (command === 'preferences') {
      if (flags.from) { const changes = read(path.resolve(flags.from)); if (!changes) throw new Error('Settings file not found'); const config = merge(project.config, changes); checkSettings(config); write(path.join(root, 'preferences.json'), config); }
      if (flags['save-to']) write(path.resolve(flags['save-to']), openProject(root).config);
      return openProject(root).config;
    }
    if (command === 'confirm-review') return confirmReview(project, flags['user-note']);
    if (command === 'approve') {
      if (flags.confirm !== true) throw new Error('approve requires --confirm after the user has confirmed the current review, preview or clip.');
      return approve(project, flags.stage, { confirm: true });
    }
    if (command === 'authorize') {
      if (flags.confirm !== true) throw new Error('authorize requires --confirm after the user has approved the displayed request plan.');
      return authorize(project, flags);
    }
    if (command === 'register') { if (!flags.kind || !flags.file) throw new Error('register requires --kind and --file'); return { saved: importAsset(project, flags.kind, flags.scene || 'main', flags.file) }; }
    if (command === 'narrate') return narrate(project);
    if (command === 'preview') return render(project, 'preview');
    if (command === 'render') return render(project, flags['motion-book'] ? 'motion-book' : 'final');
    if (command === 'qc') {
      if (flags.final) {
        if (flags.scene || flags.all) throw new Error('Final QC cannot be combined with --scene or --all');
        return flags.decision ? reviewFinal(project, flags.decision, flags.note) : assessFinal(project);
      }
      if (flags.decision) {
        if (!flags.scene || flags.all) throw new Error('QC decision requires exactly one --scene');
        return reviewScene(project, flags.scene, flags.decision, flags.note);
      }
      if (flags.all) return assessAll(project);
      if (!flags.scene) throw new Error('QC requires --scene ID or --all');
      return assessScene(project, flags.scene);
    }
    if (command === 'anchor') return await generateImage(project, 'anchor');
    if (command === 'images') {
      const scenes = flags.scene ? project.story.scenes.filter(s => s.id === flags.scene) : project.story.scenes;
      if (!scenes.length) throw new Error('Unknown scene');
      return await generateImagesBatch(project, scenes);
    }
    if (command === 'videos') return await resumeVideos(project, flags.scene || null);
    if (command === 'poll') return await poll(project);
    if (command === 'invalidate') {
      const kinds = flags.kind === 'image' ? ['image', 'clip'] : flags.kind === 'anchor' ? ['anchor', 'image', 'clip'] : flags.kind === 'audio' ? ['audio', 'clip'] : flags.kind === 'clip' ? ['clip'] : [];
      if (!kinds.length) throw new Error('Specify --kind anchor|image|audio|clip');
      const allScenes = flags.all === true || flags.kind === 'anchor';
      if (!allScenes && !project.story.scenes.some(s => s.id === flags.scene)) throw new Error('Specify an existing --scene or pass --all');
      for (const [key, asset] of Object.entries(project.state.assets)) if (kinds.includes(key.split(':')[0]) && (allScenes || key.endsWith(`:${flags.scene}`))) { project.state.assets[key] = { ...asset, fingerprint: 'invalidated' }; }
      // Explicit local invalidation allows a replacement of a previously downloaded output, without deleting media.
      for (const request of project.state.requests) if (request.status === 'downloaded' && (allScenes || request.scene === flags.scene || (request.sceneIds || []).includes(flags.scene)) && (kinds.includes(request.kind) || (request.kind === 'video' && kinds.includes('clip')))) request.status = 'superseded';
      project.save(); return status(project);
    }
    if (command === 'reconcile') {
      const record = project.state.requests.find(r => r.id === flags.request);
      if (!record || !['unknown', 'submitting'].includes(record.status)) throw new Error('Choose an uncertain request from workflow-state.json.');
      if (record.kind === 'video' && flags.task) { record.taskId = flags.task; record.status = 'queued'; }
      else if (record.kind !== 'video' && flags.url) { const url = new URL(flags.url); if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Use the provider HTTPS output URL'); record.url = flags.url; record.status = 'succeeded'; }
      else if (flags['verified-not-created']) record.status = 'failed';
      else throw new Error('Verify the provider console, then supply --task, --url or --verified-not-created.');
      project.save(); return { reconciled: record.id, status: record.status };
    }
    if (command === 'run') {
      if (flags.until && !['images', 'audio', 'preview', 'final'].includes(flags.until)) throw new Error('--until must be images, audio, preview or final');
      const maxWait = Number(flags['max-wait'] || 50);
      if (!Number.isFinite(maxWait) || maxWait < 1 || maxWait > 55) throw new Error('--max-wait must be 1–55 seconds; resume in another call for longer jobs.');
      const deadline = Date.now() + maxWait * 1000;
      let result = await advance(project, flags);
      while (flags.watch && Date.now() + 5000 < deadline && project.state.requests.some(r => ['queued', 'running', 'succeeded'].includes(r.status))) {
        console.error('Waiting for generation; completed work and task IDs are saved.');
        await new Promise(resolve => setTimeout(resolve, 5000));
        await poll(project); result = await advance(project, flags);
      }
      return result;
    }
    throw new Error(`Unknown command ${command}`);
  } finally { release(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(value => { console.log(JSON.stringify(value, null, 2)); if (value?.valid === false) process.exitCode = 1; }).catch(error => { console.error(redact(error.message)); process.exitCode = 1; });
}
