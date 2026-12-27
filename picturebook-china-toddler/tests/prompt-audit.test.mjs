import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read, write, openProject, run } from '../skills/english-picturebook-video/scripts/project.mjs';
import { auditPrompts, buildImagePrompt, buildVideoPrompt } from '../skills/english-picturebook-video/scripts/prompt-contract.mjs';
import { main, approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { authorize } from '../skills/english-picturebook-video/scripts/provider.mjs';
import { importAsset } from '../skills/english-picturebook-video/scripts/media.mjs';
import { buildStoryReview, confirmReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { confirmStory, ensureConfirmedBrief } from './brief-fixture.mjs';

const source = new URL('../examples/china-toddler-tadpole/storyboard.json', import.meta.url);
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'picturebook-prompt-'));
  write(path.join(root, 'storyboard.json'), read(source));
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', voice: { engine: 'import' } });
  return openProject(root);
}
test('compiled v3 prompt audit covers image, camera, action, actor and asset-binding without uploading data', async () => {
  const p = fixture();
  const before = fs.existsSync(path.join(p.root, 'workflow-state.json'));
  const audit = auditPrompts(p);
  assert.equal(audit.valid, true);
  assert.equal(audit.scenes.length, 8);
  assert.equal(audit.storyTiming.plannedTotalSeconds, 44.2);
  assert.equal(audit.storyTiming.allNarrationMeasured, false);
  assert.equal(audit.readiness.paidImagesReady, false);
  assert.equal(audit.readiness.paidVideoReady, false);
  const pilot = audit.scenes[3];
  assert.equal(pilot.id, '04');
  assert.equal(pilot.speaker, 'duck');
  assert.equal(pilot.voice, 'en-US-GuyNeural');
  assert.equal(pilot.generateAudio, false);
  assert.equal(pilot.firstFrame.role, 'first_frame');
  assert.match(pilot.imagePrompt, /Opening state: Tadpole hovers beneath duck/);
  assert.match(pilot.videoPrompt, /Visible subjects: tadpole.*duck/);
  assert.match(pilot.videoPrompt, /Main action: Duck raises and lowers one feathered wing once/);
  assert.match(pilot.videoPrompt, /Camera: locked water-level view/);
  assert.match(pilot.videoPrompt, /Style and light: Original calm photoreal pond study/);
  assert.match(pilot.videoPrompt, /Restrictions: No slapstick fear; No human hands; No text/);
  assert.doesNotMatch(pilot.videoPrompt, /Avoid: No human hands|data:image\/png;base64/);
  assert.equal(buildImagePrompt(p, 'image', '04'), pilot.imagePrompt);
  assert.equal(buildVideoPrompt(p, '04'), pilot.videoPrompt);
  assert.equal((await main(['prompt-audit', p.root, '--scene', '04'])).scenes.length, 1);
  assert.equal(fs.existsSync(path.join(p.root, 'workflow-state.json')), before);
  assert.throws(() => authorize(p, { images: 1 }), /Approve the reviewed story/);

  const script = new URL('../skills/english-picturebook-video/scripts/export-manual-seedance-package.mjs', import.meta.url);
  run(process.execPath, [script.pathname, path.join(p.root, 'storyboard.json')]);
  const manual = fs.readFileSync(path.join(p.root, 'outputs/seedance-package.md'), 'utf8');
  assert.ok(manual.includes(pilot.imagePrompt));
  assert.ok(manual.includes(pilot.videoPrompt));
});

test('deterministic prompt contradictions block story approval and media grants', () => {
  const cases = [
    [s => { s.scenes[3].motionPrompt += ' Animate for 6 seconds.'; }, /motionPrompt must not specify seconds/],
    [s => { s.scenes[3].imagePrompt += ' Vertical 3:4 composition.'; }, /artRatio is 9:16/],
    [s => { s.scenes[3].motionPrompt += ' Cut to a second angle.'; }, /internal cut/],
  ];
  for (const [breakIt, expected] of cases) {
    const p = fixture();
    breakIt(p.story);
    assert.match(auditPrompts(p).blockers.join('\n'), expected);
    ensureConfirmedBrief(p); buildStoryReview(p); confirmReview(p, 'Test user confirmed the story review.'); approve(p, 'story-review', { confirm: true });
    assert.throws(() => approve(p, 'story', { confirm: true }), /prompt preflight failed/);
    assert.throws(() => authorize(p, { images: 1 }), /prompt-audit blockers/);
    assert.equal(p.state.grants.length, 0);
  }
  const nativeAudio = fixture();
  nativeAudio.config.video.generateAudio = true;
  assert.match(auditPrompts(nativeAudio).blockers.join('\n'), /may overwrite/);
});

test('real first-frame dimensions are checked before a v3 video request', () => {
  const p = fixture();
  const audio = path.join(p.root, 'voice.wav');
  const anchor = path.join(p.root, 'anchor.png');
  const square = path.join(p.root, 'square.png');
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', audio]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=360x640', '-frames:v', '1', anchor]);
  run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=400x400', '-frames:v', '1', square]);
  confirmStory(p);
  for (const scene of p.story.scenes) importAsset(p, 'audio', scene.id, audio);
  importAsset(p, 'anchor', 'main', anchor);
  importAsset(p, 'image', '04', square);
  assert.match(auditPrompts(p, '04').blockers.join('\n'), /first-frame image 400x400 differs/);
  importAsset(p, 'image', '04', anchor);
  assert.equal(auditPrompts(p, '04').valid, true);
  assert.equal(auditPrompts(p, '04').scenes[0].firstFrame.width, 360);
});

test('general schema prompts cannot hard-code seconds or a conflicting aspect ratio', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'picturebook-prompt-v2-'));
  const story = read(new URL('../examples/benny-and-the-apple/storyboard.json', import.meta.url));
  story.schemaVersion = 2;
  write(path.join(root, 'storyboard.json'), story);
  write(path.join(root, 'preferences.json'), { reviewMode: 'strict', voice: { engine: 'import' } });
  const p = openProject(root);
  assert.equal(auditPrompts(p).valid, true);
  p.story.scenes[0].motionPrompt += ' Animate for 5 seconds.';
  p.story.scenes[0].imagePrompt += ' Vertical 3:4 composition.';
  const audit = auditPrompts(p);
  assert.match(audit.blockers.join('\n'), /must not specify seconds/);
  assert.match(audit.blockers.join('\n'), /artRatio is 9:16/);
});
