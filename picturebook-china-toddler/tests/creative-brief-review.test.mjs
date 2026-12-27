import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { read, write, openProject } from '../skills/english-picturebook-video/scripts/project.mjs';
import { inferCreativeBrief } from '../skills/english-picturebook-video/scripts/creative-brief.mjs';
import { main, approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';
import { narrate } from '../skills/english-picturebook-video/scripts/media.mjs';
import { loadEnv, redact, secretsFilePath } from '../skills/english-picturebook-video/scripts/secrets.mjs';
import { listChannels, resolveChannelId } from '../skills/english-picturebook-video/scripts/provider.mjs';

test('classical poem requests infer Chinese rather than defaulting to English', () => {
  const brief = inferCreativeBrief('帮我做静夜思的古诗创作视频');
  assert.equal(brief.sourceWork, '静夜思');
  assert.equal(brief.language.spoken, 'zh-CN');
  assert.equal(brief.language.captions, 'zh-CN');
  assert.equal(brief.audience.profile, 'classical-poem');
  assert.equal(brief.audience.age, 'unspecified');
  assert.match(brief.characters.preference, /诗中意象/);
  assert.ok(brief.inferred.includes('language'));
  assert.equal(brief.requirements.sourceWork.text.includes('床前明月光'), true);
  assert.ok(brief.missingRequirements.some(item => item.includes('受众年龄')));
  assert.equal(brief.openQuestions.some(item => item.includes('外形')), false);
  assert.equal(brief.openQuestions.some(item => item.includes('受众年龄')), true);
});

test('a 2-4 poem request keeps the child age instead of defaulting to family', () => {
  const brief = inferCreativeBrief('帮我给2-4岁小朋友做静夜思的古诗动画');
  assert.equal(brief.audience.profile, 'classical-poem');
  assert.equal(brief.audience.age, '2-4');
  assert.equal(brief.missingRequirements.length, 0);
});

test('recording poem audience age still keeps the classical-poem profile', () => {
  const brief = inferCreativeBrief('帮我给2-4岁小朋友做《静夜思》的古诗动画', { audienceAge: '2-4' });
  assert.equal(brief.audience.age, '2-4');
  assert.equal(brief.audience.profile, 'classical-poem');
  assert.match(brief.characters.preference, /诗中意象/);
  assert.equal(brief.missingRequirements.length, 0);
});

test('explicit English picturebook requests keep English narration with Chinese captions', () => {
  const brief = inferCreativeBrief('帮我做一条小兔子找妈妈的英文绘本视频');
  assert.equal(brief.language.spoken, 'en');
  assert.equal(brief.language.captions, 'en+zh-CN');
  assert.match(brief.characters.preference, /兔子/);
});

test('user language override wins over inference', () => {
  const brief = inferCreativeBrief('帮我做静夜思的古诗创作视频', { spokenLanguage: 'en', captionLanguage: 'en+zh-CN', languageMode: 'english-with-chinese-captions' });
  assert.equal(brief.language.spoken, 'en');
  assert.ok(brief.userProvided.includes('language'));
});

test('Chinese toddler requests keep Chinese as the home language and English as an added phrase', () => {
  const brief = inferCreativeBrief('给中国2-3岁宝宝做找袜子的亲子视频');
  assert.equal(brief.audience.profile, 'china-toddler-2-3');
  assert.equal(brief.language.spoken, 'en');
  assert.equal(brief.language.captions, 'zh-CN');
  assert.equal(brief.language.mode, 'chinese-home-with-english-phrase');
});

test('explicit pure-Chinese toddler requests stay Chinese-only', () => {
  const brief = inferCreativeBrief('给中国2-3岁宝宝做纯中文找袜子视频，不要英语');
  assert.equal(brief.language.spoken, 'zh-CN');
  assert.equal(brief.language.captions, 'zh-CN');
});

test('story review package is required before story approval and video work', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-review-'));
  await main(['init', root, '--title', 'Quiet Night', '--request', '帮我做静夜思的古诗创作视频', '--audience-age', 'family']);
  const brief = read(path.join(root, 'brief.json'));
  assert.equal(brief.creativeBrief.language.spoken, 'zh-CN');
  write(path.join(root, 'storyboard.json'), read(new URL('../examples/benny-and-the-apple/storyboard.json', import.meta.url)));
  const project = openProject(root);
  assert.throws(() => approve(project, 'story', { confirm: true }), /story review|brief/);
  const review = await main(['review', root]);
  assert.equal(review.files.html, 'outputs/story-review.html');
  assert.equal(review.files.canvas, 'outputs/story-review.canvas.tsx');
  assert.equal(fs.existsSync(path.join(root, 'outputs/story-review.html')), true);
  assert.equal(fs.existsSync(path.join(root, 'outputs/story-review.canvas.tsx')), true);
  assert.equal(fs.existsSync(path.join(root, 'outputs/story-review-delivery.json')), true);
  assert.match(fs.readFileSync(path.join(root, 'outputs/story-review.html'), 'utf8'), /确认前不会进入 AI 视频创作/);
  assert.match(fs.readFileSync(path.join(root, 'outputs/story-review.html'), 'utf8'), /开头、结尾和成长点/);
  assert.match(fs.readFileSync(path.join(root, 'outputs/story-review.html'), 'utf8'), /作品原文/);
  assert.match(fs.readFileSync(path.join(root, 'outputs/story-review.html'), 'utf8'), /目标用户分析/);
  await assert.rejects(main(['brief', root, '--confirm']), /user-note/);
  await main(['brief', root, '--confirm', '--user-note', '语言和原文可以，按这个方向写。']);
  assert.throws(() => approve(openProject(root), 'story-review', { confirm: true }), /does not fit|classical-poem|静夜思|user/);
  write(path.join(root, 'storyboard.json'), read(new URL('../examples/jingyesi/storyboard.json', import.meta.url)));
  const poemReview = await main(['review', root]);
  assert.throws(() => approve(openProject(root), 'story', { confirm: true }), /story-review confirmation|user/);
  assert.throws(() => approve(openProject(root), 'story-review'), /--confirm/);
  assert.throws(() => approve(openProject(root), 'story-review', { confirm: true }), /confirm-review|user/);
  assert.throws(() => narrate(openProject(root)), /reviewed story/);
  await assert.rejects(main(['approve', root, '--stage', 'story-review']), /--confirm/);
  await main(['confirm-review', root, '--user-note', '分镜可以，按这个做。']);
  approve(openProject(root), 'story-review', { confirm: true });
  approve(openProject(root), 'story', { confirm: true });
  assert.equal(openProject(root).state.approvals['story-review'], poemReview.storyKey);
});

