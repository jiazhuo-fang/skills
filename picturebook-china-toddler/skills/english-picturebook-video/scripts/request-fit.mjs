import path from 'node:path';
import { read } from './project.mjs';
import { missingRequirements } from './creative-brief.mjs';

const present = value => typeof value === 'string' && value.trim().length > 0;
const normalize = value => String(value || '').replace(/\s+/g, '');

export function projectBrief(project) {
  return read(path.join(project.root, 'brief.json'), {});
}

export function creativeBrief(project) {
  return projectBrief(project).creativeBrief || null;
}

export function spokenLanguage(project) {
  return creativeBrief(project)?.language?.spoken || project.story.spokenLanguage || 'en';
}

export function captionLanguage(project) {
  return creativeBrief(project)?.language?.captions || (spokenLanguage(project).startsWith('zh') ? 'zh-CN' : 'en+zh-CN');
}

export function spokenText(project, scene) {
  return spokenLanguage(project).startsWith('zh') ? (scene.chinese || scene.english || '') : (scene.english || scene.chinese || '');
}

export function briefConfirmed(project) {
  const brief = creativeBrief(project);
  return Boolean(brief && brief.confirmed === true && missingRequirements(brief).length === 0);
}

export function requestFit(project) {
  const brief = creativeBrief(project);
  const blockers = [];
  if (!brief) {
    blockers.push('Infer and confirm the creative brief before approving the story.');
    return { valid: false, blockers };
  }
  const missing = missingRequirements(brief);
  if (missing.length) blockers.push(...missing);
  if (brief.confirmed !== true) blockers.push('Confirm the creative brief before approving the story.');
  const profile = brief.audience?.profile;
  const spoken = brief.language?.spoken || 'en';
  if (profile === 'china-toddler-2-3' && project.story.schemaVersion !== 3)
    blockers.push('This brief is a Chinese toddler caregiver request; the storyboard must use schemaVersion 3.');
  if (profile === 'classical-poem') {
    if (project.story.profile !== 'classical-poem')
      blockers.push('This brief is a classical poem request; the storyboard profile must be classical-poem.');
    const requiredText = brief.requirements?.sourceWork?.text;
    if (!present(project.story.sourceWork?.title) || !present(project.story.sourceWork?.text))
      blockers.push('A poem storyboard needs sourceWork.title and sourceWork.text.');
    if (brief.sourceWork && project.story.sourceWork?.title && !String(project.story.sourceWork.title).includes(brief.sourceWork) && !String(brief.sourceWork).includes(project.story.sourceWork.title))
      blockers.push(`Story source work does not match the brief source work ${brief.sourceWork}.`);
    if (present(requiredText) && present(project.story.sourceWork?.text) && normalize(project.story.sourceWork.text) !== normalize(requiredText))
      blockers.push('Story source text does not match the mastered original text in the brief.');
    if (spoken.startsWith('zh') && project.story.scenes.some(scene => /[A-Za-z]{4,}/.test(scene.english || '') && !/[\u3400-\u9fff]/.test(scene.chinese || '')))
      blockers.push('A Chinese poem film cannot be replaced by an English vocabulary episode.');
    const poemWorld = `${project.story.visualBible?.setting || ''} ${project.story.visualBible?.anchorDescription || ''} ${(project.story.visualBible?.mustKeep || []).join(' ')}`;
    if (!/timber|lattice|courtyard|Tang|ancient|木构|庭院|直棂|唐代|古代/i.test(poemWorld))
      blockers.push('A classical poem film needs period architecture, window type and ground plane.');
    if (!project.story.contentCreation?.audienceAnalysis?.inspiration)
      blockers.push('A classical poem film needs audience analysis before the shot list.');
    const names = (project.story.contentCreation?.characterBible || []).map(character => character?.name).join(' ');
    if (!names.trim() || /^(旅人|traveler)$/i.test(names.trim()))
      blockers.push('A classical poem film needs a named character, not a generic traveler.');
    if ((brief.requirements?.sourceWork?.title || brief.sourceWork) === '静夜思' || project.story.sourceWork?.title === '静夜思') {
      if (project.story.scenes.some(scene => /窗前明月光/.test(scene.chinese || '')))
        blockers.push('《静夜思》第一句是床前明月光，不能改成窗前明月光。');
      const frostShot = project.story.scenes.find(scene => /疑是地上霜/.test(scene.chinese || scene.title || ''));
      const frostText = `${frostShot?.imagePrompt || ''} ${frostShot?.motionPrompt || ''} ${frostShot?.shot?.visibleAction || ''} ${frostShot?.shot?.viewerShouldNotice || ''} ${(frostShot?.shot?.acceptance?.mustSee || []).join(' ')}`;
      if (!frostShot || !/地上|地面|庭院|courtyard|ground/i.test(frostText) || !/霜|frost/i.test(frostText))
        blockers.push('《静夜思》的疑是地上霜必须让地上的月光看起来像霜，霜在地面或庭院，不在室内堆雪。');
      const homeShot = project.story.scenes.find(scene => /低头思故乡/.test(scene.chinese || scene.title || ''));
      const homeText = `${homeShot?.imagePrompt || ''} ${homeShot?.motionPrompt || ''} ${homeShot?.shot?.visibleAction || ''} ${homeShot?.shot?.viewerShouldNotice || ''} ${(homeShot?.shot?.acceptance?.mustSee || []).join(' ')}`;
      if (!homeShot || !/故乡|家|home|courtyard gate|灯/i.test(homeText))
        blockers.push('《静夜思》的低头思故乡需要一个孩子能看见的家的线索。');
    }
  }
  if (spoken.startsWith('zh')) {
    if (project.story.scenes.some(scene => !present(scene.chinese)))
      blockers.push('Chinese-primary stories need a Chinese spoken line in every scene.');
  } else if (project.story.scenes.some(scene => !present(scene.english))) {
    blockers.push('English-primary stories need an English spoken line in every scene.');
  }
  if (brief.sourceWork && profile === 'classical-poem') {
    const haystack = `${project.story.title} ${project.story.sourceWork?.title || ''} ${project.story.sourceWork?.text || ''} ${project.story.scenes.map(scene => `${scene.chinese} ${scene.english}`).join(' ')}`;
    if (!haystack.includes(brief.sourceWork))
      blockers.push(`The storyboard does not actually use the requested source work ${brief.sourceWork}.`);
  }
  return { valid: blockers.length === 0, blockers };
}

export function voiceFitsLanguage(voice, spoken) {
  const id = String(voice || '');
  if (!id) return false;
  if (String(spoken || '').startsWith('zh')) return /zh[-_]?CN|zh[-_]?TW|Chinese/i.test(id);
  return !/zh[-_]?CN|zh[-_]?TW/i.test(id);
}
