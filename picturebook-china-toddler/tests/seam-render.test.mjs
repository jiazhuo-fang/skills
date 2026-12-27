import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { read, write, openProject, run, probe, validate, fingerprint, current } from '../skills/english-picturebook-video/scripts/project.mjs';
import { importAsset, buildTimeline, render } from '../skills/english-picturebook-video/scripts/media.mjs';
import { approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { buildStoryReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { confirmStory } from './brief-fixture.mjs';
import { assessAll, reviewScene, assessFinal } from '../skills/english-picturebook-video/scripts/qa.mjs';

const storyPath = new URL('../examples/china-toddler-sock/storyboard.json', import.meta.url);
function pixel(file, seconds) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', seconds.toFixed(3),
    '-i', file, '-vf', 'crop=2:2:0:0,scale=1:1,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', '-'], { maxBuffer: 1024 * 1024 });
  assert.equal(result.status, 0, String(result.stderr));
  return [...result.stdout.subarray(0, 3)];
}
test('per-seam crossfade, dip-black, cut, dialogue-safe timeline and subtitle offsets', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'picturebook-seams-'));
  const story = read(storyPath);
  story.scenes = story.scenes.slice(0, 2);
  story.sceneCount = 2;
  if (story.contentCreation?.beatBoard) story.contentCreation.beatBoard = story.contentCreation.beatBoard.slice(0, 2);
  story.scenes[1].beat = 'resolve';
  story.scenes[1].shot.speechStartSeconds = .5;
  story.videoPlan.pilotSceneId = '01';
  story.scenes[1].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: .3 };
  assert.equal(validate(story).valid, true);
  write(path.join(root, 'storyboard.json'), story);
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', endingCard: false, minSceneSeconds: 1, pauseSeconds: .6, voice: { engine: 'import' }, captions: { burnIn: true }, audioMix: { duckMusic: true, musicGain: .12 } });
  const red = path.join(root, 'red.png'); const blue = path.join(root, 'blue.png');
  const audio = path.join(root, 'voice.wav');
  for (const [file, color] of [[red, 'red'], [blue, 'blue']])
    run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${color}:s=360x640`, '-frames:v', '1', file]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', audio]);
  const p = openProject(root);
  confirmStory(p); importAsset(p, 'anchor', 'main', red); approve(p, 'anchor', { confirm: true });
  importAsset(p, 'music', 'main', audio);
  importAsset(p, 'image', '01', red); importAsset(p, 'image', '02', blue);
  for (const scene of story.scenes) importAsset(p, 'audio', scene.id, audio);
  const timeline = buildTimeline(p, 'preview');
  assert.equal(timeline.transitions[0].durationSeconds, .3);
  assert.ok(Math.abs(timeline.totalDurationSeconds - (timeline.scenes[0].duration + timeline.scenes[1].duration - .3)) < .001);
  assert.ok(timeline.scenes[0].captionEnd < timeline.scenes[1].start);
  assert.ok(Math.abs(timeline.scenes[1].captionStart - timeline.scenes[0].end - .5) < .001);
  const result = render(p, 'preview');
  const mp4 = path.join(root, result.path);
  assert.ok(Math.abs(probe(mp4).duration - timeline.totalDurationSeconds) < .2);
  const mid = pixel(mp4, timeline.transitions[0].start + .15);
  assert.ok(mid[0] > 45 && mid[2] > 45, `crossfade should blend red/blue, got ${mid}`);
  const captions = fs.readFileSync(path.join(root, 'outputs/preview.en.srt'), 'utf8');
  assert.match(captions, /00:00:05,500 --> 00:00:06,680/);
  assert.ok(fs.existsSync(path.join(root, 'outputs/preview-segments/01.mp4')));

  p.story.scenes[1].shot.seamFromPrevious = { type: 'fadeblack', durationSeconds: .3 };
  const blackTimeline = buildTimeline(p, 'preview');
  const dip = render(p, 'preview');
  const black = pixel(path.join(root, dip.path), blackTimeline.transitions[0].start + .15);
  assert.ok(Math.max(...black) < 120, `fadeblack should dip toward black, got ${black}`);

  p.story.scenes[1].shot.seamFromPrevious = { type: 'wipeleft', durationSeconds: .3 };
  const wipe = render(p, 'preview');
  assert.ok(Math.abs(probe(path.join(root, wipe.path)).duration - blackTimeline.totalDurationSeconds) < .2);

  p.story.scenes[1].shot.seamFromPrevious = { type: 'cut', durationSeconds: 0 };
  const captionedCut = render(p, 'preview');
  assert.equal(captionedCut.verified, true);
  p.config.captions.burnIn = false;
  const cutTimeline = buildTimeline(p, 'preview');
  assert.ok(Math.abs(cutTimeline.totalDurationSeconds - (timeline.totalDurationSeconds + .3)) < .001);
  const cut = render(p, 'preview');
  assert.ok(Math.abs(probe(path.join(root, cut.path)).duration - cutTimeline.totalDurationSeconds) < .2);

  const slowAudio = path.join(root, 'slow-voice.wav');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4.5', slowAudio]);
  importAsset(p, 'audio', '02', slowAudio);
  p.story.scenes[1].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: .9 };
  assert.throws(() => buildTimeline(p, 'preview'), /overlap narration/);
  importAsset(p, 'audio', '02', audio);

  p.story.scenes[1].shot.seamFromPrevious = { type: 'cut', durationSeconds: 0 };
  const third = read(storyPath).scenes[2]; third.beat = 'resolve';
  p.story.scenes.push(third); p.story.sceneCount = 3;
  if (p.story.contentCreation?.beatBoard) p.story.contentCreation.beatBoard.push(read(storyPath).contentCreation.beatBoard[2]);
  const green = path.join(root, 'green.png');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=green:s=360x640', '-frames:v', '1', green]);
  importAsset(p, 'image', '03', green); importAsset(p, 'audio', '03', audio);
  p.story.scenes[2].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: .3 };
  assert.equal(validate(p.story).valid, true);
  const mixed = buildTimeline(p, 'preview');
  assert.deepEqual(mixed.transitions.map(seam => seam.type), ['cut', 'crossfade']);
  assert.ok(Math.abs(probe(path.join(root, render(p, 'preview').path)).duration - mixed.totalDurationSeconds) < .2);
  p.story.scenes[1].shot.seamFromPrevious = { type: 'crossfade', durationSeconds: .3 };
  p.story.scenes[2].shot.seamFromPrevious = { type: 'cut', durationSeconds: 0 };
  const reversed = buildTimeline(p, 'preview');
  assert.deepEqual(reversed.transitions.map(seam => seam.type), ['crossfade', 'cut']);
  assert.ok(Math.abs(probe(path.join(root, render(p, 'preview').path)).duration - reversed.totalDurationSeconds) < .2);
  confirmStory(p); approve(p, 'preview', { confirm: true });
  for (const [id, source] of [['01', red], ['02', blue], ['03', green]]) {
    const sampleClip = path.join(root, `${id}-clip.mp4`);
    run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-loop', '1', '-i', source, '-t', '1.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', sampleClip]);
    importAsset(p, 'clip', id, sampleClip);
  }
  assessAll(p);
  for (const scene of p.story.scenes) reviewScene(p, scene.id, 'pass', `Synthetic seam test ${scene.id}; human visual review not simulated.`);
  const final = render(p, 'final');
  assert.ok(Math.abs(probe(path.join(root, final.path)).duration - reversed.totalDurationSeconds) < .2);
  const finalQc = assessFinal(p);
  assert.equal(finalQc.final.seamThumbnails[0].type, 'crossfade');
  assert.ok(finalQc.final.seamThumbnails[0].middle);
  assert.equal(finalQc.final.seamThumbnails[1].type, 'cut');
  const clipFingerprint = fingerprint(p, 'clip', '02');
  p.story.scenes[1].shot.seamFromPrevious = { type: 'wipeleft', durationSeconds: .3 };
  p.story.scenes[1].shot.speechStartSeconds = .7;
  assert.equal(fingerprint(p, 'clip', '02'), clipFingerprint);
  assert.ok(current(p, 'clip', '02')); // An edit-only seam must not trigger paid video regeneration.
});
