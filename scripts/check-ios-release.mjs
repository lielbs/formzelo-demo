#!/usr/bin/env node
/**
 * The invariants the iOS app must hold, checked from the repository before a minute of macOS time is
 * spent (docs/IOS_APP_STORE_PLAN_2026-12.he.md). Adapted from RAVO's guard; every check below is a
 * failure that otherwise shows up only at upload, at review, or on somebody's phone.
 *
 * Needs no macOS and no network. Run: npm run check:ios (also in CI).
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (rel) => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const read = (rel) => readFileSync(root(rel), 'utf8');

const failures = [];
const notes = [];
const fail = (m) => failures.push(m);
const note = (m) => notes.push(m);

const PBX = 'ios/App/App.xcodeproj/project.pbxproj';
const PLIST = 'ios/App/App/Info.plist';
const need = [PBX, PLIST, 'capacitor.config.ts', 'scripts/build-native.mjs'];
for (const f of need) if (!existsSync(root(f))) fail(`missing ${f}`);
if (failures.length) report();

const pbx = read(PBX);
const plist = read(PLIST);
const capConfig = read('capacitor.config.ts');
const pkg = JSON.parse(read('package.json'));
const deps = { ...pkg.dependencies, ...pkg.devDependencies };

/* ── the app must not load its interface from a website (Guideline 4.2) ───────────────────────── */

const serverBlock = capConfig.split(/\bserver\s*:/)[1] ?? '';
if (/^\s*url\s*:/m.test(serverBlock)) fail('capacitor.config.ts sets server.url: the app would load its interface remotely');
if (/cleartext\s*:\s*true/.test(capConfig)) fail('capacitor.config.ts enables cleartext http');
const webDir = capConfig.match(/webDir:\s*'([^']+)'/)?.[1];
const outDir = read('scripts/build-native.mjs').match(/OUT_DIR = '([^']+)'/)?.[1];
if (!webDir || webDir !== outDir) fail(`capacitor webDir (${webDir}) is not the native build output (${outDir})`);
else note(`ui packaged inside the app from ${webDir}/, no server.url`);

/* ── the addresses the native build ships ──────────────────────────────────────────────────── */

const nativeBuild = read('scripts/build-native.mjs');
for (const key of ['VITE_SUPABASE_URL', 'VITE_SITE_URL']) {
  const value = nativeBuild.match(new RegExp(`${key}: '([^']+)'`))?.[1] ?? (key === 'VITE_SITE_URL' ? nativeBuild.match(/SITE = '([^']+)'/)?.[1] : undefined);
  let url = null;
  try { url = value ? new URL(value) : null; } catch { url = null; }
  if (!url) fail(`build-native.mjs: ${key} is not a URL`);
  else if (url.protocol !== 'https:') fail(`build-native.mjs: ${key} must be https`);
  else if (['localhost', '127.0.0.1', '::1', '0.0.0.0'].includes(url.hostname)) fail(`build-native.mjs: ${key} points at ${url.hostname}, which no phone can reach`);
}
if (!/VITE_FORMANGLE_MODE: 'production'/.test(nativeBuild)) fail('build-native.mjs does not build the production mode');
if (!/VITE_BASE: '\/'/.test(nativeBuild)) fail('build-native.mjs must build at the root (VITE_BASE=/)');
if (/service_role|sb_secret_|BEGIN [A-Z ]*PRIVATE KEY/.test(nativeBuild + capConfig + plist)) fail('a server-side secret appears in the native build inputs');
note('native build: production mode, https endpoints, no secrets');

/* ── bundle identifier, version, devices ───────────────────────────────────────────────────── */

const appId = capConfig.match(/appId:\s*'([^']+)'/)?.[1];
const ids = [...pbx.matchAll(/PRODUCT_BUNDLE_IDENTIFIER = ([^;]+);/g)].map((m) => m[1].trim());
if (appId !== 'com.rockstackds.formangle') fail(`capacitor appId is ${appId}, expected com.rockstackds.formangle (permanent once in App Store Connect)`);
if (!ids.length || ids.some((id) => id !== appId)) fail(`bundle id disagrees: capacitor ${appId}, Xcode ${[...new Set(ids)].join(', ')}`);
else note(`bundle id: ${appId} (${ids.length} build configurations)`);

const versions = [...new Set([...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1].trim()))];
if (versions.length !== 1) fail(`build configurations disagree about MARKETING_VERSION: ${versions.join(', ')}`);
else if (!/^\d+\.\d+\.\d+$/.test(versions[0])) fail(`MARKETING_VERSION "${versions[0]}" is not x.y.z`);
else note(`version: ${versions[0]} (the build number comes from the workflow run)`);

