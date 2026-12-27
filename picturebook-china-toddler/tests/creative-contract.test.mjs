import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { read, write, openProject, validate, current, fingerprint, run, approved, pilotSceneId, videoModelForScene, status } from '../skills/english-picturebook-video/scripts/project.mjs';
import { importAsset, render, resolveVoice } from '../skills/english-picturebook-video/scripts/media.mjs';
import { main, approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { buildStoryReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { confirmStory } from './brief-fixture.mjs';
import { authorize, generateImage, submitVideo } from '../skills/english-picturebook-video/scripts/provider.mjs';
import { assessScene, assessAll, reviewScene, assessFinal, reviewFinal } from '../skills/english-picturebook-video/scripts/qa.mjs';
import { auditPrompts } from '../skills/english-picturebook-video/scripts/prompt-contract.mjs';

const example = fileURLToPath(new URL('../examples/china-toddler-sock/storyboard.json', import.meta.url));
const script = fileURLToPath(new URL('../skills/english-picturebook-video/scripts/export-manual-seedance-package.mjs', import.meta.url));
const story = () => read(example);

test('toddler storyboard has explicit dual-user goal, one-speaker shots, and valid references', () => {
  const source = story();
  assert.equal(validate(source).valid, true);
  const invalidCases = [
    [copy => { delete copy.creativeIntent.parentGuide.offscreenPlay; }, /parentGuide.offscreenPlay/],
    [copy => { delete copy.videoPlan.pilotSceneId; }, /pilotSceneId/],
    [copy => { copy.creativeIntent.screenUse = 'unsupervised-video'; }, /screenUse/],
    [copy => { delete copy.cast[1].voiceRole; }, /voiceRole/],
    [copy => { copy.cast[1].voice = ''; }, /cast voice/],
    [copy => { copy.cast[1].voice = copy.cast[0].voice; }, /distinct cast voices/],
    [copy => { copy.scenes[3].speaker = 'unknown'; }, /speaker must reference/],
    [copy => { copy.scenes[1].shot.fromSceneId = '03'; }, /immediately preceding/],
    [copy => { copy.scenes[1].shot.startState = ''; }, /shot.startState/],
    [copy => { copy.scenes[1].shot.pacing.actionSeconds += 2; }, /pacing must allocate/],
    [copy => { copy.scenes[1].durationSeconds = 3; }, /at least 4/],
    [copy => { copy.scenes[1].shot.acceptance.mustSee = []; }, /shot.acceptance.mustSee/],
    [copy => { copy.scenes[1].shot.viewerShouldNotice = ''; }, /shot.viewerShouldNotice/],
    [copy => { copy.scenes[1].shot.startState = 'Sock moved to a different room.'; }, /must equal the previous shot.endState/],
    [copy => { copy.scenes[0].shot.seamFromPrevious = { type: 'cut', durationSeconds: 0 }; }, /first shot cannot have/],
    [copy => { copy.scenes[1].shot.seamFromPrevious = { type: 'spin', durationSeconds: .3 }; }, /invalid seamFromPrevious.type/],
    [copy => { copy.scenes[1].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: 2 }; }, /seamFromPrevious.durationSeconds/],
    [copy => { copy.scenes[1].shot.continuityFromPrevious = 'match_action'; copy.scenes[1].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: .3 }; }, /match_action requires a cut/],
    [copy => { copy.scenes[1].shot.setting = 'park'; }, /same_space/],
    [copy => { copy.scenes[1].shot.characterIds = ['unknown']; }, /shot.characterIds/],
    [copy => { copy.scenes[1].interaction.childMayDo = ''; }, /interaction needs/],
    [copy => { copy.creativeIntent.englishPhrase = 'unspoken question'; }, /must be spoken/],
    [copy => { copy.scenes[4].beat = 'explore'; }, /closing resolve\/settle/],
  ];
  for (const [breakIt, message] of invalidCases) {
    const copy = structuredClone(source); breakIt(copy);
    assert.equal(validate(copy).valid, false, message.source);
    assert.match(validate(copy).errors.join('\n'), message);
  }
  const old = read(new URL('../examples/benny-and-the-apple/storyboard.json', import.meta.url));
  assert.equal(validate(old).valid, true);
  const poem = read(new URL('../examples/jingyesi/storyboard.json', import.meta.url));
  assert.equal(validate(poem).valid, true);
  const missingPack = structuredClone(poem); delete missingPack.contentCreation;
  assert.match(validate(missingPack).errors.join('\n'), /contentCreation is required/);
  const generic = structuredClone(poem); generic.contentCreation.characterBible[0].name = '旅人';
  assert.match(validate(generic).errors.join('\n'), /generic role label/);
});

