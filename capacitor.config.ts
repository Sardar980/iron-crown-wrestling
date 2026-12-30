import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.mobeendigitalsolutions.ironcrownwrestling',
  appName: 'Iron Crown: Wrestling Revolution',
  webDir: 'dist',
  android: {
    backgroundColor: '#07090f',
    allowMixedContent: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#00000000',
    },
  },
};

export default config;
