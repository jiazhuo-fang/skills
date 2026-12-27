import { defaultCapabilities, unsupported } from './contract.mjs';

export const manualAdapter = {
  id: 'manual',
  label: 'Manual / external generation',
  aliases: ['manual', 'manual-seedance'],
  credentialNames: [],
  credentialStatus() {
    return { image: true, video: true, mode: 'manual' };
  },
  capabilities(model = '') {
    return { ...defaultCapabilities(model), adapterPackingReady: false };
  },
  async createImage() { unsupported('manual', 'image'); },
  async createVideoTask() { unsupported('manual', 'video'); },
  async getVideoTask() { unsupported('manual', 'video-status'); },
};
