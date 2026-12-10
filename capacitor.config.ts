import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.toonz.nookhatch',
  appName: 'Nookhatch',
  webDir: 'dist',
  backgroundColor: '#5ec8ff',
  android: { allowMixedContent: false },
  ios: { contentInset: 'never' },
}

export default config
