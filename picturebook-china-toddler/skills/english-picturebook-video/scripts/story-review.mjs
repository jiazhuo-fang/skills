import fs from 'node:fs';
import path from 'node:path';
import { requireValid, storyKey, write, read } from './project.mjs';
import { briefSummary } from './creative-brief.mjs';
import { generationPlan } from './generation-plan.mjs';
import { requestFit } from './request-fit.mjs';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function sceneExplanation(scene, brief) {
  const spoken = brief?.language?.spoken || 'en';
  const line = spoken.startsWith('zh') ? (scene.chinese || scene.english) : scene.english;
  const shot = scene.shot || {};
  return {
    id: scene.id,
    title: scene.title,
    beat: scene.beat || null,
    speaker: scene.speaker || null,
    spokenLine: line,
    english: scene.english,
    chinese: scene.chinese,
    durationSeconds: scene.durationSeconds,
    whatHappens: shot.visibleAction || scene.motionPrompt,
    whyThisBeat: shot.viewerShouldNotice || scene.title,
    startState: shot.startState || null,
    endState: shot.endState || null,
    shotSize: shot.shotSize || shot.framing || null,
    cameraAngle: shot.cameraAngle || null,
    camera: shot.camera || null,
    screenDirection: shot.screenDirection || null,
    blocking: shot.blocking || null,
    floorMarks: shot.floorMarks || null,
    sound: shot.sound || null,
    aiRisk: shot.aiRisk || null,
    fallback: shot.fallback || null,
    caregiverCue: scene.interaction?.caregiverCue || null,
  };
}

export function buildStoryReview(project) {
  requireValid(project);
  const brief = read(path.join(project.root, 'brief.json'), {});
  const creative = brief.creativeBrief || null;
  const scenes = project.story.scenes.map(scene => sceneExplanation(scene, creative));
  const review = {
    schemaVersion: 1,
    storyKey: storyKey(project),
    title: project.story.title,
    generatedAt: new Date().toISOString(),
    confirmationRequired: true,
    nextStep: 'Present this review, collect confirmation or edits, and only then approve the story for image or video work.',
    creativeBrief: creative ? briefSummary(creative) : null,
    delivery: {
      mode: creative?.deliveryMode || (project.story.schemaVersion === 3 ? 'caregiver-reference' : 'family-picturebook'),
      openingHook: scenes[0]?.whyThisBeat || scenes[0]?.whatHappens || null,
      endingBeat: scenes.at(-1)?.whyThisBeat || scenes.at(-1)?.whatHappens || null,
      coverTitle: project.story.title,
      growthTakeaway: project.story.learningGoal || project.story.creativeIntent?.developmentGoal || project.story.creativeIntent?.observableResponse || null,
    },
    story: {
      profile: project.story.profile,
      sceneCount: project.story.scenes.length,
      visualBible: project.story.visualBible,
      learningGoal: project.story.learningGoal || project.story.creativeIntent?.developmentGoal || null,
    },
    contentCreation: project.story.contentCreation || null,
    scenes,
    generationPlan: generationPlan(project),
    requestFit: requestFit(project),
    requestFitChecklist: [
      '剧本语言是否就是简报确认的讲述语言？',
      '受众和故事类型是否匹配：绘本、古诗，还是幼儿家长参考？',
      '如果点名了作品，原文、意象和讲述方式是否还在？',
    ],
    questions: [
      '语言和字幕是否符合这次需求？',
      '主角、场景和情节是否就是你想要的？',
      '有哪一镜需要改台词、动作或顺序？',
      '当前镜头合成计划是否可以接受？',
      '开头是否立刻能看懂，结尾是否收在故事结果上？',
      '看完后，观众能带走哪一个清楚的成长点或可复用动作？',
      '封面标题和第一镜是否对得上，字幕会不会挡住关键动作？',
      '拿掉诗句和字幕后，目标年龄的孩子还能不能指出发生了什么？',
      '人物有没有具体名字、外形和可模仿的动作？布景平面是否锁住了该看的东西？',
    ],
  };
  const outputDir = path.join(project.root, 'outputs');
  fs.mkdirSync(outputDir, { recursive: true });
  write(path.join(outputDir, 'story-review.json'), review);
  fs.writeFileSync(path.join(outputDir, 'story-review.html'), renderReviewHtml(review), 'utf8');
  fs.writeFileSync(path.join(outputDir, 'story-review.canvas.tsx'), renderReviewCanvas(review), 'utf8');
  const delivery = {
    schemaVersion: 1,
    storyKey: review.storyKey,
    deliveredAt: new Date().toISOString(),
    files: {
      json: 'outputs/story-review.json',
      html: 'outputs/story-review.html',
      canvas: 'outputs/story-review.canvas.tsx',
    },
    nextStep: 'Present the canvas animation and scene explanation, then wait for the user to confirm or request edits.',
  };
  write(path.join(outputDir, 'story-review-delivery.json'), delivery);
  return {
    ...review,
    files: delivery.files,
    reviewDelivery: delivery,
  };
}

