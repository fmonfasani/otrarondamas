/**
 * D-INVQR-11: a short sound, and a vibration where the phone allows it, after each read in the
 * count, so the person does not have to look at the screen. Browser only; every call is safe on
 * the server and on browsers that lack sound or vibration.
 *
 * - Sound: Web Audio. iPhone and Android only allow it after the person touches the page, so
 *   `unlockFeedback` runs on the first touch or key press of the screen.
 * - Vibration: `navigator.vibrate`, which Android has. Safari on iPhone does not let a web page
 *   vibrate, so there only the sound is heard.
 */

export type FeedbackKind = 'ok' | 'error';

/** One beep: pitch in Hz and length in ms. */
type Tone = { hz: number; ms: number };

export const FEEDBACK: Record<FeedbackKind, { tones: Tone[]; vibrate: number[] }> = {
  ok: { tones: [{ hz: 1320, ms: 90 }], vibrate: [60] },
  error: { tones: [{ hz: 330, ms: 140 }, { hz: 247, ms: 220 }], vibrate: [120, 80, 120] },
};

const GAP_MS = 60;
const VOLUME = 0.15;

type AudioCtor = new () => AudioContext;
let context: AudioContext | null = null;

function audioClass(): AudioCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

/** Call from a touch or key press: browsers keep sound off until the person interacts. */
export function unlockFeedback(): void {
  try {
    if (!context) {
      const Ctor = audioClass();
      if (!Ctor) return;
      context = new Ctor();
    }
    if (context.state === 'suspended') void context.resume();
  } catch {
    context = null;
  }
}

/** Beeps (and vibrates where it can) for a read that counted (`ok`) or one that did not. */
export function signalRead(kind: FeedbackKind): void {
  const pattern = FEEDBACK[kind];
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern.vibrate);
  } catch {
    // Some browsers throw when vibration is blocked; the sound still plays.
  }
  if (!context || context.state !== 'running') return;
  try {
    let at = context.currentTime;
    for (const tone of pattern.tones) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'square';
      oscillator.frequency.value = tone.hz;
      gain.gain.setValueAtTime(VOLUME, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + tone.ms / 1000);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + tone.ms / 1000);
      at += (tone.ms + GAP_MS) / 1000;
    }
  } catch {
    // No sound is not an error: the message on screen says the same.
  }
}
