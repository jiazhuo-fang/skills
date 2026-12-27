#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const [, , target, ...args] = process.argv;
if (!target) throw new Error("Usage: node init-project.mjs <project-directory> --title <title>");
const titleIndex = args.indexOf("--title");
const title = titleIndex >= 0 ? args[titleIndex + 1] : "";
if (!title) throw new Error("--title is required");
const audienceIndex = args.indexOf("--audience");
const audience = audienceIndex >= 0 ? args[audienceIndex + 1] : "";
if (audience && audience !== "china-toddler-2-3") throw new Error("Unknown audience profile");
const toddler = audience === "china-toddler-2-3";
const projectDir = path.resolve(target);
if (fs.existsSync(projectDir) && fs.readdirSync(projectDir).length) throw new Error(`Project directory is not empty: ${projectDir}`);
for (const dir of ["assets/anchors", "assets/images", "assets/clips", "assets/audio", "outputs"]) fs.mkdirSync(path.join(projectDir, dir), { recursive: true });
for (const file of ["assets/anchors/.gitkeep", "assets/images/.gitkeep", "assets/clips/.gitkeep", "assets/audio/.gitkeep"]) fs.writeFileSync(path.join(projectDir, file), "");
const brief = {
  schemaVersion: 1,
  title,
  audienceAge: toddler ? "2-3" : "4-8",
  englishLevel: toddler ? "first contact; no performance targets" : "CEFR pre-A1 to A1",
  profile: toddler ? "china-toddler-2-3" : "vertical-short",
  route: "manual-seedance",
  theme: "",
  sourceRights: "original",
  channel: "manual",
  creativeBrief: null,
};
const storyboard = {
  schemaVersion: toddler ? 3 : 2,
  title,
  sceneCount: 5,
  profile: toddler ? "china-toddler-2-3" : "vertical-short",
  stylePrefix: "Children’s picture-book illustration, wax crayon and colored-pencil cartoon, cute rounded simple shapes, bright yet soft colors, visible directional crayon strokes, grainy uneven coloring, clear paper texture, short repeated scribble strokes in grass and backgrounds. Warm, playful atmosphere. No text, letters, logos, watermarks, or interface elements.",
  visualBible: { anchorDescription: "", mustKeep: ["rounded silhouettes", "wax crayon texture", "no on-screen text"] },
  ...(toddler ? {
    audience: { market: "CN", ageMonths: [24, 36], homeLanguage: "zh-CN", englishStartingPoint: "new", caregiver: "parent" },
    videoPlan: { pilotSceneId: "" },
    creativeIntent: {
      childNeed: "", caregiverNeed: "", developmentGoal: "", observableResponse: "",
      englishPhrase: "", usageMoment: "", playfulMechanic: "", resolution: "",
      screenUse: "caregiver-reference",
      parentGuide: { before: "", during: "", after: "", offscreenPlay: "" },
    },
    cast: [],
  } : {}),
  scenes: [],
};
fs.writeFileSync(path.join(projectDir, "brief.json"), `${JSON.stringify(brief, null, 2)}\n`);
fs.writeFileSync(path.join(projectDir, "storyboard.json"), `${JSON.stringify(storyboard, null, 2)}\n`);
fs.writeFileSync(path.join(projectDir, "workflow-state.json"), `${JSON.stringify({ schemaVersion: 2, approvals: {}, assets: {}, requests: [], grants: [], outputs: {} }, null, 2)}\n`);
console.log(projectDir);

