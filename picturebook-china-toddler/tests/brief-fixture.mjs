import path from 'node:path';
import { read, write } from '../skills/english-picturebook-video/scripts/project.mjs';
import { inferCreativeBrief } from '../skills/english-picturebook-video/scripts/creative-brief.mjs';
import { buildStoryReview, confirmReview } from '../skills/english-picturebook-video/scripts/story-review.mjs';
import { approve } from '../skills/english-picturebook-video/scripts/workflow.mjs';

export function ensureConfirmedBrief(project) {
  const file = path.join(project.root, 'brief.json');
  const brief = read(file, {});
  if (brief.creativeBrief?.confirmed === true && !(brief.creativeBrief.missingRequirements || []).length) return brief.creativeBrief;
  const profile = project.story.schemaVersion === 3
    ? 'china-toddler-2-3'
    : project.story.profile === 'classical-poem' ? 'classical-poem' : 'picturebook';
  const request = profile === 'classical-poem'
    ? `帮我做《${project.story.sourceWork?.title || project.story.title}》的古诗动画`
    : profile === 'china-toddler-2-3'
      ? `给中国2-3岁宝宝做${project.story.title}的亲子视频`
      : `帮我做一条${project.story.title}的英文绘本视频`;
  brief.creativeBrief = inferCreativeBrief(request, {
    audienceProfile: profile,
    audienceAge: profile === 'classical-poem' ? 'family' : profile === 'china-toddler-2-3' ? '2-3' : '4-8',
    sourceWork: project.story.sourceWork?.title,
    sourceAuthor: project.story.sourceWork?.author,
    sourceText: project.story.sourceWork?.text,
    spokenLanguage: project.story.spokenLanguage || (profile === 'classical-poem' ? 'zh-CN' : 'en'),
  });
  brief.creativeBrief.confirmed = true;
  brief.creativeBrief.confirmedByNote = 'Test fixture confirmed the brief.';
  write(file, brief);
  return brief.creativeBrief;
}

export function confirmStory(project) {
  ensureConfirmedBrief(project);
  buildStoryReview(project);
  confirmReview(project, 'Test user confirmed the story review.');
  approve(project, 'story-review', { confirm: true });
  approve(project, 'story', { confirm: true });
}
