import type { ExpoConfig } from 'expo/config'

// Set API_URL when building. Change the package name before your first upload: Google Play never lets you change it later.
const apiUrl = process.env.API_URL ?? 'http://10.0.2.2:3000' // the Android emulator's address for your computer
if (process.env.EAS_BUILD_PROFILE === 'production' && !apiUrl.startsWith('https://')) throw new Error('Set API_URL to your https:// address')

export default {
  name: process.env.APP_NAME ?? 'ConsentDesk', slug: 'consentdesk', version: '1.0.0', orientation: 'portrait', icon: './assets/icon.png', userInterfaceStyle: 'light',
  android: { package: process.env.ANDROID_PACKAGE ?? 'in.example.consentdesk', versionCode: 1, allowBackup: false, permissions: [], blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW', 'android.permission.READ_EXTERNAL_STORAGE', 'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.VIBRATE'],
    adaptiveIcon: { foregroundImage: './assets/adaptive.png', backgroundColor: '#1d4ed8' } },
  ios: { bundleIdentifier: process.env.IOS_BUNDLE ?? 'in.example.consentdesk' },
  plugins: ['expo-secure-store'],
  extra: { apiUrl },
} satisfies ExpoConfig
