// The shell's Expo configuration (ADR `2026-12-01-mobile-bridge.md`). The Expo organisation, its
// project and the bundle id are the owner's (#375); none is a secret.
import type { ExpoConfig } from 'expo/config'
import system from './src/generated/system.json'

// The one origin the shell loads and trusts; universal links are declared for the same host.
const portal = process.env.IV_PORTAL ?? 'https://investor.1vest.app'

const config: ExpoConfig = {
  // The project's name stays ASCII: Xcode's target is named from it, and an accent breaks the
  // build's signing step. The name under the icon and the system's texts are keys of
  // `packages/i18n` (`mob.system.*`), through `CFBundleDisplayName` and the locales.
  name: 'Onevest Demo',
  slug: '1vest',
  scheme: 'onevest',
  version: '0.2.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  owner: 'onevest-app',
  ios: {
    bundleIdentifier: 'app.onevest.demo',
    supportsTablet: false,
    // Universal links of the portal the shell loads (owner, 2026-12-01); its file is #442.
    associatedDomains: [`applinks:${new URL(portal).host}`],
    buildNumber: '1',
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      CFBundleDisplayName: system.appName,
      CFBundleDevelopmentRegion: 'fr',
      CFBundleLocalizations: ['fr', 'en'],
      // The video call with Claire and the dictation take the microphone in the web view (#714).
      NSMicrophoneUsageDescription: system.microphoneUsage,
    },
  },
  // Android (owner, 2026-12-01: Google Play internal testing, after Face ID signing; #375).
  android: {
    package: 'app.onevest.demo',
    // React Native's debug overlay only; a release has no use for drawing over other apps.
    blockedPermissions: ['android.permission.SYSTEM_ALERT_WINDOW'],
    // The microphone of the video call and the dictation, granted to the web view's page (#714);
    // MODIFY_AUDIO_SETTINGS lets WebRTC route the call's sound.
    permissions: ['android.permission.RECORD_AUDIO', 'android.permission.MODIFY_AUDIO_SETTINGS'],
    // Firebase's app file for Android push (owner, 2026-12-01): an EAS file variable, never in
    // the repository. Without it the build has no push, and the shell does not ask for it.
    ...(process.env.GOOGLE_SERVICES_JSON
      ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON }
      : {}),
    // The bowl inside the adaptive icon's safe zone (two thirds of the canvas), on ink.
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#23282f' },
    // App Links of the portal the shell loads, as the iPhone's universal links; verified by the
    // portal's `/.well-known/assetlinks.json` (#476).
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [{ scheme: 'https', host: new URL(portal).host }],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  locales: {
    fr: './src/generated/locales/fr.json',
    en: './src/generated/locales/en.json',
  },
  plugins: [
    'expo-secure-store',
    'expo-sharing',
    [
      'expo-font',
      {
        fonts: [
          './assets/fonts/IBMPlexSans-Medm.ttf',
          './assets/fonts/IBMPlexSans-SmBld.ttf',
          './assets/fonts/IBMPlexSans.ttf',
        ],
      },
    ],
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 200, backgroundColor: '#f4f3f1' },
    ],
    ['expo-local-authentication', { faceIDPermission: system.faceIdUsage }],
    ['expo-notifications', { enableBackgroundRemoteNotifications: false }],
    ['react-native-document-scanner-plugin', { cameraPermission: system.cameraUsage }],
    // No snapshot of the portal in Android's app switcher (MOB-01).
    './plugins/hide-recents.js',
    // Android's three buttons drawn on the shell's band in the page's theme, with no scrim of the
    // system's over them (D0 v112): the shell sets their style (`band`, `src/platform.ts`).
    ['expo-navigation-bar', { enforceContrast: false }],
  ],
  extra: {
    portal,
    androidPush: Boolean(process.env.GOOGLE_SERVICES_JSON),
    // The EAS project's id, from the build's environment: `eas init` prints it once the owner
    // has made the project in the `1vest` organisation (setup procedure). Without it, EAS asks.
    ...(process.env.EAS_PROJECT_ID ? { eas: { projectId: process.env.EAS_PROJECT_ID } } : {}),
  },
}

export default config