export function currentStoryReview(project) {
  const file = path.join(project.root, 'outputs/story-review.json');
  if (!fs.existsSync(file)) return null;
  const review = read(file, null);
  return review?.storyKey === storyKey(project) ? review : null;
}

export function currentStoryReviewDelivery(project) {
  const file = path.join(project.root, 'outputs/story-review-delivery.json');
  if (!fs.existsSync(file)) return null;
  const delivery = read(file, null);
  const canvas = path.join(project.root, 'outputs/story-review.canvas.tsx');
  const html = path.join(project.root, 'outputs/story-review.html');
  if (delivery?.storyKey !== storyKey(project)) return null;
  if (!fs.existsSync(canvas) || !fs.existsSync(html)) return null;
  return delivery;
}

export function currentReviewConfirmation(project) {
  const confirmation = project.state.reviewConfirmation;
  return confirmation?.storyKey === storyKey(project) && String(confirmation.userNote || '').trim().length >= 4
    ? confirmation
    : null;
}

export function confirmReview(project, userNote) {
  if (!currentStoryReview(project)) throw new Error('Generate a current story review before recording user confirmation.');
  if (!currentStoryReviewDelivery(project)) throw new Error('Deliver the story review canvas before recording user confirmation.');
  if (typeof userNote !== 'string' || userNote.trim().length < 4)
    throw new Error('confirm-review requires --user-note with the user\'s own confirmation words.');
  project.state.reviewConfirmation = {
    storyKey: storyKey(project),
    userNote: userNote.trim(),
    confirmedAt: new Date().toISOString(),
  };
  project.save();
  return project.state.reviewConfirmation;
}

