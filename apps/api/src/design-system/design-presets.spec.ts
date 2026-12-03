import { applyChanges, effectiveValues, reportOf } from './design-draft';
import { DESIGN_PRESETS } from './design-presets';

describe('DSM presets', () => {
  const baseline = effectiveValues(null);

  it('offers three presets with distinct ids', () => {
    expect(DESIGN_PRESETS.map((p) => p.id)).toEqual(['clasico', 'salmon', 'alto-contraste']);
  });

  it.each(DESIGN_PRESETS.map((p) => [p.id, p] as const))(
    '%s applies over the baseline and passes every contrast and distance check',
    (_id, preset) => {
      const values = applyChanges(baseline, preset.changes);
      const report = reportOf(values, baseline);
      expect(report.failed.map((c) => c.id)).toEqual([]);
    },
  );

  it('the classic preset is the baseline itself', () => {
    expect(applyChanges(baseline, DESIGN_PRESETS[0].changes)).toEqual(baseline);
  });
});
