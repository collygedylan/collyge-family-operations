import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.collyge.familyops',
  appName: 'Collyge Family Ops',
  webDir: 'dist',
  backgroundColor: '#09090b',
  plugins: {
    CapacitorUpdater: {
      autoUpdate: false,
      updateUrl: '',
      channelUrl: '',
      statsUrl: '',
      nativeUpdatePrompt: false,
      autoDeleteFailed: true,
      resetWhenUpdate: true,
      appReadyTimeout: 15000
    },
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'contain',
      style: 'DARK'
    }
  }
};

export default config;
