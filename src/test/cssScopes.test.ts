import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Two families of stylesheets share one page: the staff app (index.css, Tables) and the customer
 * form renderer (src/theme/*.css, loaded with the first form or preview). A class name defined in
 * both lets the renderer's rule land on the app once any form has loaded: that is how the
 * Settings "מראה" control collapsed to 6px and its labels spilled over the text (TestFlight review,
 * docs/ios/TESTFLIGHT_UX_REVIEW.md). Each family keeps its own names.
 */
const read = (path: string) => readFileSync(path, 'utf8');
const classes = (css: string) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.((?:fz|hs|tb|pp)-[A-Za-z0-9_-]+)/g)].map((m) => m[1]));
const union = (files: string[]) => new Set(files.flatMap((f) => [...classes(read(f))]));

const APP = ['src/index.css', 'src/tables/tables.css', 'src/tables/host/host.css'];
const RENDERER = ['src/theme/theme.css', 'src/theme/premium.css', 'src/theme/signature.css', 'src/theme/atelier.css', 'src/theme/media.css', 'src/theme/page.css'];
// Shared on purpose: scope markers that both families read (the dark-mode switch, the light island
// for customer previews inside the dark app, the phone frame around a preview).
const SHARED = new Set(['fz-dark', 'fz-light', 'fz-phone-frame']);

describe('stylesheet scopes', () => {
  it('no class name is defined by both the staff app and the customer form renderer', () => {
    const renderer = union(RENDERER);
    const clashes = [...union(APP)].filter((c) => renderer.has(c) && !SHARED.has(c)).sort();
    expect(clashes).toEqual([]);
  });

  it('the app components use their own names, not the renderer ones', () => {
    expect(read('src/components/ui.tsx')).toMatch(/'fz-ui-card /);
    expect(read('src/tables/theme.tsx')).toMatch(/className="fz-seg w-full"/);
    expect(read('src/renderer/parts.tsx')).toMatch(/className="fz-progress-seg"/);
  });
});
