import { WARMTH_STEPS, warmthFilterId, warmthMatrix } from '~/utils/photo-adjust';

/**
 * SSD-CAT-FOTO-001 §24.3 — the warmth filters the photos refer to (`url(#wps-calidez-…)`), once
 * per page. Hidden and outside the reading order.
 */
export function PhotoAdjustFilters() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <defs>
        {WARMTH_STEPS.filter((step) => step !== 0).map((step) => (
          <filter key={step} id={warmthFilterId(step)} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={warmthMatrix(step)} />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