function renderReviewCanvas(review) {
  const payload = JSON.stringify(review, null, 2);
  return `import { Button, Callout, Card, CardBody, CardHeader, H1, H2, Pill, Row, Stack, Text, useEffect, useHostTheme, useState } from "cursor/canvas";

const review = ${payload};

export default function StoryReviewCanvas() {
  const theme = useHostTheme();
  const scenes = review.scenes || [];
  const pack = review.contentCreation || {};
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const scene = scenes[index] || scenes[0];
  useEffect(() => {
    if (!playing || scenes.length < 2) return undefined;
    const wait = Math.max(2000, Number(scene?.durationSeconds || 3) * 1000);
    const timer = setTimeout(() => setIndex(current => (current + 1) % scenes.length), wait);
    return () => clearTimeout(timer);
  }, [playing, index, scenes.length, scene?.durationSeconds]);
  const brief = review.creativeBrief;
  const units = review.generationPlan?.units || [];
  return (
    <Stack gap={16}>
      <H1>{review.title} · 剧本审核</H1>
      <Text tone="secondary">确认前不会进入图片或视频创作。先看目标用户、导演架构、逐镜讲解和镜头合成计划。</Text>
      <Callout tone="warning" title="等待你确认">看完后请直接回复确认，或指出要改的语言、角色、情节或某一镜。</Callout>
      <Card>
        <CardHeader>创作偏好</CardHeader>
        <CardBody>
          <Stack gap={8}>
            <Text>语言：{brief?.spokenLanguage || "未记录"} · 字幕：{brief?.captionLanguage || "未记录"}</Text>
            <Text>受众：{brief?.audience?.age || "未确认"} / {brief?.audience?.profile || "未记录"}</Text>
            <Text>角色偏好：{brief?.characters || "审核时确认"}</Text>
            <Text>角色提案：{brief?.proposals?.characterLook || "审核时确认"}</Text>
            <Text>作品原文：{brief?.requirements?.sourceWork?.text || "本次不是改编作品，或原文尚未记录"}</Text>
            <Text>开头：{review.delivery?.openingHook || ""}</Text>
            <Text>结尾：{review.delivery?.endingBeat || ""}</Text>
            <Text>可带走的一点：{review.delivery?.growthTakeaway || ""}</Text>
          </Stack>
        </CardBody>
      </Card>
      <Card>
        <CardHeader>目标用户与导演阐述</CardHeader>
        <CardBody>
          <Stack gap={8}>
            <Text>孩子：{pack.audienceAnalysis?.childProfile || ""}</Text>
            <Text>家长：{pack.audienceAnalysis?.caregiverProfile || ""}</Text>
            <Text>灵感：{pack.audienceAnalysis?.inspiration || ""}</Text>
            <Text>主题：{pack.directorStatement?.theme || ""}</Text>
            <Text>孩子能抓住的：{pack.directorStatement?.childGrasp || ""}</Text>
            <Text>剧情主干：{pack.storySpine || ""}</Text>
          </Stack>
        </CardBody>
      </Card>
      <Card>
        <CardHeader>布景、人物和节拍</CardHeader>
        <CardBody>
          <Stack gap={8}>
            <Text>平面：{pack.worldBible?.floorPlan || ""}</Text>
            <Text>机位：{pack.worldBible?.cameraSide || ""}</Text>
            {(pack.characterBible || []).map(character => (
              <Text key={character.name}>{character.name}：{character.visualDescription} 想要{character.want}；阻碍是{character.obstacle}</Text>
            ))}
            {(pack.beatBoard || []).map(beat => (
              <Text key={beat.id}>{beat.id} · 转折：{beat.turn} · 孩子可指：{beat.childCanPointTo}</Text>
            ))}
          </Stack>
        </CardBody>
      </Card>
      <Card>
        <CardHeader trailing={<Pill tone="info">{scene ? \`第 \${index + 1} / \${scenes.length} 镜\` : "无分镜"}</Pill>}>分镜动画讲解</CardHeader>
        <CardBody>
          {scene ? (
            <Stack gap={8}>
              <H2>{scene.title}</H2>
              <Text weight="semibold">{scene.spokenLine}</Text>
              <Text>这一镜发生什么：{scene.whatHappens}</Text>
              <Text>观众要看懂什么：{scene.whyThisBeat}</Text>
              {scene.shotSize ? <Text>景别：{scene.shotSize}</Text> : null}
              {scene.blocking ? <Text>调度：{scene.blocking}</Text> : null}
              {scene.floorMarks ? <Text tone="secondary">站位：{scene.floorMarks}</Text> : null}
              {scene.startState ? <Text tone="secondary">开始：{scene.startState}</Text> : null}
              {scene.endState ? <Text tone="secondary">结束：{scene.endState}</Text> : null}
              <Row gap={8}>
                <Button variant="secondary" onClick={() => setIndex(current => (current - 1 + scenes.length) % scenes.length)}>上一镜</Button>
                <Button variant="primary" onClick={() => setPlaying(value => !value)}>{playing ? "暂停" : "播放"}</Button>
                <Button variant="secondary" onClick={() => setIndex(current => (current + 1) % scenes.length)}>下一镜</Button>
              </Row>
            </Stack>
          ) : <Text>还没有可播放的分镜。</Text>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader>镜头合成计划</CardHeader>
        <CardBody>
          <Stack gap={8}>
            <Text>Skill 先判断哪些分镜可以合成，再写成一段多镜头文本交给 Seedance。</Text>
            {units.map(unit => (
              <Text key={unit.id}>{unit.id} · {(unit.sceneIds || []).join(" + ")} · {unit.requestedSeconds}s / {unit.maxDurationSeconds}s</Text>
            ))}
          </Stack>
        </CardBody>
      </Card>
      <div style={{ color: theme.text.secondary, fontSize: 12 }}>审核包与当前剧本绑定。改剧本后必须重新生成并再次确认。</div>
    </Stack>
  );
}
`;
}

