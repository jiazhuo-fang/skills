import { read } from '../project.mjs';
import path from 'node:path';
import { assertAdapter } from './contract.mjs';
import { manualAdapter } from './manual.mjs';
import { seedanceAdapter } from './seedance.mjs';
import { localMotionBookAdapter } from './local-motion-book.mjs';

const adapters = [manualAdapter, seedanceAdapter, localMotionBookAdapter].map(assertAdapter);

export function listChannels() {
  return adapters.map(adapter => ({
    id: adapter.id,
    label: adapter.label,
    aliases: adapter.aliases,
    credentials: adapter.credentialStatus(),
  }));
}

export function resolveChannelId(project) {
  const brief = read(path.join(project.root, 'brief.json'), {});
  const requested = project.config.provider?.channel || brief.channel || brief.route || process.env.VIDEO_PROVIDER || 'manual';
  const adapter = adapters.find(item => item.id === requested || item.aliases.includes(requested));
  if (!adapter) throw new Error(`Unknown video channel ${requested}. Available: ${adapters.map(item => item.id).join(', ')}`);
  return adapter.id;
}

export function getAdapter(projectOrId) {
  const id = typeof projectOrId === 'string' ? projectOrId : resolveChannelId(projectOrId);
  const adapter = adapters.find(item => item.id === id || item.aliases.includes(id));
  if (!adapter) throw new Error(`Unknown video channel ${id}`);
  return adapter;
}

export function channelIsAutomatic(project) {
  return resolveChannelId(project) === 'seedance';
}
