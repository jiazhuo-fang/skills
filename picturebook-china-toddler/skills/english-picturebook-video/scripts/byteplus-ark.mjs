#!/usr/bin/env node
// Compatibility entry point. Authorization and state now live in workflow.mjs.
import { main } from './workflow.mjs';
const [command, project, ...flags] = process.argv.slice(2);
const translated = command === 'video' ? 'videos' : command === 'status' ? 'poll' : command;
main([translated, project, ...flags]).then(value => console.log(JSON.stringify(value, null, 2))).catch(error => { console.error(error.message); process.exitCode = 1; });
