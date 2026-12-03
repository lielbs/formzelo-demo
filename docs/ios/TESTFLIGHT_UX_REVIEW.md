# TestFlight UX review: iPhone layout and visual quality

Branch `ux/testflight-polish` (from `main` at `1d287a7`), prepared on 2026-12-03.

Source of truth for the defects: the founder's description of a TestFlight screen recording and one screenshot (Settings → מראה). **Neither file was available in this session.** Every defect below was reproduced on the app build (`VITE_NATIVE=1`) in WebKit at real iPhone sizes, with the safe areas set to an iPhone's values. No real iPhone was used.

## 1. Problems found and their root causes

| # | What the founder saw | Root cause | Where it was fixed |
|---|---|---|---|
| 1 | Headers, date controls and navigation buttons partly under the status bar / Dynamic Island; on some screens the top navigation looked missing | Inside the iOS app the WebView runs under the status bar (`capacitor.config.ts`: `contentInset: 'never'`, `viewport-fit=cover`). Only one header in the whole app (the marketing site's) paid `env(safe-area-inset-top)`. The shared top-bar class `.fz-topbar` (app navigation bar, shift header, menu-editor preview) never did. In Safari and in the home-screen web app the status bar sits *outside* the page, so the bug never showed there | `src/index.css`: one set of safe-area tokens (`--fz-safe-top/bottom/left/right`), and `.fz-topbar` pays the top one. Every other edge-pinned element uses the tokens |
| 2 | Settings → מראה: text, icons and the light/dark control on top of each other | **Class-name collision.** `.fz-seg` is the app's segmented control *and* the customer form's 4px progress strip (`src/theme/theme.css`, `premium.css`). The form stylesheets load with the first form or preview (the forms list loads them), and from then on the strip's `height: 4px; flex: 1` applied to the Settings control: it collapsed to 6px and its labels spilled over the description. The same collision also hit the Analytics range tabs and the studio's pane tabs. Two more collisions were found by the new test: the app's `Card` (`.fz-card`, used on nearly every screen) and the Tables page root (`.fz-page`) picked up the form renderer's background and radius rules | The renderer's strip is now `.fz-progress-seg`. The app's card is `.fz-ui-card`, the Tables page root `.tb-page`, the app's alert icon `.fz-alert-icon`. `src/test/cssScopes.test.ts` fails if any class name is defined by both families again |
| 3 | White strips at the top and bottom of public forms; the form looks like a website inside frames | Behind every form, and in the status bar (`theme-color`), sat the app's own colours (`#F7F7F8`, `#FDFDFD`, `#0E0F12`), not the business's. An overscroll revealed them, and Safari tinted its bar with them. On a phone the form was a framed card inside a framed page, and the bottom "המשך" bar was a white slab on a coloured page | `src/lib/pageEdges.ts`: while a branded page is shown, the page colour sits behind it and the status bar takes the colour of whatever is at the top edge. Inside the app the status bar text turns light or dark to match. When the top differs from the body, the rubber band is off. `src/theme/page.css` (loaded last, live page only): the first element pays the status bar in its own colour, the opening runs edge to edge, the step card dissolves into the page, and the bottom bar is the page colour behind glass. Designs whose frame is their identity (playful flow, bold cards) keep a slimmer frame |
| 4 | No way to see the floor plan sideways | `Info.plist` allowed portrait only. Page JavaScript cannot unlock orientation on iOS | Native: `FormangleOrientationPlugin` (in `FormangleViewController.swift`) plus landscape in `Info.plist`. The app stays portrait everywhere; opening the full-screen map turns the screen sideways, and closing turns it back. Web: the full map is an overlay, with the same landscape layout when the phone is held sideways |
| 5 | (found in the audit) Text larger than the iPhone default was ignored | A WKWebView does not follow the iPhone's text size | `src/lib/textSize.ts`: the app reads the system body size (`-apple-system-body`) and grows text by the same ratio, capped at 135% (`-webkit-text-size-adjust`). The bottom tab bar keeps its size, as iOS's own does |
| 6 | (found in the audit) Small fixes | The phone menu drawer's content sat under the status bar, with a 36px close button. Sheets could reach under the status bar on short phones. The guest pages' top buttons (English, display) sat under the status bar. The sticky menu-category bar stuck under the status bar. The "four steps" card had a 32px dismiss button. At 135% text the reports toolbar scrolled sideways on an iPhone SE, and the venue-type tag touched the venue name. The "add to Home Screen" card could appear inside the app build | Each in its own file (see §3) |

## 2. Shared components fixed

- **Safe areas:** `src/index.css` (tokens, `.fz-topbar`, the dock, sheets, action sheet, confirm sheet, pull to refresh), `src/tables/host/host.css` (sheets, full map), `src/theme/theme.css` (form bottom bar).
- **Top bars:**
  - `NavBar` (via `.fz-topbar`);
  - the shift header;
  - the menu-editor preview bar;
  - the phone menu drawer (`AppLayout` → `Sidebar drawer`);
  - the marketing site's two headers (`SiteChrome`);
  - the guest pages' header (`PublicShell`);
  - the owner preview banner (`PagePreview`);
  - the guest menu's category bar.
- **Stylesheet scopes:** `Card` (`ui.tsx`), `Confirm`, the form progress (`renderer/parts.tsx`), the Tables page roots.
- **Branded page edges:** `Shell` in `PublicFlow.tsx` (forms, track page, notices) and `PublicShell` (Tables booking, menu, waitlist, manage).

## 3. Files changed

`src/index.css`, `src/theme/{theme,premium}.css`, `src/theme/page.css` (new), `src/theme/ThemeScope.tsx`, `src/lib/{pageEdges,textSize}.ts` (new, with tests), `src/lib/native.ts`, `src/native/bridge.ts`, `src/components/{AppLayout,Confirm,InstallCard,SiteChrome,ui}.tsx`, `src/pages/PublicFlow.tsx`, `src/pages/app/Dashboard.tsx`, `src/renderer/parts.tsx`, `src/tables/tables.css`, `src/tables/host/{host.css,FloorView,HostShift,DetailPanel}.tsx`, `src/tables/owner/{MenuEditor,PublicPagesStudio,ReportsPage}.tsx`, `src/tables/public/{PublicShell,MenuPage,PagePreview}.tsx`, `src/test/cssScopes.test.ts` (new), `ios/App/App/{FormangleViewController.swift,Info.plist}`, `scripts/check-ios-release.mjs`, `e2e/mock/ios-layout-audit.mjs` (new).

## 4. Native configuration changes

- **`Info.plist` → `UISupportedInterfaceOrientations`:** portrait, landscape left and landscape right. Upside-down stays out.
- **`FormangleViewController.supportedInterfaceOrientations`:** portrait unless `allowsLandscape`, so the app does **not** rotate on any other screen.
- **`FormangleOrientationPlugin.setLandscape({ allow, turn })`:**
  - iOS 16 and later use `setNeedsUpdateOfSupportedInterfaceOrientations` and `requestGeometryUpdate`;
  - iOS 15 uses the documented device-orientation fallback.
- **Same Swift file:** the plugin lives in `FormangleViewController.swift`, so `project.pbxproj` needs no change. It is registered next to the print plugin.
- **`scripts/check-ios-release.mjs`:** now fails if the orientation list, the portrait guard or the plugin registration goes missing.
- **No change** to `capacitor.config.ts`, entitlements, signing, the bundle ID, the version or the privacy manifest.

## 5. Landscape floor-map mode

- **Opening the map:** the shift's map → "מפה במסך מלא" (the expand button beside the zoom buttons). In the app the screen turns sideways. In Safari or the home-screen web app the map fills the window, and holding the phone sideways gives the same layout.
- **Landscape layout:**
  - the room takes the screen;
  - a slim rail sits on the start side with a labelled "סגירת המפה" (close map) button first, then the area picker, the legend and the zoom buttons;
  - the notch side is padded;
  - the room is never mirrored (`dir="ltr"` map box).
- **Leaving:** "סגירת המפה", Escape on a keyboard, or widening past 1024px.
- **Through a turn:** the centre, the zoom and the selected table stay (the view is kept as a centre and a scale, and the canvas re-measures itself). Tested: 160% before and after a turn.
- **Pinch, double-tap and drag** work as before. The page under the map can't scroll while it is full screen.

## 6. Test evidence

| Check | Result |
|---|---|
| `npm run typecheck` | passed |
| `npm run lint` | passed |
| `npm test` (vitest) | 744 passed, 72 skipped (the database suites, which need a local Supabase) |
| New unit tests: `cssScopes`, `pageEdges`, `textSize` | 10 passed |
| `npm run build:native` (the app bundle) | passed |
| `npm run build:cloudflare` (the production web build) | passed, 938 files |
| `npm run check:ios` (native configuration) | passed, including the new orientation checks |
| Swift compile: `ios-build.yml` → compile-check on this branch (run 47130510592, macOS, Xcode) | passed |
| `e2e/responsive.spec.ts` against the demo, 10 routes × 8 widths (320–1440) | passed |
| `e2e/responsive.spec.ts`, 4 production-mode routes | **not valid here.** This worktree has no `.env` with a publishable key, so those pages refuse to start. Unrelated to these changes |
| `e2e/mock/dark-contrast.mjs` (axe colour contrast, every tab and state), Formangle and Tables | 0 unreadable spots in each |
| `e2e/mock/ios-layout-audit.mjs`, app screens, iPhone SE / 15 Pro / 15 Pro Max, light and dark | 108 screens, 0 findings |
| Same audit, customer forms | 36 screens, 0 findings |
| Same audit at 135% text | 24 form screens, 0 findings (app screens checked during the fixes: 0 left) |
| Same audit, full-screen map in landscape | 2 screens, 0 findings; zoom 160% kept through the turn |

**Not run here:**
- Database tests (`supabase test db`) and the Tables browser journeys need Docker and a local Supabase. They run in CI (`production-foundation.yml`) on push. No database file was changed.
- Real iPhone and iPad hardware.

### Before and after (iPhone 15 Pro, safe-area zones drawn in pink)

| Screen | Image |
|---|---|
| Settings → מראה, after a form had been opened | ![Settings](testflight-ux/settings.jpg) |
| Shift header under the Dynamic Island | ![Shift header](testflight-ux/shift-header.jpg) |
| Public form, Urban Table (dark opening, light body) | ![Urban Table form](testflight-ux/form-urban-table.jpg) |
| Public form, Bloom | ![Bloom form](testflight-ux/form-bloom.jpg) |
| Full-screen map in landscape, light and dark (new) | ![Map, light](testflight-ux/map-landscape.jpg) ![Map, dark](testflight-ux/map-landscape-dark.jpg) |

The full sets go to `test-evidence/ios/layout-before/` and `layout-after/` (not committed).

## 7. How the audit works (regression coverage)

`e2e/mock/ios-layout-audit.mjs` opens every app screen in WebKit at full iPhone screen sizes. It does so the way a phone reaches it: through the forms list first, so the form stylesheets are loaded. It sets the app's safe-area tokens to an iPhone's values and draws the status-bar, home-indicator and notch zones on each screenshot.

It reports:
- anything you can tap that sits under a system zone;
- overlapping text within one layer;
- anything you can tap left under the bottom bar at the end of the scroll;
- horizontal overflow and page errors;
- on public pages, an edge colour that differs from the page.

Run with `STRICT=1` and it exits non-zero, for CI. The CSS-scope unit test guards the Settings defect without a browser.

## 8. iPhone / iPad verification matrix

| Device (points) | Portrait, light | Portrait, dark | 135% text | Landscape map | Real device |
|---|---|---|---|---|---|
| iPhone SE 3 (375×667, status bar 20) | audit | audit | audit | n/a | not tested |
| iPhone 15 Pro (393×852, Dynamic Island 59 / home 34) | audit | audit | audit | audit (852×393) | not tested |
| iPhone 15 Pro Max (430×932) | audit | audit | n/a | n/a | not tested |
| iPad | The app is **iPhone-only** (`TARGETED_DEVICE_FAMILY = 1`), so on an iPad it runs as a scaled iPhone app. The web app at 768 and 1024 is covered by `responsive.spec.ts` | | | | not tested |

Audit results of this run (2026-12-03, after the fixes):

| Group | Screens checked | With findings |
|---|---|---|
| App screens (18) × SE / 15 Pro / 15 Pro Max × light / dark | 108 | 0 |
| Customer forms (6) × three phones × light / dark | 36 | 0 |
| Customer forms at 135% text × SE / 15 Pro × light / dark | 24 | 0 |
| Full-screen map, 15 Pro landscape × light / dark | 2 | 0 |

The same audit before the fixes found the shift header, the date picker, the menu-editor preview bar, the guest header buttons and the phone drawer under the status bar, and the Settings control collapsed. At 135% text it also found the reports toolbar and the guest venue tag (both fixed).

### Real-iPhone checklist (10 minutes, on the next TestFlight build)

1. Open the app. Check the home screen, Requests, Forms, Tables and Settings: nothing under the clock or the Dynamic Island, and the back buttons can be tapped.
2. Settings → מראה: switch device / light / dark. The control is a clean row, and the text below it is readable.
3. Open a form from the Forms list, then go to Settings again: still clean. This is the original defect.
4. Tables → a venue → open the shift. Check the header and the date picker, then pull down to refresh.
5. Map → "מפה במסך מלא": the screen turns sideways. Pinch, zoom, tap a table, close. The app is back in portrait, and nothing else in the app rotates.
6. Settings → Display & Brightness → Text Size, two steps larger. Back in the app: the text is larger, nothing overlaps, and the bottom bar stays the same size.
7. On the iPhone, in Safari, open a public form (`/live/f/<slug>`): the colour reaches the top and the bottom with no white strip, including when you scroll fast to either end.
8. Dark mode on the iPhone: repeat 1 and 4.

## 9. TestFlight build instructions (after approval only)

1. Review and merge `ux/testflight-polish` into `main`. CI runs the typecheck, the unit, database and browser tests, the build, and `check:ios`.
2. **Compile-check:** run the workflow **Build the iOS app** (`ios-build.yml`) with mode **compile-check** on the branch, before merging if possible:

   ```
   gh workflow run ios-build.yml --ref ux/testflight-polish -f mode=compile-check
   ```

   Done for this branch: run 47130510592 passed.
3. **Archive:** after merging, run the same workflow on `main` with mode **archive**. It signs and uploads to TestFlight, and the build number is the run number. The signing secrets are in place: the archive of 2026-12-01 (run 46669405933) signed and uploaded.
4. **TestFlight:** add the build to the internal testers' group, and run the checklist in §8.

## 10. Release risks

- **The orientation code compiles (CI) but has only run in tests, not on a phone.** The turn uses Apple's documented calls; the real-iPhone checklist (step 5) is its first run.
- **Turning sideways is a request.** iOS may decline a geometry update while a system sheet is presented. The map is still usable in portrait, and the phone's own turn still works while the map is open.
- **Text size can't be verified here.** Desktop WebKit ignores `-webkit-text-size-adjust` and `-apple-system-body`. The layouts were checked with an emulation (every element's text grown by 35%), and the real scaling needs the device (checklist step 6).
- **Public forms look different on phones, by design.** The step card no longer has its own frame on the live page. Owners' previews in the studio keep the framed look, so a preview and the live phone page now differ in this one respect.
- **The overscroll is off on some branded pages:** those whose top colour differs from the body. A page then does not bounce at the ends.
- **iPad** stays iPhone-only. Adding iPad needs its own layouts and App Store screenshots: a product decision.

## 11. Rollback

Every change is in this branch's commits; `git revert` of the merge restores the previous behaviour. Nothing in the database, hosting or signing changed. In the app, a rollback means a new TestFlight build from the reverted `main`.
