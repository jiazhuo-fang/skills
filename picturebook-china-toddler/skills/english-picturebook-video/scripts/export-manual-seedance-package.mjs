#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { configFor } from "./project.mjs";
import { buildImagePrompt, buildVideoPrompt } from "./prompt-contract.mjs";

const [, , input] = process.argv;
if (!input) throw new Error("Usage: node export-manual-seedance-package.mjs <storyboard.json>");
const sourcePath = path.resolve(input);
const validator = path.join(path.dirname(fileURLToPath(import.meta.url)), "validate-story.mjs");
const check = spawnSync(process.execPath, [validator, sourcePath], { stdio: "inherit" });
if (check.status !== 0) process.exit(check.status || 1);
const story = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
const project = { root: path.dirname(sourcePath), story, config: configFor(path.dirname(sourcePath)) };
const lines = [
  `# ${story.title} — Manual Seedance Package`,
  "",
  `Profile: ${story.profile} · ${story.scenes.length} scenes · ${story.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0)} seconds`,
  "",
  "## Before generating",
  "",
  `Anchor description: ${story.visualBible.anchorDescription}`,
  story.schemaVersion === 3
    ? "First measure separate narration and rerun story-plan/prompt-audit, then generate and approve the anchor before any scene images. Files alone are not treated as reviewed/current."
    : "Generate and approve the anchor first. Reuse it for every recurring character scene. Import returned assets with workflow.mjs register; files alone are not treated as reviewed/current.",
  "",
  "## Scenes",
];
if (story.schemaVersion === 3) {
  lines.splice(lines.indexOf("## Scenes"), 0,
    "**Compiled anchor image prompt**", "", buildImagePrompt(project, "anchor"), "",
    "## Caregiver and learning brief", "",
    `Child need: ${story.creativeIntent.childNeed}`,
    `Caregiver need: ${story.creativeIntent.caregiverNeed}`,
    `Developmental goal: ${story.creativeIntent.developmentGoal}`,
    `Possible response: ${story.creativeIntent.observableResponse}`,
    `English phrase: ${story.creativeIntent.englishPhrase}`,
    `Before: ${story.creativeIntent.parentGuide.before}`,
    `During: ${story.creativeIntent.parentGuide.during}`,
    `After: ${story.creativeIntent.parentGuide.after}`,
    `Off-screen play: ${story.creativeIntent.parentGuide.offscreenPlay}`, "",
    `Pilot shot: ${story.videoPlan.pilotSceneId}. Review the shot's visible expression and failure criteria before producing the remaining clips.`, "",
    "For under-three children this video package is a caregiver reference, not recommended screen time. Use printed pictures, audio and real-object play when engaging the child.",
    "The skill packs consecutive shots into one text prompt before a Seedance call. Seedance receives that already written shot list. A later unit may use the previous last frame only when that seam explicitly asks for chaining.", "");
}
const mustKeep = Array.isArray(story.visualBible?.mustKeep) && story.visualBible.mustKeep.length
  ? `\nMust keep consistent: ${story.visualBible.mustKeep.join(", ")}.`
  : "";
for (const scene of story.scenes) {
  lines.push(
    "",
    `### ${scene.id} · ${scene.title}`,
    "",
    `**English:** ${scene.english}`,
    "",
    `**中文：** ${scene.chinese}`,
    "",
    ...(story.schemaVersion === 3 ? [
      `**Speaker:** ${scene.speaker} · ${scene.lineType} · voice: ${story.cast.find(actor => actor.id === scene.speaker).voice} · role: ${story.cast.find(actor => actor.id === scene.speaker).voiceRole}`,
      `**Story beat:** ${scene.beat} · **Continuity:** ${scene.shot.continuityFromPrevious}${scene.shot.fromSceneId ? ` from ${scene.shot.fromSceneId}` : ""}`,
      ...(scene.shot.fromSceneId ? [`**Local edit seam from previous shot:** ${(scene.shot.seamFromPrevious || { type: 'cut', durationSeconds: 0 }).type}, ${(scene.shot.seamFromPrevious || { durationSeconds: 0 }).durationSeconds}s. This is a local assembly instruction, not a Seedance prompt.`] : []),
      `**Shot:** ${scene.shot.setting}; ${scene.shot.framing}; ${scene.shot.camera}.`,
      `**Start:** ${scene.shot.startState}`,
      `**Editorial pacing:** ${JSON.stringify(scene.shot.pacing)} · spoken start: ${scene.shot.speechStartSeconds || 0}s (local editor, not model timestamps)`,
      `**Visible action:** ${scene.shot.visibleAction}`,
      `**End:** ${scene.shot.endState}`,
      `**Performance:** ${scene.shot.performanceCue}`,
      `**Viewer should notice:** ${scene.shot.viewerShouldNotice}`,
      `**Accept when:** ${scene.shot.acceptance.mustSee.join("; ")}`,
      `**Reject when:** ${scene.shot.acceptance.rejectIf.join("; ")}`,
      `**Do not:** ${scene.shot.negativeConstraints.join("; ")}`,
      ...(scene.interaction ? [`**Caregiver cue:** ${scene.interaction.caregiverCue} · **Child may:** ${scene.interaction.childMayDo}`] : []),
      "",
    ] : []),
    `**Keywords:** ${JSON.stringify(scene.keywords || scene.focusWords || [])}`,
    "",
    "**Image prompt**",
    "",
    story.schemaVersion === 3 ? buildImagePrompt(project, 'image', scene.id) : `${story.stylePrefix}\n\n${scene.imagePrompt}${mustKeep}`,
    "",
    `Save as: \`assets/images/${scene.id}.png\``,
    "",
    `**Image-to-video prompt · ${scene.durationSeconds}s${story.schemaVersion === 3 ? ' authored minimum, remeasure voice before model submission' : ''}**`,
    "",
    story.schemaVersion === 3 ? buildVideoPrompt(project, scene.id) : scene.motionPrompt,
    "",
    `Save as: \`assets/clips/${scene.id}.mp4\``,
  );
}
const outputDir = path.join(path.dirname(sourcePath), "outputs");
fs.mkdirSync(outputDir, { recursive: true });
const outputPath = path.join(outputDir, "seedance-package.md");
fs.writeFileSync(outputPath, `${lines.join("\n")}\n`);
console.log(outputPath);