const families = [...new Set([...pbx.matchAll(/TARGETED_DEVICE_FAMILY = ([^;]+);/g)].map((m) => m[1].trim()))];
if (families.length !== 1 || families[0] !== '1') fail(`version 1 is iPhone only: TARGETED_DEVICE_FAMILY is ${families.join(', ')}`);
else note('devices: iPhone only');

for (const block of pbx.split('isa = XCBuildConfiguration;').slice(1)) {
  if (block.match(/name = (\w+);/)?.[1] === 'Release' && block.includes('baseConfigurationReference')) {
    fail('a Release configuration inherits debug.xcconfig, which turns CAPACITOR_DEBUG on');
  }
}

/* ── push: entitlement, wiring, token forwarding ───────────────────────────────────────────── */

const entitlementsPath = 'ios/App/App/App.entitlements';
if (!existsSync(root(entitlementsPath))) fail(`missing ${entitlementsPath}`);
else {
  const ent = read(entitlementsPath);
  const keys = [...ent.matchAll(/<key>([^<]+)<\/key>/g)].map((m) => m[1]);
  if (!/<key>aps-environment<\/key>\s*<string>production<\/string>/.test(ent)) fail('App.entitlements must declare aps-environment = production');
  if (keys.length !== 1) fail(`App.entitlements must declare only aps-environment (each capability is a profile and a review question), got ${keys.join(', ')}`);
  const wired = [...pbx.matchAll(/CODE_SIGN_ENTITLEMENTS = ([^;]+);/g)].map((m) => m[1].trim());
  if (wired.length !== 2 || wired.some((w) => w !== 'App/App.entitlements')) fail(`CODE_SIGN_ENTITLEMENTS must be App/App.entitlements in both target configurations, got ${wired.join(', ') || 'none'}`);
  else note('entitlements: production push, wired into Debug and Release');
}
if ('@capacitor/push-notifications' in deps) {
  const delegate = read('ios/App/App/AppDelegate.swift');
  for (const [method, post] of [
    ['didRegisterForRemoteNotificationsWithDeviceToken', 'capacitorDidRegisterForRemoteNotifications'],
    ['didFailToRegisterForRemoteNotificationsWithError', 'capacitorDidFailToRegisterForRemoteNotifications'],
  ]) {
    if (!delegate.includes(method) || !delegate.includes(post)) fail(`AppDelegate.swift does not forward ${method}: the APNs token would be silently lost`);
  }
  if (!failures.some((f) => f.startsWith('AppDelegate'))) note('AppDelegate forwards the APNs token to Capacitor');
  // Account holders' notifications (stage 4): the plugin is linked, the app shows alerts while open,
  // and the sender targets this bundle id.
  const spm = read('ios/App/CapApp-SPM/Package.swift');
  if (!spm.includes('CapacitorPushNotifications')) fail('CapApp-SPM does not link CapacitorPushNotifications (run npm run ios:sync)');
  if (!/PushNotifications:\s*\{\s*presentationOptions:\s*\[[^\]]*'banner'/.test(capConfig)) fail('capacitor.config.ts must show notifications as a banner while the app is open');
  const sender = existsSync(root('supabase/functions/_shared/apns.ts')) ? read('supabase/functions/_shared/apns.ts') : '';
  const appId = capConfig.match(/appId:\s*'([^']+)'/)?.[1];
  if (!sender.includes(`'APNS_TOPIC') ?? '${appId}'`)) fail(`the push sender's default topic is not the app's bundle id (${appId})`);
  if (!failures.some((f) => /CapApp-SPM|banner|push sender/.test(f))) note('push notifications: plugin linked, banners in the foreground, sender topic = bundle id');
}

/* ── Formangle's own plugin (printing): compiled, and registered by the storyboard's controller ── */

{
  const storyboard = read('ios/App/App/Base.lproj/Main.storyboard');
  for (const file of ['FormanglePrintPlugin.swift', 'FormangleViewController.swift']) {
    if (!pbx.includes(`${file} in Sources */,`)) fail(`${file} is not in the Sources build phase, so it would not be compiled`);
  }
  if (!/customClass="FormangleViewController" customModuleProvider="target"/.test(storyboard)) fail('Main.storyboard does not use FormangleViewController: the print plugin would never be registered');
  if (!read('ios/App/App/FormangleViewController.swift').includes('registerPluginInstance(FormanglePrintPlugin())')) fail('FormangleViewController does not register FormanglePrintPlugin');
  if (!read('src/native/bridge.ts').includes("registerPlugin<FormanglePrintPlugin>('FormanglePrint')") || !read('ios/App/App/FormanglePrintPlugin.swift').includes('jsName = "FormanglePrint"')) fail('the print plugin name differs between JavaScript and Swift');
  if (!failures.some((f) => /Formangle|print plugin|storyboard/i.test(f))) note('print plugin: compiled, registered, same name on both sides');
}

