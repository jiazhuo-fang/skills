import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SECRET_NAME = /(?:^|_)(API_KEY|TOKEN|SECRET|PASSWORD|CREDENTIAL)$/i;
export const SECRETS_FILE_NAME = '.picturebook-video.env';

export function secretsFilePath() {
  return process.env.PICTUREBOOK_VIDEO_ENV || path.join(os.homedir(), SECRETS_FILE_NAME);
}

function applySecretFile(file) {
  if (!fs.existsSync(file)) return false;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = raw.match(/^\s*([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!match) continue;
    let value = match[2];
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!(match[1] in process.env)) process.env[match[1]] = value;
  }
  return true;
}

export function loadEnv() {
  applySecretFile(secretsFilePath());
}

export function secretsFileStatus() {
  const file = secretsFilePath();
  return {
    fileName: SECRETS_FILE_NAME,
    present: fs.existsSync(file),
    location: 'home',
  };
}

export function secretPresent(name) {
  return Boolean(process.env[name] && String(process.env[name]).trim());
}

export function requireSecret(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`A required local credential is missing. Update ~/${SECRETS_FILE_NAME}; do not paste secrets into chat.`);
  }
  return value;
}

export function httpsBase(key, fallback) {
  const value = process.env[key] || fallback;
  const url = new URL(value);
  if (url.username || url.password || (url.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(url.hostname))) {
    throw new Error(`${key} must use HTTPS and contain no credentials.`);
  }
  return value.replace(/\/+$/, '');
}

export function redact(text) {
  let output = String(text ?? '');
  for (const [name, value] of Object.entries(process.env)) {
    if (!SECRET_NAME.test(name) || !value || String(value).length < 8) continue;
    output = output.split(String(value)).join(`[redacted:${name}]`);
  }
  return output.replace(/(Bearer\s+)[A-Za-z0-9._\-]+/gi, '$1[redacted]');
}

export function credentialReport(names = []) {
  return Object.fromEntries(names.map(name => [name, secretPresent(name)]));
}
