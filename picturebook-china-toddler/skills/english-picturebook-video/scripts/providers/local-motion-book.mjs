import { defaultCapabilities, unsupported } from './contract.mjs';

export const localMotionBookAdapter = {
  id: 'local-motion-book',
  label: 'Local illustrated motion book',
  aliases: ['local-motion-book'],
  credentialNames: [],
  credentialStatus() {
    return { image: true, video: true, mode: 'local' };
  },
  capabilities(model = '') {
    return { ...defaultCapabilities(model), supportsFirstFrame: false, adapterPackingReady: false };
  },
  async createImage() { unsupported('local-motion-book', 'image'); },
  async createVideoTask() { unsupported('local-motion-book', 'video'); },
  async getVideoTask() { unsupported('local-motion-book', 'video-status'); },
};
