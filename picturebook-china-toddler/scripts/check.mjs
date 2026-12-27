import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const skillDir = path.join(root, "skills", "english-picturebook-video");
function listScripts(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return listScripts(full);
    return entry.name.endsWith(".mjs") ? [full] : [];
  });
}
const files = listScripts(path.join(skillDir, "scripts"));
for (const file of files) {
  if (!fs.existsSync(file)) throw new Error(`Missing required script: ${file}`);
  const result = spawnSync(process.execPath, ["--check", file], { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`Syntax check failed: ${file}`);
}
for (const name of ["benny-and-the-apple", "jingyesi", "china-toddler-sock", "china-toddler-tadpole"]) {
  const example = path.join(root, "examples", name, "storyboard.json");
  const result = spawnSync(process.execPath, [path.join(skillDir, "scripts", "validate-story.mjs"), example], { stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${name} example storyboard did not validate`);
}
console.log("english-picturebook-video checks: ok");