/* ── Orientation: portrait, except the floor map's full screen (docs/ios/TESTFLIGHT_UX_REVIEW.md) ── */

{
  const controller = read('ios/App/App/FormangleViewController.swift');
  const orientations = [...(plist.match(/<key>UISupportedInterfaceOrientations<\/key>\s*<array>([\s\S]*?)<\/array>/)?.[1] ?? '').matchAll(/<string>(\w+)<\/string>/g)].map((m) => m[1]);
  // iOS only rotates to what Info.plist lists; the controller narrows it back to portrait elsewhere.
  for (const o of ['UIInterfaceOrientationPortrait', 'UIInterfaceOrientationLandscapeLeft', 'UIInterfaceOrientationLandscapeRight']) {
    if (!orientations.includes(o)) fail(`Info.plist does not list ${o}: the floor map could not turn sideways`);
  }
  if (orientations.includes('UIInterfaceOrientationPortraitUpsideDown')) fail('Info.plist lists upside-down portrait, which iPhones with Face ID do not support');
  if (!/allowsLandscape \? \[\.portrait, \.landscapeLeft, \.landscapeRight\] : \.portrait/.test(controller)) fail('FormangleViewController does not keep the app in portrait outside the full-screen map');
  if (!controller.includes('registerPluginInstance(FormangleOrientationPlugin())')) fail('FormangleViewController does not register FormangleOrientationPlugin');
  if (!read('src/native/bridge.ts').includes("registerPlugin<FormangleOrientationPlugin>('FormangleOrientation')") || !controller.includes('jsName = "FormangleOrientation"')) fail('the orientation plugin name differs between JavaScript and Swift');
  // A forced turn (requestGeometryUpdate) leaves the WKWebView half drawn on iOS 26, and WebKit's own
  // element full screen (Capacitor enables it) opens a separate window with a system banner over the map.
  if (/requestGeometryUpdate\s*\(/.test(controller.replace(/\/\/.*$/gm, ''))) fail('FormangleViewController forces the turn (requestGeometryUpdate): the WebView goes half black on iOS 26');
  if (!/!isNative\(\) && root\.requestFullscreen/.test(read('src/tables/host/FloorView.tsx'))) fail('the floor map may call requestFullscreen inside the app: the WebKit full-screen window covers the map with a system banner');
  if (!failures.some((f) => /orientation|sideways|portrait/i.test(f))) note('orientation: portrait app, landscape only for the full-screen floor map');
}

/* ── Info.plist ────────────────────────────────────────────────────────────────────────────── */

const requiredKeys = {
  CFBundleDisplayName: 'the name under the icon',
  ITSAppUsesNonExemptEncryption: 'the export-compliance answer',
  NSCameraUsageDescription: 'image fields offer the camera; without it the app crashes',
  NSPhotoLibraryUsageDescription: 'image fields offer the photo library',
};
for (const [key, why] of Object.entries(requiredKeys)) if (!plist.includes(`<key>${key}</key>`)) fail(`Info.plist is missing ${key} (${why})`);
const usage = [...plist.matchAll(/<key>(NS\w*UsageDescription)<\/key>/g)].map((m) => m[1]);
for (const key of usage) if (!['NSCameraUsageDescription', 'NSPhotoLibraryUsageDescription'].includes(key)) fail(`Info.plist asks for ${key}, which Formangle has no feature for (Apple rejects unused permissions)`);
if (plist.includes('NSAllowsArbitraryLoads')) fail('Info.plist weakens App Transport Security');
if (/<string>armv7<\/string>/.test(plist)) fail('Info.plist requires armv7; current iPhones and Xcode need arm64');
if (!/<key>CFBundleDevelopmentRegion<\/key>\s*<string>he<\/string>/.test(plist)) fail('CFBundleDevelopmentRegion should be he, so system sheets speak Hebrew');
note(`Info.plist: permissions ${usage.join(', ')}; export compliance answered`);

/* ── the App Store icon ────────────────────────────────────────────────────────────────────── */

const iconPath = 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png';
if (!existsSync(root(iconPath))) fail(`missing app icon at ${iconPath}`);
else {
  const png = readFileSync(root(iconPath));
  const width = png.readUInt32BE(16);
  const height = png.readUInt32BE(20);
  const colourType = png[25];
  if (width !== 1024 || height !== 1024) fail(`app icon must be 1024x1024, got ${width}x${height}`);
  // 4 and 6 carry alpha; a tRNS chunk adds it to the others. App Store Connect rejects either at upload.
  if (colourType === 4 || colourType === 6 || png.includes(Buffer.from('tRNS'))) fail('app icon has an alpha channel (run node scripts/make-native-assets.mjs)');
  else note('app icon: 1024x1024, no alpha');
}
for (const s of ['splash-light.png', 'splash-dark.png']) {
  if (!existsSync(root(`ios/App/App/Assets.xcassets/Splash.imageset/${s}`))) fail(`missing launch image ${s}`);
}

/* ── privacy manifest: present, shipped, and in step with App Store Connect ─────────────────── */

const manifestPath = 'ios/App/App/PrivacyInfo.xcprivacy';
if (!existsSync(root(manifestPath))) fail(`missing ${manifestPath}`);
else {
  const manifest = read(manifestPath);
  if (!/PrivacyInfo\.xcprivacy in Resources \*\/,/.test(pbx)) fail('PrivacyInfo.xcprivacy is not in the Resources build phase, so it would not ship');
  if (!/<key>NSPrivacyTracking<\/key>\s*<false\/>/.test(manifest)) fail('PrivacyInfo.xcprivacy must declare NSPrivacyTracking = false');
  const expected = ['Name', 'EmailAddress', 'PhoneNumber', 'PhotosorVideos', 'OtherUserContent', 'UserID', 'DeviceID'].map((t) => `NSPrivacyCollectedDataType${t}`);
  const declared = [...manifest.matchAll(/<key>NSPrivacyCollectedDataType<\/key>\s*<string>([^<]+)<\/string>/g)].map((m) => m[1]);
  if (declared.length !== expected.length || expected.some((t) => !declared.includes(t))) fail(`privacy manifest data types must be exactly: ${expected.join(', ')} (and the App Store Connect answers with them)`);
  if (/<key>NSPrivacyCollectedDataTypeTracking<\/key>\s*<true\/>/.test(manifest)) fail('a collected data type is marked as tracking');
  if ('@capacitor/preferences' in deps && !manifest.includes('CA92.1')) fail('Preferences uses UserDefaults: the manifest must give reason CA92.1');
  note(`privacy manifest: shipped, no tracking, ${declared.length} data types`);
}

/* ── the shared scheme a clean CI checkout needs ───────────────────────────────────────────── */

const schemePath = 'ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme';
if (!existsSync(root(schemePath))) fail(`missing shared scheme ${schemePath}: a clean clone has no scheme to build`);
else {
  const scheme = read(schemePath);
  const target = pbx.match(/([0-9A-F]{24}) \/\* App \*\/ = \{\s*isa = PBXNativeTarget;/)?.[1];
  if (!scheme.includes('BuildableName = "App.app"') || (target && !scheme.includes(target))) fail('the shared scheme does not build the App target');
  if (!/<ArchiveAction[^>]*buildConfiguration = "Release"/.test(scheme)) fail('the shared scheme archives something other than Release');
  note('shared scheme: App, archives Release');
}

/* ── one Capacitor, version 8 (Xcode 26) ───────────────────────────────────────────────────── */

const capVersions = ['@capacitor/core', '@capacitor/ios', '@capacitor/cli'].map((d) => deps[d]);
if (capVersions.some((v) => !v)) fail('Capacitor core, ios and cli must all be dependencies');
else if (new Set(capVersions).size !== 1 || !/^8\./.test(capVersions[0])) fail(`Capacitor core/ios/cli must be the same exact 8.x version, got ${capVersions.join(', ')} (9 needs Xcode 27)`);
else note(`runtime: Capacitor ${capVersions[0]}`);
const foreign = ['expo', 'react-native', 'expo-router', 'expo-updates'].filter((d) => d in deps);
if (foreign.length) fail(`Expo / React Native packages present: ${foreign.join(', ')}`);

/* ── the cloud build ───────────────────────────────────────────────────────────────────────── */

const workflowPath = '.github/workflows/ios-build.yml';
if (!existsSync(root(workflowPath))) fail(`missing ${workflowPath}`);
else {
  const wf = read(workflowPath);
  if (/\bpull_request(_target)?\s*:/.test(wf)) fail('ios-build.yml must not run on pull requests (signing secrets, public repository)');
  if (!/environment:\s*ios-release/.test(wf)) fail('ios-build.yml must keep the signing job behind the ios-release environment');
  if (!/timeout-minutes:/.test(wf)) fail('ios-build.yml has no timeout');
  note('cloud build: present, no pull_request trigger, signing behind ios-release');
}

report();

function report() {
  for (const line of notes) console.log(`  ok   ${line}`);
  if (failures.length) {
    console.error('\niOS release checks failed:');
    for (const line of failures) console.error(`  FAIL ${line}`);
    process.exit(1);
  }
  console.log('\niOS release checks passed.');
  process.exit(0);
}
