import { describe, expect, it } from 'vitest';
import { GLASS_PRESS_SCALE, PRESSABLE, pressScale, scaleFor, tapHaptic } from './press';

describe('tap feedback', () => {
  it('sinks small controls more than wide ones and cards least', () => {
    expect(pressScale(44, 44)).toBe(0.88);
    expect(pressScale(120, 44)).toBe(0.94);
    expect(pressScale(340, 52)).toBe(0.97);
    expect(pressScale(360, 200)).toBe(0.985);
    expect(pressScale(44, 44)).toBeLessThan(pressScale(120, 44));
  });

  it('swells floating glass controls under the finger and sinks the rest', () => {
    const el = (classes: string[]) => ({ matches: (sel: string) => sel.split(',').some((p) => classes.includes(p.trim())) }) as unknown as Element;
    expect(scaleFor(el(['.fz-glass']), 62, 62)).toBe(GLASS_PRESS_SCALE);
    expect(scaleFor(el(['.fz-navback']), 44, 44)).toBe(GLASS_PRESS_SCALE);
    expect(GLASS_PRESS_SCALE).toBeGreaterThan(1);
    expect(scaleFor(el(['button']), 44, 44)).toBe(0.88);
  });

  it('covers buttons, links and ARIA controls but never disabled buttons', () => {
    expect(PRESSABLE).toContain('button:not([disabled])');
    expect(PRESSABLE).toContain('a[href]');
    expect(PRESSABLE).toContain('[role="radio"]');
    expect(PRESSABLE).not.toMatch(/(^|,)button(,|$)/);
  });

  it('ticks for pickers, taps for other controls, and stays quiet in the dock or when disabled', () => {
    // A stand-in element: matches a selector list when one of its parts is one of the attributes.
    const el = (attrs: string[], inside: string | null = null) => ({
      matches: (sel: string) => sel.split(',').some((part) => attrs.includes(part.trim())),
      closest: (sel: string) => (inside && sel.includes(inside) ? {} : null),
    }) as unknown as Element;
    expect(tapHaptic(el(['[role="tab"]']))).toBe('selection');
    expect(tapHaptic(el(['[aria-pressed]']))).toBe('selection');
    expect(tapHaptic(el(['button']))).toBe('light');
    expect(tapHaptic(el(['button'], '.fz-dock'))).toBeNull();
    expect(tapHaptic(el(['button'], '[data-no-haptic]'))).toBeNull();
    expect(tapHaptic(el(['[disabled]']))).toBeNull();
  });
});
