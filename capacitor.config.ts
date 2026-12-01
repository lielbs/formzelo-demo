import type { CapacitorConfig } from '@capacitor/cli';

/**
 * The iOS shell around the production app (docs/IOS_APP_STORE_PLAN_2026-12.he.md).
 *
 * `webDir` is the native build (`npm run build:native`): the same source and the same public
 * production values as the /live/ web app, built at the root and packaged INSIDE the app. There is
 * deliberately no `server.url`: App Review treats a shell that loads its interface from a website as
 * a repackaged website (Guideline 4.2), and a broken web deploy must never break installed apps.
 * Only Supabase is reached over the network, over https.
 *
 * `appId` is permanent once the App Store Connect record exists. No team, certificate or profile
 * appears here: signing belongs to the Apple Developer account and happens in the release workflow.
 */
const config: CapacitorConfig = {
  appId: 'com.rockstackds.formangle',
  appName: 'Formangle',
  webDir: 'dist-native',

  ios: {
    // The stylesheet already pays every safe area with env(safe-area-inset-*): the NavBar, the dock,
    // sheets and the shift screen. `never` keeps UIKit from paying the bottom inset a second time
    // (learned on a real iPhone in RAVO: a drifting tab bar and sheets that sat too high).
    contentInset: 'never',
    // The colour behind the first paint and behind an overscroll, matching the light app surface.
    // Dark mode paints its own surface from the first frame (index.html carries the dark splash).
    backgroundColor: '#F7F7F8',
  },

  plugins: {
    // `none`: the WebView frame stays put and visualViewport describes the keyboard, which is what
    // the bottom sheets and the iOS "next" bar already measure against in Safari. The default
    // (`native`) shrinks the frame as well and the sheets would move twice as far.
    Keyboard: { resize: 'none' },
    // A notification that arrives while the app is open still shows as a banner, with its sound.
    PushNotifications: { presentationOptions: ['banner', 'list', 'sound'] },
  },
};

export default config;