test('generic poem requests cannot confirm until the work and original text are recorded', async () => {
  const brief = inferCreativeBrief('帮我做一首古诗动画');
  assert.equal(brief.audience.profile, 'classical-poem');
  assert.ok(brief.missingRequirements.length > 0);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poem-missing-'));
  await main(['init', root, '--title', 'Poem', '--request', '帮我做一首古诗动画']);
  await assert.rejects(main(['brief', root, '--confirm', '--user-note', '先按古诗做。']), /must-fill|具体作品|原文|受众年龄/);
});

test('quoted original titles are themes, not source works', () => {
  const brief = inferCreativeBrief('帮我做一个「偷藏月亮的小狐狸」的英文绘本视频');
  assert.equal(brief.sourceWork, null);
  assert.equal(brief.direction.theme, '偷藏月亮的小狐狸');
});

test('general projects default to strict review', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'strict-default-'));
  await main(['init', root, '--title', 'Strict Default']);
  assert.equal(openProject(root).config.reviewMode, 'strict');
  assert.equal(openProject(root).config.endingCard, false);
});

test('channel selection stays local and doctor never returns secret values', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'channel-select-'));
  await main(['init', root, '--title', 'Channel Test']);
  const listed = await main(['channels']);
  assert.deepEqual(listed.channels.map(item => item.id).sort(), ['local-motion-book', 'manual', 'seedance']);
  const selected = await main(['channel', root, '--set', 'seedance']);
  assert.equal(selected.channel, 'seedance');
  assert.equal(resolveChannelId(openProject(root)), 'seedance');
  process.env.ARK_API_KEY = 'super-secret-image-key';
  try {
    const doctor = await main(['doctor', root]);
    const dumped = JSON.stringify(doctor);
    assert.equal(dumped.includes('super-secret-image-key'), false);
    assert.equal(doctor.credentialsPresent.image, true);
    assert.equal(doctor.channel, 'seedance');
    assert.equal(redact('failed with super-secret-image-key'), 'failed with [redacted:ARK_API_KEY]');
  } finally {
    delete process.env.ARK_API_KEY;
  }
  assert.equal(listChannels().some(item => item.id === 'seedance'), true);
});

test('scripts load credentials from ~/.picturebook-video.env and never echo the secret', async () => {
  const secretFile = path.join(os.tmpdir(), `picturebook-video-env-${process.pid}`);
  const previousOverride = process.env.PICTUREBOOK_VIDEO_ENV;
  const oldKey = process.env.ARK_API_KEY;
  process.env.PICTUREBOOK_VIDEO_ENV = secretFile;
  if (oldKey) delete process.env.ARK_API_KEY;
  fs.writeFileSync(secretFile, 'ARK_API_KEY=home-file-secret-value\n');
  try {
    assert.equal(secretsFilePath(), secretFile);
    loadEnv();
    assert.equal(process.env.ARK_API_KEY, 'home-file-secret-value');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'home-secrets-'));
    await main(['init', root, '--title', 'Secret File']);
    await main(['channel', root, '--set', 'seedance']);
    const doctor = await main(['doctor', root]);
    const dumped = JSON.stringify(doctor);
    assert.equal(dumped.includes('home-file-secret-value'), false);
    assert.equal(doctor.secretsFile.present, true);
    assert.equal(doctor.secretsFile.fileName, '.picturebook-video.env');
    assert.equal(doctor.credentialsPresent.image, true);
  } finally {
    fs.rmSync(secretFile, { force: true });
    if (previousOverride === undefined) delete process.env.PICTUREBOOK_VIDEO_ENV;
    else process.env.PICTUREBOOK_VIDEO_ENV = previousOverride;
    if (oldKey) process.env.ARK_API_KEY = oldKey;
    else delete process.env.ARK_API_KEY;
  }
});