test('toddler scaffold is opt-in and strict; existing general project stays v2', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toddler-init-'));
  const toddler = path.join(root, 'toddler'); const general = path.join(root, 'general');
  await main(['init', toddler, '--title', 'Sock Search', '--audience', 'china-toddler-2-3']);
  const p = openProject(toddler);
  assert.equal(p.story.schemaVersion, 3);
  assert.deepEqual(p.story.audience.ageMonths, [24, 36]);
  assert.equal(p.config.reviewMode, 'strict');
  assert.equal(p.config.endingCard, false);
  assert.equal(p.config.captions.burnIn, false);
  assert.equal(p.config.voice.preset, 'storyteller-warm');
  assert.equal(read(path.join(toddler, 'brief.json')).audienceAge, '2-3');
  assert.equal(validate(p.story).valid, false); // Empty scaffold is not an approved story.
  await assert.rejects(main(['init', path.join(root, 'not-created'), '--audience', 'china-toddler-2-3', '--fast']), /strict review/);
  await main(['init', general, '--title', 'General Story']);
  assert.equal(openProject(general).story.schemaVersion, 2);
  assert.equal(openProject(general).config.reviewMode, 'strict');
});

test('planned cast voice and structural shot edits invalidate only dependent media', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toddler-fingerprint-'));
  write(path.join(root, 'storyboard.json'), story());
  const p = openProject(root);
  assert.equal(resolveVoice(p, p.story.scenes[0], 'edge-tts'), 'en-US-AnaNeural');
  assert.equal(resolveVoice(p, p.story.scenes[3], 'edge-tts'), 'en-US-JennyNeural');
  assert.equal(pilotSceneId(p), '03');
  assert.equal(videoModelForScene(p, '03'), p.config.video.pilotModel);
  assert.equal(videoModelForScene(p, '01'), p.config.video.batchModel);
  assert.equal(p.config.video.batchModel, 'doubao-seedance-2-6-flash-261215');
  const audioBefore = fingerprint(p, 'audio', '04');
  const audioOther = fingerprint(p, 'audio', '01');
  p.story.cast[1].voice = 'en-US-AriaNeural';
  assert.notEqual(fingerprint(p, 'audio', '04'), audioBefore);
  assert.equal(fingerprint(p, 'audio', '01'), audioOther);
  const imageBefore = fingerprint(p, 'image', '01');
  p.story.scenes[0].shot.startState = 'Bunny smiles at the missing sock.';
  assert.notEqual(fingerprint(p, 'image', '01'), imageBefore);
  p.config.reviewMode = 'fast';
  assert.equal(approved(p, 'preview'), false); // v3 never skips creative gates.
});

test('QC extracts compact evidence, requires a reasoned human decision, and gates pilot/final', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toddler-qc-'));
  write(path.join(root, 'storyboard.json'), story());
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', endingCard: false, minSceneSeconds: 1, pauseSeconds: 0.4, voice: { engine: 'import' }, captions: { burnIn: false } });
  const image = path.join(root, 'fixture.png'); const audio = path.join(root, 'fixture.wav'); const clip = path.join(root, 'fixture.mp4');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=360x640', '-frames:v', '1', image]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', audio]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-i', image, '-t', '1.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  const p = openProject(root);
  confirmStory(p); importAsset(p, 'anchor', 'main', image); approve(p, 'anchor', { confirm: true });
  for (const scene of p.story.scenes) { importAsset(p, 'image', scene.id, image); importAsset(p, 'audio', scene.id, audio); }
  render(p); approve(p, 'preview', { confirm: true });
  importAsset(p, 'clip', '03', clip);
  assert.throws(() => approve(p, 'pilot', { confirm: true }), /QC pass/);
  assert.throws(() => reviewScene(p, '03', 'pass', 'Premature approval'), /run QC/);
  const measured = assessScene(p, '03');
  assert.equal(measured.readyForFinal, false);
  assert.equal(measured.scenes[2].technicalPass, true);
  assert.ok(fs.statSync(path.join(root, measured.scenes[2].thumbnails.first)).size > 0);
  assert.ok(fs.statSync(path.join(root, measured.scenes[2].thumbnails.first)).size < 100_000);
  assert.throws(() => reviewScene(p, '03', 'pass', 'ok'), /specific --note/);
  reviewScene(p, '03', 'pass', 'Synthetic test attestation only; actual voice and visual acting still require review.');
  approve(p, 'pilot', { confirm: true });
  assert.equal(approved(p, 'pilot'), true);
  for (const scene of p.story.scenes.filter(s => s.id !== '03')) importAsset(p, 'clip', scene.id, clip);
  assert.throws(() => render(p, 'final'), /human review for every clip/);
  assessAll(p);
  for (const scene of p.story.scenes.filter(s => s.id !== '03'))
    reviewScene(p, scene.id, 'pass', `Synthetic QA fixture ${scene.id}: shot and voice manually marked for contract test.`);
  assert.equal(read(path.join(root, 'outputs/qa-report.json')).readyForFinal, true);
  const final = render(p, 'final'); assert.equal(final.verified, true);
  assert.match(status(p).nextAction, /final QC/);
  assert.throws(() => reviewFinal(p, 'pass', 'Synthetic acceptance.'), /Run final QC/);
  const assembled = assessFinal(p);
  assert.equal(assembled.final.seamThumbnails.length, 4);
  assert.equal(assembled.readyForDelivery, false);
  assert.ok(fs.statSync(path.join(root, assembled.final.seamThumbnails[0].before)).size < 100_000);
  reviewFinal(p, 'pass', 'Synthetic fixture only: full final and seam inspection attested for gate testing.');
  assert.equal(status(p).nextAction, 'Delivery is current');
  p.story.scenes[2].english = 'Where did my sock go?';
  assert.equal(approved(p, 'pilot'), false);
  assert.throws(() => render(p, 'final'), /human review/);
  assert.equal(status(p).nextAction, 'Generate and present the story review canvas, then wait for confirmation');
});

