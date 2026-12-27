#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveBin } from './project.mjs';

function works(bin) {
  const res = spawnSync(bin, ['-version'], { encoding: 'utf8' });
  return !res.error && res.status === 0 ? res.stdout.split('\n')[0] : null;
}

async function downloadFile(url, dest) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(180000) });
  if (!res.ok) throw new Error(`Download failed (${res.status}): ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

function macDownloadUrls() {
  if (process.arch === 'arm64') {
    return {
      ffmpeg: 'https://www.osxexperts.net/ffmpeg7arm.zip',
      ffprobe: 'https://www.osxexperts.net/ffprobe7arm.zip',
    };
  }
  return {
    ffmpeg: 'https://evermeet.cx/ffmpeg/getrelease/zip',
    ffprobe: 'https://evermeet.cx/ffmpeg/getrelease/ffprobe/zip',
  };
}

export async function setupFfmpeg({ local = false, forceStatic = false } = {}) {
  const existingFfmpeg = resolveBin('ffmpeg', 'FFMPEG');
  const existingFfprobe = resolveBin('ffprobe', 'FFPROBE');
  const vFfmpeg = works(existingFfmpeg);
  const vFfprobe = works(existingFfprobe);
  if (vFfmpeg && vFfprobe) {
    return {
      status: 'already-installed',
      ffmpeg: { path: existingFfmpeg, version: vFfmpeg },
      ffprobe: { path: existingFfprobe, version: vFfprobe },
    };
  }

  const skillBin = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../bin');
  const targetDir = local ? skillBin : path.join(os.homedir(), '.local', 'bin');
  fs.mkdirSync(targetDir, { recursive: true });

  // macOS: try Homebrew if present and not forced static, otherwise direct static binaries (no Homebrew needed!)
  if (process.platform === 'darwin') {
    const brew = resolveBin('brew');
    if (!forceStatic && works(brew)) {
      const res = spawnSync(brew, ['install', 'ffmpeg'], { stdio: 'inherit' });
      if (res.status === 0) {
        return {
          status: 'installed-via-brew',
          ffmpeg: { path: resolveBin('ffmpeg', 'FFMPEG'), version: works(resolveBin('ffmpeg', 'FFMPEG')) },
          ffprobe: { path: resolveBin('ffprobe', 'FFPROBE'), version: works(resolveBin('ffprobe', 'FFPROBE')) },
        };
      }
    }
    const urls = macDownloadUrls();
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ffmpeg-'));
    try {
      for (const name of ['ffmpeg', 'ffprobe']) {
        const zipPath = path.join(tmpDir, `${name}.zip`);
        await downloadFile(urls[name], zipPath);
        const unzip = spawnSync('unzip', ['-o', '-q', zipPath, '-d', tmpDir], { encoding: 'utf8' });
        if (unzip.error || unzip.status !== 0) throw new Error(`Failed to unzip ${name}: ${unzip.stderr || unzip.error?.message}`);
        const extracted = path.join(tmpDir, name);
        if (!fs.existsSync(extracted)) throw new Error(`Binary ${name} not found inside downloaded archive`);
        const dest = path.join(targetDir, name);
        fs.copyFileSync(extracted, dest);
        fs.chmodSync(dest, 0o755);
        // Remove macOS quarantine attribute if present
        spawnSync('xattr', ['-d', 'com.apple.quarantine', dest], { stdio: 'ignore' });
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
    return {
      status: 'installed-static',
      targetDir,
      ffmpeg: { path: path.join(targetDir, 'ffmpeg'), version: works(path.join(targetDir, 'ffmpeg')) },
      ffprobe: { path: path.join(targetDir, 'ffprobe'), version: works(path.join(targetDir, 'ffprobe')) },
      note: 'No Homebrew required. The Skill automatically detects binaries in ~/.local/bin and skills/.../bin.',
    };
  }

  // Windows: try winget
  if (process.platform === 'win32') {
    const winget = spawnSync('winget', ['install', '-e', '--id', 'Gyan.FFmpeg', '--accept-source-agreements', '--accept-package-agreements'], { stdio: 'inherit' });
    if (winget.status === 0) {
      return { status: 'installed-via-winget', note: 'Restart your terminal if ffmpeg is not immediately on PATH.' };
    }
    throw new Error('Could not install via winget. Download static build from https://www.gyan.dev/ffmpeg/builds/ and place ffmpeg.exe + ffprobe.exe in ~/.local/bin or skills/english-picturebook-video/bin.');
  }

  // Linux: download static amd64/arm64 build
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  const url = `https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-${arch}-static.tar.xz`;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zg-ffmpeg-'));
  try {
    const tarPath = path.join(tmpDir, 'ffmpeg.tar.xz');
    await downloadFile(url, tarPath);
    const untar = spawnSync('tar', ['-xf', tarPath, '-C', tmpDir], { encoding: 'utf8' });
    if (untar.error || untar.status !== 0) throw new Error(`Failed to extract static ffmpeg: ${untar.stderr || untar.error?.message}`);
    const folder = fs.readdirSync(tmpDir).find(f => f.startsWith('ffmpeg-') && fs.statSync(path.join(tmpDir, f)).isDirectory());
    for (const name of ['ffmpeg', 'ffprobe']) {
      const dest = path.join(targetDir, name);
      fs.copyFileSync(path.join(tmpDir, folder, name), dest);
      fs.chmodSync(dest, 0o755);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
  return {
    status: 'installed-static',
    targetDir,
    ffmpeg: { path: path.join(targetDir, 'ffmpeg'), version: works(path.join(targetDir, 'ffmpeg')) },
    ffprobe: { path: path.join(targetDir, 'ffprobe'), version: works(path.join(targetDir, 'ffprobe')) },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  setupFfmpeg({ local: args.includes('--local'), forceStatic: args.includes('--static') })
    .then(res => console.log(JSON.stringify(res, null, 2)))
    .catch(err => { console.error(err.message); process.exitCode = 1; });
}
