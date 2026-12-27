import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read, write, openProject, current, run } from '../skills/english-picturebook-video/scripts/project.mjs';
import { generationPlan } from '../skills/english-picturebook-video/scripts/generation-plan.mjs';
import { main, approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { importAsset, render } from '../skills/english-picturebook-video/scripts/media.mjs';
import { authorize, submitVideo, poll, plan } from '../skills/english-picturebook-video/scripts/provider.mjs';
import { buildStoryReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { assessScene, reviewScene } from '../skills/english-picturebook-video/scripts/qa.mjs';

function projectFrom(story, preferences = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'generation-plan-'));
  write(path.join(root, 'storyboard.json'), story);
  write(path.join(root, 'brief.json'), { ...read(path.join(root, 'brief.json'), {}), route: 'byteplus-ark', channel: 'seedance' });
  write(path.join(root, 'preferences.json'), {
    reviewMode: 'strict',
    minSceneSeconds: 1,
    pauseSeconds: 0.4,
    voice: { engine: 'import' },
    video: { model: 'doubao-seedance-2-6-flash-261215', resolution: '720p', maxConcurrent: 2, generateAudio: false },
    ...preferences,
  });
  return openProject(root);
}

function shotStory(durations, extras = []) {
  return {
    schemaVersion: 2,
    title: 'Packed shots',
    profile: 'vertical-short',
    learningGoal: 'Watch the rabbit turn and stay in the meadow.',
    videoPlan: { pilotSceneId: '01' },
    stylePrefix: 'Original picture-book illustration.',
    visualBible: { anchorDescription: 'A small rabbit.', mustKeep: ['rabbit'] },
    contentCreation: {
      audienceAnalysis: {
        childProfile: 'Young viewers who can follow one rabbit turning.',
        caregiverProfile: 'A caregiver can point to the rabbit.',
        sensory: 'The rabbit stays large and clear.',
        attention: 'One centre of attention per shot.',
        cognition: 'The child can see the rabbit turn.',
        emotion: 'The turn is gentle, not startling.',
        language: 'One short line per shot.',
        lifeTransfer: 'The child can turn and look.',
        inspiration: 'A simple visible turn is enough for this packing fixture.',
      },
      directorStatement: {
        theme: 'Watch the rabbit turn.',
        coreEmotion: 'Calm attention.',
        childGrasp: 'The rabbit turns in the meadow.',
        styleRationale: 'A locked picture-book shot keeps the rabbit readable.',
      },
      worldBible: {
        floorPlan: 'A meadow with one rabbit in the centre.',
        lightAndColor: 'Daylight, clear silhouette.',
        cameraSide: 'Locked camera facing the rabbit.',
        pointableObjects: ['rabbit', 'meadow'],
      },
      characterBible: [{
        name: 'Momo',
        silhouette: 'Small rabbit with long ears.',
        visualDescription: 'A small rabbit.',
        want: 'Turn and stay in the meadow.',
        obstacle: 'The shot must keep the rabbit visible.',
        arc: 'The rabbit turns once and stays.',
      }],
      storySpine: 'The rabbit turns and stays in the meadow.',
      beatBoard: durations.map((_, index) => ({
        id: String(index + 1).padStart(2, '0'),
        want: 'See the rabbit.',
        obstacle: 'The rabbit must stay readable.',
        turn: 'The rabbit turns once.',
        childCanPointTo: 'the rabbit',
      })),
    },
    sceneCount: durations.length,
    scenes: durations.map((durationSeconds, index) => ({
      id: String(index + 1).padStart(2, '0'),
      title: `Shot ${index + 1}`,
      english: 'Look here now.',
      chinese: '看这里。',
      durationSeconds,
      imagePrompt: 'A rabbit in a meadow.',
      motionPrompt: 'The rabbit turns once.',
      speaker: extras[index]?.speaker || 'narrator',
      shot: {
        continuityFromPrevious: index === 0 ? 'opening' : extras[index]?.continuity || 'same_space',
        startState: extras[index]?.startState || 'still',
        visibleAction: 'The rabbit turns once.',
        endState: extras[index]?.endState || 'still',
        camera: 'locked camera',
        viewerShouldNotice: 'The rabbit turns.',
        acceptance: { rejectIf: ['The rabbit disappears'] },
      },
    })),
  };
}

test('7+8+12 packs into one 27s unit on a 30s model and stays at authored shot lengths', () => {
  const plan = generationPlan(projectFrom(shotStory([7, 8, 12])));
  assert.equal(plan.capabilities.maxDurationSeconds, 30);
  assert.equal(plan.unitCount, 1);
  assert.deepEqual(plan.units[0].sceneIds, ['01', '02', '03']);
  assert.equal(plan.units[0].requestedSeconds, 27);
  assert.deepEqual(plan.units[0].shots.map(shot => shot.requestedSeconds), [7, 8, 12]);
  assert.equal(plan.adapterPackingReady, true);
  assert.equal(plan.recommendedPacking.unproven, false);
});

test('a 15s model cannot pack 7+8+12 into one generation', () => {
  const plan = generationPlan(projectFrom(shotStory([7, 8, 12]), {
    video: { model: 'legacy-15s-model', resolution: '720p', maxConcurrent: 2, generateAudio: false },
  }));
  assert.equal(plan.capabilities.maxDurationSeconds, 15);
  assert.equal(plan.unitCount, 2);
  assert.deepEqual(plan.units[0].sceneIds, ['01', '02']);
  assert.equal(plan.units[0].requestedSeconds, 15);
  assert.deepEqual(plan.units[1].sceneIds, ['03']);
  assert.equal(plan.units[1].requestedSeconds, 12);
});