function renderReviewHtml(review) {
  const brief = review.creativeBrief;
  const pack = review.contentCreation || {};
  const audience = pack.audienceAnalysis || {};
  const director = pack.directorStatement || {};
  const world = pack.worldBible || {};
  const sceneCards = review.scenes.map((scene, index) => `
    <article class="scene" data-index="${index}">
      <p class="kicker">第 ${index + 1} 镜 · ${escapeHtml(scene.id)}${scene.beat ? ` · ${escapeHtml(scene.beat)}` : ''}</p>
      <h2>${escapeHtml(scene.title)}</h2>
      <p class="line">${escapeHtml(scene.spokenLine)}</p>
      <p class="sub">${escapeHtml(scene.chinese && scene.english ? `${scene.english} / ${scene.chinese}` : '')}</p>
      <dl>
        <div><dt>这一镜发生什么</dt><dd>${escapeHtml(scene.whatHappens)}</dd></div>
        <div><dt>观众要看懂什么</dt><dd>${escapeHtml(scene.whyThisBeat)}</dd></div>
        ${scene.shotSize ? `<div><dt>景别 / 角度</dt><dd>${escapeHtml(scene.shotSize)}${scene.cameraAngle ? ` · ${escapeHtml(scene.cameraAngle)}` : ''}</dd></div>` : ''}
        ${scene.camera ? `<div><dt>镜头</dt><dd>${escapeHtml(scene.camera)}</dd></div>` : ''}
        ${scene.screenDirection ? `<div><dt>画面方向</dt><dd>${escapeHtml(scene.screenDirection)}</dd></div>` : ''}
        ${scene.blocking ? `<div><dt>调度</dt><dd>${escapeHtml(scene.blocking)}</dd></div>` : ''}
        ${scene.floorMarks ? `<div><dt>站位</dt><dd>${escapeHtml(scene.floorMarks)}</dd></div>` : ''}
        ${scene.startState ? `<div><dt>开始</dt><dd>${escapeHtml(scene.startState)}</dd></div>` : ''}
        ${scene.endState ? `<div><dt>结束</dt><dd>${escapeHtml(scene.endState)}</dd></div>` : ''}
        ${scene.sound ? `<div><dt>声音</dt><dd>${escapeHtml(scene.sound)}</dd></div>` : ''}
        ${scene.aiRisk ? `<div><dt>生成风险</dt><dd>${escapeHtml(scene.aiRisk)}</dd></div>` : ''}
        ${scene.fallback ? `<div><dt>退路</dt><dd>${escapeHtml(scene.fallback)}</dd></div>` : ''}
        ${scene.caregiverCue ? `<div><dt>家长可以怎么接</dt><dd>${escapeHtml(scene.caregiverCue)}</dd></div>` : ''}
      </dl>
    </article>`).join('\n');
  const reasons = brief?.reasons ? Object.entries(brief.reasons).map(([key, value]) => `<li><strong>${escapeHtml(key)}</strong>：${escapeHtml(value)}</li>`).join('') : '';
  const characterCards = (pack.characterBible || []).map(character => `<article class="subcard"><h3>${escapeHtml(character.name)}</h3><p>${escapeHtml(character.visualDescription)}</p><p>外形锁：${escapeHtml(character.silhouette)}</p><p>想要：${escapeHtml(character.want)}</p><p>阻碍：${escapeHtml(character.obstacle)}</p><p>变化：${escapeHtml(character.arc)}</p></article>`).join('');
  const beatCards = (pack.beatBoard || []).map(beat => `<li><strong>${escapeHtml(beat.id)}</strong> 想要：${escapeHtml(beat.want)}；阻碍：${escapeHtml(beat.obstacle)}；转折：${escapeHtml(beat.turn)}；孩子可指：${escapeHtml(beat.childCanPointTo)}</li>`).join('');
  const marks = (world.marks || []).map(mark => `<li><strong>${escapeHtml(mark.label)}</strong> · ${escapeHtml(mark.place)}</li>`).join('');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(review.title)} · 剧本审核</title>
  <style>
    :root { color-scheme: light; --bg:#f6f1e8; --ink:#2b241c; --muted:#6d6256; --card:#fffaf3; --line:#e4d8c8; --accent:#9a4b2f; }
    * { box-sizing: border-box; }
    body { margin:0; font: 16px/1.55 "PingFang SC", "Noto Sans SC", sans-serif; background:var(--bg); color:var(--ink); }
    main { max-width: 880px; margin: 0 auto; padding: 32px 20px 64px; }
    h1 { font-size: 28px; margin: 0 0 8px; }
    .lead, .muted { color: var(--muted); }
    .panel, .scene, .subcard { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 20px; margin: 16px 0; }
    .subcard { margin: 12px 0; padding: 14px; }
    .grid { display:grid; gap: 12px; }
    .stage { min-height: 280px; }
    .scene { display:none; }
    .scene.active { display:block; animation: rise .45s ease; }
    .kicker { color: var(--accent); font-size: 13px; letter-spacing: .04em; margin: 0 0 8px; }
    .line { font-size: 22px; margin: 8px 0; }
    .sub { color: var(--muted); }
    dl { display:grid; gap: 10px; }
    dt { font-size: 12px; color: var(--muted); }
    dd { margin: 2px 0 0; }
    .controls { display:flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
    button { border: 1px solid var(--line); background: white; border-radius: 999px; padding: 8px 14px; cursor: pointer; }
    @keyframes rise { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  </style>
</head>
<body>
  <main>
    <p class="kicker">剧本审核 · 确认前不会进入 AI 视频创作</p>
    <h1>${escapeHtml(review.title)}</h1>
    <p class="lead">先看目标用户、导演架构、布景人物和逐镜讲解。确认剧情符合预期后，再进入画面和视频制作。你可以随时指出要改的语言、角色或某一镜。</p>
    <section class="panel">
      <h2>创作偏好</h2>
      ${brief ? `<p>语言：${escapeHtml(brief.spokenLanguage)} · 字幕：${escapeHtml(brief.captionLanguage)}</p>
      <p>受众：${escapeHtml(brief.audience?.age)} / ${escapeHtml(brief.audience?.profile)}</p>
      <p>角色偏好：${escapeHtml(brief.characters)}</p>
      <p>角色提案：${escapeHtml(brief.proposals?.characterLook || '审核时确认')}</p>
      <p>发布：${escapeHtml(brief.deliveryMode || review.delivery?.mode || '')}</p>
      <p>背景事实：${escapeHtml(brief.background || '无额外用户事实，细节由模型提案')}</p>
      <p>作品原文：${escapeHtml(brief.requirements?.sourceWork?.text || '本次不是改编作品，或原文尚未记录')}</p>
      <p>作者：${escapeHtml(brief.requirements?.sourceWork?.author || '')}</p>
      <p>推断项：${escapeHtml((brief.inferred || []).join('、') || '无')}</p>
      <ul>${reasons}</ul>
      ${(brief.missingRequirements || []).length ? `<h3>还缺的必补要素</h3><ul>${brief.missingRequirements.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}
      ${(brief.openQuestions || []).length ? `<h3>还需要确认的方向</h3><ul>${brief.openQuestions.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>` : ''}` : '<p>这次还没有写入创作简报。请先根据用户需求补齐语言、角色和背景。</p>'}
    </section>
    <section class="panel">
      <h2>目标用户分析</h2>
      <p>孩子：${escapeHtml(audience.childProfile || '')}</p>
      <p>家长：${escapeHtml(audience.caregiverProfile || '')}</p>
      <p>感官：${escapeHtml(audience.sensory || '')}</p>
      <p>注意：${escapeHtml(audience.attention || '')}</p>
      <p>认知：${escapeHtml(audience.cognition || '')}</p>
      <p>情绪：${escapeHtml(audience.emotion || '')}</p>
      <p>语言：${escapeHtml(audience.language || '')}</p>
      <p>生活迁移：${escapeHtml(audience.lifeTransfer || '')}</p>
      <p>创作灵感：${escapeHtml(audience.inspiration || '')}</p>
    </section>
    <section class="panel">
      <h2>导演阐述</h2>
      <p>主题：${escapeHtml(director.theme || '')}</p>
      <p>核心情绪：${escapeHtml(director.coreEmotion || '')}</p>
      <p>孩子能抓住的：${escapeHtml(director.childGrasp || '')}</p>
      <p>风格理由：${escapeHtml(director.styleRationale || '')}</p>
      <p>剧情主干：${escapeHtml(pack.storySpine || '')}</p>
    </section>
    <section class="panel">
      <h2>布景平面</h2>
      <p>${escapeHtml(world.floorPlan || '')}</p>
      <p>光线和颜色：${escapeHtml(world.lightAndColor || '')}</p>
      <p>机位：${escapeHtml(world.cameraSide || '')}</p>
      <p>孩子可指的东西：${escapeHtml((world.pointableObjects || []).join('、'))}</p>
      ${marks ? `<ul>${marks}</ul>` : ''}
    </section>
    <section class="panel">
      <h2>人物设定</h2>
      <div class="grid">${characterCards}</div>
    </section>
    <section class="panel">
      <h2>节拍板</h2>
      <ol>${beatCards}</ol>
      ${pack.caregiverGuide ? `<p>看前：${escapeHtml(pack.caregiverGuide.before)}</p><p>看时：${escapeHtml(pack.caregiverGuide.during)}</p><p>看后：${escapeHtml(pack.caregiverGuide.after)}</p><p>离开屏幕：${escapeHtml(pack.caregiverGuide.offscreenPlay)}</p>` : ''}
    </section>
    <section class="panel">
      <h2>开头、结尾和成长点</h2>
      <p>开头：${escapeHtml(review.delivery?.openingHook || '')}</p>
      <p>结尾：${escapeHtml(review.delivery?.endingBeat || '')}</p>
      <p>封面标题：${escapeHtml(review.delivery?.coverTitle || review.title)}</p>
      <p>可带走的一点：${escapeHtml(review.delivery?.growthTakeaway || '请在审核时补上一个看得见的成长点或可复用动作。')}</p>
    </section>
    <section class="panel">
      <h2>生成计划</h2>
      <p>Skill 先判断哪些分镜可以合成，再写成一段多镜头文本交给 Seedance。每镜时长保持分镜原值。</p>
      <ul>${(review.generationPlan?.units || []).map(unit => `<li>${escapeHtml(unit.id)} · ${escapeHtml(unit.sceneIds.join(' + '))} · ${escapeHtml(String(unit.requestedSeconds))}s / ${escapeHtml(String(unit.maxDurationSeconds))}s${unit.splitReason && unit.splitReason !== 'opening' ? ` · ${escapeHtml(unit.splitReason)}` : ''}</li>`).join('')}</ul>
      <p class="muted">${escapeHtml(review.generationPlan?.note || '')}</p>
      <p class="muted">${escapeHtml(review.generationPlan?.recommendedPacking?.note || '')}</p>
    </section>
    <section class="panel">
      <h2>需求是否对得上</h2>
      <ul>${(review.requestFitChecklist || []).map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
      ${(review.requestFit?.blockers || []).length ? `<p>当前冲突：${escapeHtml(review.requestFit.blockers.join('；'))}</p>` : '<p>当前没有检出简报和剧本的硬冲突。这仍不能代替人工观看。</p>'}
    </section>
    <section class="panel stage">
      <h2>分镜动画讲解</h2>
      ${sceneCards}
      <div class="controls">
        <button type="button" id="prev">上一镜</button>
        <button type="button" id="play">暂停</button>
        <button type="button" id="next">下一镜</button>
      </div>
    </section>
    <section class="panel">
      <h2>请确认</h2>
      <ul>${review.questions.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>
    </section>
  </main>
  <script>
    const scenes = [...document.querySelectorAll('.scene')];
    let index = 0; let playing = true; let timer = null;
    function show(next) {
      index = (next + scenes.length) % scenes.length;
      scenes.forEach((scene, i) => scene.classList.toggle('active', i === index));
    }
    const durations = ${JSON.stringify(review.scenes.map(scene => Math.max(2, Number(scene.durationSeconds) || 3) * 1000))};
    function tick() { if (!playing) return; show(index + 1); restart(); }
    function restart() { clearInterval(timer); timer = setTimeout(tick, durations[index] || 3200); }
    document.getElementById('prev').onclick = () => { show(index - 1); restart(); };
    document.getElementById('next').onclick = () => { show(index + 1); restart(); };
    document.getElementById('play').onclick = (event) => {
      playing = !playing;
      event.currentTarget.textContent = playing ? '暂停' : '播放';
    };
    show(0); restart();
  </script>
</body>
</html>`;
}