test('v3 planning notes are passed to image/video prompts but do not claim real frame chaining', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'toddler-provider-'));
  write(path.join(root, 'storyboard.json'), story());
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', endingCard: false, minSceneSeconds: 1, pauseSeconds: 0.4, voice: { engine: 'import' }, captions: { burnIn: false } });
  const image = path.join(root, 'fixture.png'); const audio = path.join(root, 'fixture.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=360x640', '-frames:v', '1', image]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', audio]);
  const p = openProject(root);
  confirmStory(p); importAsset(p, 'anchor', 'main', image); approve(p, 'anchor', { confirm: true });
  write(path.join(root, 'brief.json'), { ...read(path.join(root, 'brief.json'), {}), route: 'byteplus-ark', channel: 'seedance' });
  const paid = openProject(root);
  for (const scene of paid.story.scenes) importAsset(paid, 'audio', scene.id, audio);
  const posts = [];
  const originalFetch = globalThis.fetch;
  const old = { ARK_API_KEY: process.env.ARK_API_KEY, ARK_BASE_URL: process.env.ARK_BASE_URL };
  process.env.ARK_API_KEY = 'test-ark'; process.env.ARK_BASE_URL = 'https://fixture.invalid';
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') {
      posts.push(JSON.parse(options.body));
      return String(url).includes('/images/') ? Response.json({ data: [{ url: 'https://fixture.invalid/img.png' }] }) : Response.json({ id: 'test-video' });
    }
    return new Response(fs.readFileSync(image));
  };
  try {
    authorize(paid, { images: 1, videos: 1, seconds: 20 });
    await generateImage(paid, 'image', '01');
    assert.match(posts[0].prompt, /Opening state: Bunny looks down/);
    assert.match(posts[0].prompt, /Framing: medium shot/);
    assert.equal(posts[0].prompt, auditPrompts(paid, '01').scenes[0].imagePrompt);
    assert.ok(current(paid, 'image', '01'));
    for (const scene of paid.story.scenes) {
      if (scene.id !== '01') importAsset(paid, 'image', scene.id, image);
    }
    render(paid); approve(paid, 'preview', { confirm: true });
    await assert.rejects(submitVideo(paid, '04'), /pilot scene 03/);
    await submitVideo(paid, '03');
    assert.match(posts[1].content[0].text, /already decided/);
    assert.match(posts[1].content[0].text, /Main action: Bunny takes out a yellow toy boot/);
    assert.match(posts[1].content[0].text, /Keep visible to the viewer: A second wrong object/);
    assert.match(posts[1].content[0].text, /End: Bunny holds mitten and toy boot/);
    assert.equal(posts[1].content.filter(item => item.role === 'first_frame').length, 1);
    assert.equal(posts[1].content.some(item => item.role === 'last_frame'), false);
    assert.match(run(process.execPath, [script, path.join(root, 'storyboard.json')]), /seedance-package\.md/);
    const manual = fs.readFileSync(path.join(root, 'outputs/seedance-package.md'), 'utf8');
    assert.match(manual, /packs consecutive shots into one text prompt/);
    assert.match(manual, /Off-screen play:/);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
