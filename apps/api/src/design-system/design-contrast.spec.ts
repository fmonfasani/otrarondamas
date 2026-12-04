import { BASELINE_TOKENS } from './design-tokens.snapshot';
import { MIN_STATUS_DISTANCE, checkTokens, contrastOf, distanceOf } from './design-contrast';

const baseline = Object.fromEntries(BASELINE_TOKENS);

describe('DSM Stage 3 — blocking checks (§13, D-20)', () => {
  it('matches the panel test converter (white on #d97757 is 3.12:1)', () => {
    expect(contrastOf(baseline, '#ffffff', '#d97757')).toBeCloseTo(3.12, 2);
  });

  it('the published baseline passes every check', () => {
    const failed = checkTokens(baseline).filter((c) => !c.ok);
    expect(failed).toEqual([]);
  });

  it('the four status tones are apart in the baseline (D-20 threshold has room)', () => {
    const tones = ['success', 'warning', 'info', 'danger'].map((s) => `var(--status-${s}-fg)`);
    const distances = tones.flatMap((a, i) =>
      tones.slice(i + 1).map((b) => distanceOf(baseline, a, b)),
    );
    expect(Math.min(...distances)).toBeGreaterThan(MIN_STATUS_DISTANCE);
  });

  it('blocks a primary text that becomes unreadable', () => {
    const failed = checkTokens({ ...baseline, '--text-primary': '#cccccc' }).filter((c) => !c.ok);
    expect(failed.map((c) => c.id)).toContain('contrast:text-primary/--surface-card');
  });

  it('blocks two status tones that look the same (D-20)', () => {
    const failed = checkTokens({ ...baseline, '--tone-yellow-fg': '#4f9a3b' }).filter((c) => !c.ok);
    expect(failed.map((c) => c.id)).toContain('status:success-warning');
  });

  it('fails closed when a reference cannot be resolved', () => {
    const { ['--tone-red-fg']: _gone, ...rest } = baseline;
    expect(checkTokens(rest).find((c) => c.id === 'status:info-danger')?.ok).toBe(false);
  });
});
