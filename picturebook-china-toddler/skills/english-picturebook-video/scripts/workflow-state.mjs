#!/usr/bin/env node
import { openProject, status } from './project.mjs';
const [command = 'status', project] = process.argv.slice(2);
if (command !== 'status' || !project) throw new Error('Usage: node workflow-state.mjs status <project>');
console.log(JSON.stringify(status(openProject(project)), null, 2));