test('speaker change and new_space split generation units even when duration still fits', () => {
  const plan = generationPlan(projectFrom(shotStory([7, 8, 6], [
    { speaker: 'narrator' },
    { speaker: 'narrator', continuity: 'same_space' },
    { speaker: 'mama', continuity: 'new_space' },
  ])));
  assert.equal(plan.unitCount, 2);
  assert.deepEqual(plan.units[0].sceneIds, ['01', '02']);
  assert.deepEqual(plan.units[1].sceneIds, ['03']);
});

test('generation-plan command is read-only and review includes the packing plan', async () => {
  const story = read(new URL('../examples/china-toddler-sock/storyboard.json', import.meta.url));
  const project = projectFrom(story);
  const plan = await main(['generation-plan', project.root]);
  assert.equal(plan.shotCount, 5);
  assert.equal(plan.unitCount, 3);
  assert.deepEqual(plan.units[0].sceneIds, ['01', '02', '03']);
  assert.equal(plan.units.flatMap(unit => unit.sceneIds).join(','), '01,02,03,04,05');
  const review = await main(['review', project.root]);
  assert.equal(review.generationPlan.unitCount, plan.unitCount);
  assert.match(fs.readFileSync(path.join(project.root, 'outputs/story-review.html'), 'utf8'), /生成计划/);
});

test('Seedance execution packs skill-authored shots into one request and can chain a last frame only when asked', async () => {
  const story = read(new URL('../examples/china-toddler-sock/storyboard.json', import.meta.url));
  const project = projectFrom(story);
  const image = path.join(project.root, 'fixture.png');
  const lastFrame = path.join(project.root, 'last-frame.png');
  const audio = path.join(project.root, 'fixture.wav');
  const clip = path.join(project.root, 'fixture.mp4');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=360x640', '-frames:v', '1', image]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=360x640', '-frames:v', '1', lastFrame]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', audio]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-i', image, '-t', '3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  project.story.scenes[3].shot.chainPreviousLastFrame = true;
  write(path.join(project.root, 'storyboard.json'), project.story);
  const readyProject = openProject(project.root);
  const { confirmStory } = await import('./brief-fixture.mjs');
  confirmStory(readyProject);
  importAsset(readyProject, 'anchor', 'main', image); approve(readyProject, 'anchor', { confirm: true });
  for (const scene of readyProject.story.scenes) {
    importAsset(readyProject, 'image', scene.id, image);
    importAsset(readyProject, 'audio', scene.id, audio);
  }
  render(readyProject); approve(readyProject, 'preview', { confirm: true });
  authorize(readyProject, { videos: 2, seconds: 25 });
  const posts = [];
  const previousFetch = globalThis.fetch;
  const old = { ARK_API_KEY: process.env.ARK_API_KEY, ARK_BASE_URL: process.env.ARK_BASE_URL };
  process.env.ARK_API_KEY = 'test-only-not-a-real-key'; process.env.ARK_BASE_URL = 'https://fixture.invalid';
  globalThis.fetch = async (url, options = {}) => {
    if (options.method === 'POST') { posts.push(JSON.parse(options.body)); return Response.json({ id: `task-${posts.length}` }); }
    if (String(url).includes('/contents/')) return Response.json({ status: 'succeeded', content: { video_url: 'https://fixture.invalid/packed.mp4', last_frame_url: 'https://fixture.invalid/last-frame.png' } });
    if (String(url).includes('last-frame')) return new Response(fs.readFileSync(lastFrame));
    if (String(url).includes('http-only')) return new Response(fs.readFileSync(clip));
    return new Response(fs.readFileSync(clip));
  };
  try {
    const planned = plan(readyProject);
    assert.equal(planned.neededVideoRequests, 3);
    assert.equal(planned.neededVideoSeconds, 25);
    await submitVideo(readyProject, '03');
    assert.equal(posts.length, 1);
    assert.equal(posts[0].duration, 15);
    assert.equal(posts[0].return_last_frame, true);
    assert.match(posts[0].content[0].text, /exactly 3 shots/);
    assert.match(posts[0].content[0].text, /Shot 01 from 0s to 5s/);
    assert.match(posts[0].content[0].text, /Cut at 5s to shot 02/);
    assert.match(posts[0].content[0].text, /already decided/);
    await poll(readyProject);
    assert.ok(current(readyProject, 'clip', '01'));
    assert.ok(current(readyProject, 'clip', '02'));
    assert.ok(current(readyProject, 'clip', '03'));
    assert.equal(current(readyProject, 'clip', '04'), null);
    assert.equal(fs.existsSync(path.join(readyProject.root, 'assets/last-frames/03.png')), true);
    assessScene(readyProject, '03');
    reviewScene(readyProject, '03', 'pass', 'Pilot shot shows the sock reveal clearly.');
    approve(readyProject, 'pilot', { confirm: true });
    await submitVideo(readyProject, '04');
    assert.equal(posts.length, 2);
    const chained = posts[1].content[1].image_url.url;
    const lastFrameData = `data:image/png;base64,${fs.readFileSync(path.join(readyProject.root, 'assets/last-frames/03.png')).toString('base64')}`;
    assert.equal(chained, lastFrameData);
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(old)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
  }
});

test('non-HTTPS provider downloads are rejected', async () => {
  const { assertDownloadUrl } = await import('../skills/english-picturebook-video/scripts/media-api.mjs');
  assert.throws(() => assertDownloadUrl('http://fixture.invalid/clip.mp4'), /HTTPS/);
  assert.doesNotThrow(() => assertDownloadUrl('https://fixture.invalid/clip.mp4'));
});
