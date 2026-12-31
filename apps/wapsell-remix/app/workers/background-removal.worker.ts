/// <reference lib="webworker" />
import { autoAlpha, prepare } from '~/utils/background-removal';

/**
 * SSD-CAT-FOTO-001 §26.1 — the heavy part of taking the background out, off the page's thread so
 * the screen keeps answering. «prepare» once per photo; «mask» each time the slider moves.
 */
type Ask =
  | { type: 'prepare'; rgba: Uint8ClampedArray; width: number; height: number }
  | { type: 'mask'; threshold: number };

let state: { dist: Float32Array; width: number; height: number } | null = null;

self.onmessage = (event: MessageEvent<Ask>) => {
  const ask = event.data;
  if (ask.type === 'prepare') {
    const { dist, hard } = prepare(ask.rgba, ask.width, ask.height);
    state = { dist, width: ask.width, height: ask.height };
    self.postMessage({ type: 'prepared', hard });
    return;
  }
  if (!state) return;
  const alpha = autoAlpha(state.dist, state.width, state.height, ask.threshold);
  self.postMessage({ type: 'mask', threshold: ask.threshold, alpha }, [alpha.buffer]);
};
