import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assertSeedanceVideoRequest, seedanceAdapter } from '../skills/english-picturebook-video/scripts/providers/seedance.mjs';

const frame = 'data:image/png;base64,aGVsbG8=';

test('Seedance 2.6 Flash request guard accepts the official first-frame contract', () => {
  assert.doesNotThrow(() => assertSeedanceVideoRequest({
    model: 'doubao-seedance-2-6-flash-261215',
    duration: 5,
    resolution: '720p',
    firstFrameDataUrl: frame,
  }));
});

test('Seedance 2.6 Flash request guard rejects illegal model, duration, resolution and image payloads', () => {
  assert.throws(() => assertSeedanceVideoRequest({ model: 'dreamina-seedance-2-0-mini-260615', duration: 5, resolution: '720p', firstFrameDataUrl: frame }), /doubao-seedance-2-6-flash-261215/);
  assert.throws(() => assertSeedanceVideoRequest({ model: 'doubao-seedance-2-6-flash-261215', duration: 3, resolution: '720p', firstFrameDataUrl: frame }), /4 to 30/);
  assert.throws(() => assertSeedanceVideoRequest({ model: 'doubao-seedance-2-6-flash-261215', duration: 5, resolution: '4k', firstFrameDataUrl: frame }), /480p, 720p or 1080p/);
  assert.throws(() => assertSeedanceVideoRequest({ model: 'doubao-seedance-2-6-flash-261215', duration: 5, resolution: '720p', firstFrameDataUrl: 'data:image/PNG;base64,aaaa' }), /lowercase data:image/);
});

test('Seedance adapter query path matches the official task GET contract', async () => {
  const previousFetch = globalThis.fetch;
  const old = { ARK_API_KEY: process.env.ARK_API_KEY, ARK_BASE_URL: process.env.ARK_BASE_URL };
  process.env.ARK_API_KEY = 'test-ark';
  process.env.ARK_BASE_URL = 'https://fixture.invalid/api/v3';
  let seen = '';
  globalThis.fetch = async url => {
    seen = String(url);
    return Response.json({ id: 'cgt-1', status: 'succeeded', content: { video_url: 'https://fixture.invalid/clip.mp4' } });
  };
  try {
    const result = await seedanceAdapter.getVideoTask('cgt-1');
    assert.equal(seen, 'https://fixture.invalid/api/v3/contents/generations/tasks/cgt-1');
    assert.equal(result.videoUrl, 'https://fixture.invalid/clip.mp4');
  } finally {
    globalThis.fetch = previousFetch;
    for (const [key, value] of Object.entries(old)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
});
