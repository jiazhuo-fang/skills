#!/usr/bin/env node
import path from 'node:path';
import { read, write, validate } from './project.mjs';
const [input, ...flags] = process.argv.slice(2);
if (!input) throw new Error('Usage: node validate-story.mjs <storyboard.json> [--write-report]');
const report = validate(read(path.resolve(input), {}));
console.log(JSON.stringify(report, null, 2));
if (flags.includes('--write-report')) write(path.join(path.dirname(path.resolve(input)), 'qa-report.json'), report);
if (!report.valid) process.exitCode = 1;
