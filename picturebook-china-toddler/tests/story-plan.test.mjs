import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read, write, openProject, sceneDuration, storyPlan, validate, run } from '../skills/english-picturebook-video/scripts/project.mjs';
import { importAsset } from '../skills/english-picturebook-video/scripts/media.mjs';
import { main, approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { buildStoryReview, confirmReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { confirmStory, ensureConfirmedBrief } from './brief-fixture.mjs';
import { authorize, generateImage } from '../skills/english-picturebook-video/scripts/provider.mjs';

const tadpole = new URL('../examples/china-toddler-tadpole/storyboard.json', import.meta.url);
test('eight-shot tadpole simulation forecasts total, joins, model requests and role handoff without media generation', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tadpole-plan-'));
  const story = read(tadpole);
  write(path.join(root, 'storyboard.json'), story);
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', pauseSeconds: .6, voice: { engine: 'import', rate: 135 } });
  const project = openProject(root);
  assert.equal(validate(project.story).valid, true);
  const plan = storyPlan(project);
  assert.equal(plan.sceneCount, 8);
  assert.equal(plan.plannedTotalSeconds, 44.2); // 44.5s planned shots - one 0.3s crossfade.
  assert.equal(plan.estimatedRequestedVideoSeconds, 47); // Provider bills whole requested seconds, not output duration.
  assert.equal(plan.allNarrationMeasured, false);
  assert.equal(plan.measuredTotalSeconds, null);
  assert.deepEqual(plan.blockers, []);
  assert.equal(plan.pilotSceneId, '04');
  assert.deepEqual(plan.scenes.map(s => s.speaker), ['tadpole', 'duck', 'tadpole', 'duck', 'tadpole', 'tadpole', 'mama', 'tadpole']);
  assert.ok(plan.scenes.every(s => s.plannedSeconds >= 4 && s.requestedVideoSeconds <= s.modelMaximumSeconds));
  assert.equal(plan.scenes[4].incomingSeconds, .3);
  assert.equal((await main(['story-plan', root])).plannedTotalSeconds, 44.2);
  assert.equal(fs.existsSync(path.join(root, 'workflow-state.json')), false); // Read-only planning; no task/grant.
  confirmStory(project);
  await assert.rejects(generateImage(project, 'anchor'), /measure every narration/);
  const beforeAudio = await main(['run', root, '--until', 'images']);
  assert.match(beforeAudio.nextAction, /Generate or import narration/);
  assert.equal(project.state.assets['anchor:main'], undefined);
  const voice = path.join(root, 'voice.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', voice]);
  for (const scene of project.story.scenes) importAsset(project, 'audio', scene.id, voice);
  assert.equal(sceneDuration(project, project.story.scenes[0]), 5.5); // v3 preserves the authored acting time.
  assert.equal(storyPlan(project).scenes[0].measuredSpeechSeconds, 1);
  assert.equal(storyPlan(project).allNarrationMeasured, true);
  assert.equal(storyPlan(project).measuredTotalSeconds, 44.2);
  assert.match((await main(['status', root])).nextAction, /character anchor/);
  const tooLong = path.join(root, 'too-long.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=31.5', tooLong]);
  importAsset(project, 'audio', '02', tooLong);
  assert.match(storyPlan(project).blockers.join('\n'), /02: .*exceeds 30s/);
  assert.match((await main(['run', root, '--until', 'images'])).nextAction, /Fix story timing/);
  assert.equal(project.state.assets['anchor:main'], undefined);
  importAsset(project, 'audio', '02', voice);
  assert.equal(storyPlan(project).blockers.length, 0);
});

test('unfilmable duration blocks story approval/grant before paid generation; legacy timing remains unchanged', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tadpole-bad-plan-'));
  const story = read(tadpole);
  story.scenes[0].durationSeconds = 30;
  story.scenes[0].shot.pacing.setupSeconds += 24.5;
  write(path.join(root, 'storyboard.json'), story);
  const project = openProject(root);
  assert.equal(validate(story).valid, true);
  const tooLong = path.join(root, 'too-long.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=31.5', tooLong]);
  importAsset(project, 'audio', '01', tooLong);
  assert.match(storyPlan(project).blockers.join('\n'), /exceeds 30s/);
  ensureConfirmedBrief(project); buildStoryReview(project); confirmReview(project, 'Test user confirmed the story review.'); approve(project, 'story-review', { confirm: true });
  assert.throws(() => approve(project, 'story', { confirm: true }), /preflight failed/);
  assert.throws(() => authorize(project, { videos: 1, seconds: 32 }), /story-plan blockers/);
  assert.equal(project.state.grants.length, 0);
  project.config.voice.engine = 'clip-audio';
  assert.match(storyPlan(project).blockers.join('\n'), /separate narration/);

  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'legacy-duration-'));
  const legacyStory = read(new URL('../examples/benny-and-the-apple/storyboard.json', import.meta.url));
  write(path.join(old, 'storyboard.json'), legacyStory);
  write(path.join(old, 'preferences.json'), { minSceneSeconds: 1, pauseSeconds: .5, voice: { engine: 'import' } });
  const voice = path.join(old, 'voice.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', voice]);
  const legacy = openProject(old); importAsset(legacy, 'audio', '01', voice);
  assert.equal(sceneDuration(legacy, legacy.story.scenes[0]), 1.5);
});
