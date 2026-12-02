import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The Android app for gym staff: the dashboard's own build (dist/) inside a native shell, talking to
 * the same backend as the web version. Build with `npm run android` (see docs/DEVELOPMENT.md).
 */
const config: CapacitorConfig = {
  appId: 'com.tfthushaar.metakaicoach',
  appName: 'Metakai Coach',
  webDir: 'dist',
  // https://localhost gives the app a secure origin, so the clipboard and storage behave as on the web.
  server: { androidScheme: 'https' },
  android: { backgroundColor: '#000000' },
};

export default config;
