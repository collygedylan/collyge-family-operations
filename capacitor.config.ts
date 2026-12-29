import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.collyge.familyops',
  appName: 'Collyge Family Ops',
  webDir: 'dist',
  backgroundColor: '#09090b',
  plugins: {
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'contain',
      style: 'DARK'
    }
  }
};

export default config;
