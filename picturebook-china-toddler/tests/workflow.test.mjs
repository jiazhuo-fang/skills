import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openProject, write, read, current, recordAsset, status, probe, run, validate, fingerprint } from '../skills/english-picturebook-video/scripts/project.mjs';
import { importAsset, render, buildTimeline } from '../skills/english-picturebook-video/scripts/media.mjs';
import { approve, main } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { assessScene, reviewScene } from '../skills/english-picturebook-video/scripts/qa.mjs';
function passClips(p) { for (const scene of p.story.scenes) { assessScene(p, scene.id); reviewScene(p, scene.id, 'pass', 'Synthetic test attestation only.'); } }
import { authorize, generateImage, submitVideo, poll, resumeVideos } from '../skills/english-picturebook-video/scripts/provider.mjs';
import { buildStoryReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { confirmStory } from './brief-fixture.mjs';
function useSeedance(p) { write(path.join(p.root, 'brief.json'), { ...read(path.join(p.root, 'brief.json'), {}), route: 'byteplus-ark', channel: 'seedance' }); return openProject(p.root); }
const fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'picturebook-qa-'));
const ffmpeg = args => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const image = path.join(fixtures, 'image.png'); const audio1 = path.join(fixtures, 'one.wav'); const audio2 = path.join(fixtures, 'two.wav'); const clip = path.join(fixtures, 'clip.mp4');
ffmpeg(['-f', 'lavfi', '-i', 'color=c=0x9bd5c7:s=360x480', '-frames:v', '1', image]);
ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.1', audio1]);
ffmpeg(['-f', 'lavfi', '-i', 'sine=frequency=660:duration=2.2', audio2]);
ffmpeg(['-loop', '1', '-i', image, '-t', '1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
function project() {
  const directory = fs.mkdtempSync(path.join(fixtures, 'project with spaces-'));
  const source = read(new URL('../examples/benny-and-the-apple/storyboard.json', import.meta.url));
  source.schemaVersion = 2; source.sceneCount = 2; source.scenes = source.scenes.slice(0, 2); source.videoPlan = { pilotSceneId: '01' }; source.scenes[0].chinese = '本尼发现了一颗红苹果。';
  if (source.contentCreation?.beatBoard) source.contentCreation.beatBoard = source.contentCreation.beatBoard.slice(0, 2);
  write(path.join(directory, 'storyboard.json'), source);
  write(path.join(directory, 'brief.json'), { route: 'manual-seedance' });
  write(path.join(directory, 'preferences.json'), { minSceneSeconds: 1, pauseSeconds: .5, reviewMode: 'strict', endingCard: false, voice: { engine: 'import' } });
  return openProject(directory);
}
function ready(p) {
  confirmStory(p); importAsset(p, 'anchor', 'main', image); approve(p, 'anchor', { confirm: true });
  for (const [i, scene] of p.story.scenes.entries()) { importAsset(p, 'image', scene.id, image); importAsset(p, 'audio', scene.id, i ? audio2 : audio1); }
}
test('flexible scenes validate; unsafe ids and invalid story are rejected', () => {
  const p = project(); assert.equal(validate(p.story).valid, true);
  p.story.scenes[0].id = '../escape'; assert.equal(validate(p.story).valid, false);
});
test('real media preview follows narration and exports synchronized bilingual captions; final requires animation', () => {
  const p = project(); ready(p);
  const timeline = buildTimeline(p, 'preview'); assert.equal(timeline.scenes[0].duration, 1.6); assert.equal(timeline.scenes[1].duration, 2.7);
  const result = render(p); assert.equal(result.verified, true); assert.ok(Math.abs(probe(path.join(p.root, result.path)).duration - 4.3) < .2);
  const captions = fs.readFileSync(path.join(p.root, 'outputs/preview.bilingual.srt'), 'utf8');
  assert.match(captions, /00:00:01,600 --> 00:00:04,300/); assert.match(captions, /红苹果/);
  assert.equal(render(p).reused, true);
  assert.throws(() => render(p, 'final'), /animation clip required/);
  for (const s of p.story.scenes) importAsset(p, 'clip', s.id, clip);
  approve(p, 'preview', { confirm: true }); passClips(p);
  const final = render(p, 'final'); assert.ok(Math.abs(probe(path.join(p.root, final.path)).duration - 4.3) < .2);
  assert.equal(read(path.join(p.root, 'outputs/delivery-report.json')).generatedVideo, true);
  console.log(`QA_RENDER=${path.join(p.root, final.path)}`);
});
test('text, image and voice edits invalidate exactly their dependencies', () => {
  const p = project(); ready(p); for (const s of p.story.scenes) importAsset(p, 'clip', s.id, clip);
  p.story.scenes[0].english = 'Benny found an apple beside the tree.';
  assert.equal(current(p, 'audio', '01'), null); assert.ok(current(p, 'image', '01')); assert.ok(current(p, 'audio', '02'));
  p.story.scenes[0].imagePrompt += ' A blue flower.';
  assert.equal(current(p, 'image', '01'), null); assert.equal(current(p, 'clip', '01'), null); assert.ok(current(p, 'image', '02'));
  p.config.voice.rate = 120; assert.equal(current(p, 'audio', '02'), null); assert.ok(current(p, 'image', '02'));
});
test('unregistered and externally overwritten files never masquerade as current assets', () => {
  const p = project(); ready(p);
  const imageRecord = current(p, 'image', '01'); fs.appendFileSync(path.join(p.root, imageRecord.path), 'external edit');
  assert.equal(current(p, 'image', '01'), null); assert.equal(status(p).assets.image[0].status, 'stale');
});
test('provider request cap, explicit timing, pilot gate, durable downloads and duplicate protection', async () => {
  const p = useSeedance(project()); ready(p); render(p); approve(p, 'preview', { confirm: true });
  let posts = 0; const bodies = []; let downloadFails = true;
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') { posts++; bodies.push(JSON.parse(options.body)); return Response.json({ id: `task-${posts}` }); }
    if (String(url).includes('/contents/')) return Response.json({ status: 'succeeded', content: { video_url: 'https://fixture.invalid/clip' }, usage: { total_tokens: 10 } });
    if (downloadFails) return new Response('', { status: 503 });
    return new Response(fs.readFileSync(clip));
  };
  const old = { ARK_API_KEY: process.env.ARK_API_KEY, ARK_BASE_URL: process.env.ARK_BASE_URL };
  process.env.ARK_API_KEY = 'test-only-not-a-real-key'; process.env.ARK_BASE_URL = 'https://fixture.invalid';
  try {
    await assert.rejects(submitVideo(p, '01'), /No current authorization/); assert.equal(posts, 0);
    authorize(p, { videos: 1, seconds: 12 });
    await submitVideo(p, '01'); assert.equal(posts, 1);
    assert.equal(bodies[0].model, 'doubao-seedance-2-6-flash-261215');
    assert.equal(bodies[0].duration, 8); assert.equal(bodies[0].generate_audio, false); assert.equal(bodies[0].content[1].role, 'first_frame');
    assert.match(bodies[0].content[0].text, /exactly 2 shots/);
    assert.equal(bodies[0].ratio, 'adaptive'); assert.equal(bodies[0].resolution, '720p'); assert.equal(bodies[0].output_format, 'mp4'); assert.equal(bodies[0].watermark, false);
    await assert.rejects(submitVideo(p, '01'), /known or uncertain request/); assert.equal(posts, 1);
    await assert.rejects(poll(p), /Download returned HTTP 503/); assert.equal(p.state.requests[0].status, 'succeeded');
    downloadFails = false; await poll(p); assert.ok(current(p, 'clip', '01')); assert.ok(current(p, 'clip', '02')); assert.equal(posts, 1);
    assessScene(p, '01'); reviewScene(p, '01', 'pass', 'Synthetic test attestation only.');
    approve(p, 'pilot', { confirm: true });
    await resumeVideos(p); await poll(p); assert.ok(current(p, 'clip', '02')); assert.equal(posts, 1);
  } finally { globalThis.fetch = previousFetch; for (const [key, value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } }
});
test('lost POST response is held for reconciliation rather than auto-retried', async () => {
  const p = useSeedance(project()); ready(p); render(p); approve(p, 'preview', { confirm: true }); authorize(p, { videos: 2, seconds: 12 });
  let posts = 0; const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => { posts++; throw new TypeError('Simulated lost response'); };
  process.env.ARK_API_KEY = 'test-only'; process.env.ARK_BASE_URL = 'https://fixture.invalid';
  try { await assert.rejects(submitVideo(p, '01')); assert.equal(p.state.requests[0].status, 'unknown'); await assert.rejects(submitVideo(p, '01'), /known or uncertain/); assert.equal(posts, 1); }
  finally { globalThis.fetch = previousFetch; delete process.env.ARK_API_KEY; delete process.env.ARK_BASE_URL; }
});
test('settings are independent across projects and series reuse preserves only approved character setup', async () => {
  const p = project(); ready(p);
  const another = project(); const originalRate = another.config.voice.rate;
  p.config.voice.rate = 100;
  assert.equal(project().config.voice.rate, originalRate);
  const directory = path.join(fixtures, 'next episode');
  const result = await main(['init', directory, '--title', 'A New Story', '--reuse', another.root]);
  // Another project has no anchor yet, so reuse settings without inventing approval.
  assert.equal(result.anchorReused, false);
  const series = path.join(fixtures, 'same characters');
  const reused = await main(['init', series, '--title', 'Sharing Again', '--reuse', p.root]);
  assert.equal(reused.anchorReused, true);
  const next = openProject(series); assert.equal(next.story.stylePrefix, p.story.stylePrefix);
  assert.deepEqual(next.story.visualBible, p.story.visualBible);
  assert.equal(next.state.approvals.story, undefined); assert.equal(next.state.grants.length, 0);
});
test('illustrated route completes through run without demanding generated clips', async () => {
  const p = project(); ready(p); write(path.join(p.root, 'brief.json'), { ...read(path.join(p.root, 'brief.json'), {}), route: 'local-motion-book' });
  render(p); approve(p, 'preview', { confirm: true });
  const result = await main(['run', p.root, '--until', 'final']);
  assert.equal(result.nextAction, 'Delivery is current'); assert.equal(result.outputs['motion-book'].current, true);
  assert.equal(read(path.join(p.root, 'outputs/delivery-report.json')).generatedVideo, false);
  assert.equal(fs.existsSync(path.join(p.root, 'outputs/cover.png')), true);
});
test('v2.1: mustKeep is injected, grant survives typo edits, fast mode skips pilot gate, and batch-init scaffolds series', async () => {
  const p = project(); ready(p);
  p.story.focusWords = ['apple', 'share', 'friend'];
  p.config.endingCard = true;
  p.config.reviewMode = 'fast';
  write(path.join(p.root, 'storyboard.json'), p.story);
  write(path.join(p.root, 'preferences.json'), p.config);
  const reloaded = openProject(p.root);
  confirmStory(reloaded);
  const rendered = render(reloaded);
  assert.ok(Math.abs(probe(path.join(reloaded.root, rendered.path)).duration - 7.8) < .3);
  approve(reloaded, 'preview', { confirm: true });

  // Grant survives a minor Chinese typo fix without requiring re-authorization.
  authorize(reloaded, { images: 2, videos: 2, seconds: 10 });
  reloaded.story.scenes[0].chinese = '本尼发现了一颗鲜红的大苹果。';
  write(path.join(reloaded.root, 'storyboard.json'), reloaded.story);
  const afterTypo = openProject(reloaded.root);
  confirmStory(afterTypo);
  const prev2 = render(afterTypo);
  approve(afterTypo, 'preview', { confirm: true });
  const paidReady = useSeedance(afterTypo);
  authorize(paidReady, { images: 2, videos: 2, seconds: 10 });

  const imgBodies = []; const vidBodies = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    if (String(url).includes('/images/')) { imgBodies.push(body); return Response.json({ data: [{ url: 'https://fixture.invalid/img.png' }] }); }
    if (String(url).includes('/img.png')) return new Response(fs.readFileSync(image));
    if (options.method === 'POST') { vidBodies.push(body); return Response.json({ id: `fast-task-${vidBodies.length}` }); }
    return Response.json({ status: 'queued' });
  };
  process.env.ARK_API_KEY = 'test-ark'; process.env.ARK_BASE_URL = 'https://fixture.invalid';
  const paid = paidReady;
  try {
    // Invalidate scene 01 image to verify mustKeep injection.
    paid.state.assets['image:01'].fingerprint = 'invalidated';
    await generateImage(paid, 'image', '01');
    assert.match(imgBodies[0].prompt, /Must keep consistent:.*small brown bunny/);
    // Fast mode submits the packed unit for both scenes without a pilot pause.
    const res = await resumeVideos(paid);
    assert.equal(vidBodies.length, 1);
    assert.equal(res.length, 1);
    assert.match(vidBodies[0].content[0].text, /exactly 2 shots/);
  } finally {
    globalThis.fetch = previousFetch;
    delete process.env.ARK_API_KEY; delete process.env.ARK_BASE_URL;
  }

  // Batch-init creates multiple episodes reusing approved anchor and fast mode.
  const batchDir = path.join(fixtures, 'batch-series');
  const batch = await main(['batch-init', batchDir, '--themes', 'Bunny Finds a Star|Bunny Helps a Frog', '--reuse', p.root, '--fast']);
  assert.equal(batch.count, 2);
  assert.equal(batch.created[0].anchorReused, true);
  assert.equal(openProject(batch.created[0].project).config.reviewMode, 'fast');
});
