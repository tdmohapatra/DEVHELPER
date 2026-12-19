import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SoundEvent = "success" | "error" | "copy" | "notification" | "hover";

interface SoundState {
  /** Master switch for action cues. Off by default — sounds must be opted into. */
  enabled: boolean;
  /** Subtle tactile tick when hovering over items in the tools menu. On by default. */
  hoverEnabled: boolean;
  volume: number; // 0..1
  set: (patch: Partial<Pick<SoundState, "enabled" | "hoverEnabled" | "volume">>) => void;
}

export const useSoundStore = create<SoundState>()(
  persist(
    (set) => ({
      enabled: false,
      hoverEnabled: true,
      volume: 0.3,
      set: (patch) => set(patch),
    }),
    { name: "devhelper-sound" },
  ),
);

// Lazily-created shared AudioContext. Created on first use so browser autoplay policies
// are respected without blocking normal UI operation.
let ctx: AudioContext | null = null;
let lastHoverAt = 0;

function audioCtx(): AudioContext | null {
  try {
    if (typeof window === "undefined") return null;
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    return ctx;
  } catch {
    return null;
  }
}

if (typeof window !== "undefined") {
  const unlock = () => {
    const c = audioCtx();
    if (c?.state === "running") {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    }
  };
  window.addEventListener("pointerdown", unlock, { passive: true });
  window.addEventListener("keydown", unlock, { passive: true });
}

function tone(c: AudioContext, freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  // Soft attack/decay envelope to avoid clicks.
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  osc.connect(g).connect(c.destination);
  osc.start(c.currentTime + start);
  osc.stop(c.currentTime + start + dur + 0.02);
}

/**
 * Play a soft pitch-glided hover tick without queueing on a suspended context.
 */
function hoverTick(c: AudioContext, gain: number) {
  if (c.state !== "running") return;
  const now = performance.now();
  if (now - lastHoverAt < 45) return;
  lastHoverAt = now;

  const osc = c.createOscillator();
  const g = c.createGain();
  const t = c.currentTime;
  osc.type = "sine";
  osc.frequency.setValueAtTime(660, t);
  osc.frequency.exponentialRampToValueAtTime(980, t + 0.028);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
  osc.connect(g).connect(c.destination);
  osc.start(t);
  osc.stop(t + 0.04);
}

/**
 * Play a short synthesized cue for a meaningful state change or menu hover.
 * Never throws — audio failures must not affect the app.
 */
export function playSound(event: SoundEvent): void {
  const { enabled, hoverEnabled, volume } = useSoundStore.getState();
  if (event === "hover" ? !hoverEnabled : !enabled) return;
  const c = audioCtx();
  if (!c) return;
  const v = Math.max(0, Math.min(1, volume)) * 0.5;
  try {
    switch (event) {
      case "hover":
        hoverTick(c, v * 0.28);
        break;
      case "success":
        tone(c, 660, 0, 0.09, "sine", v);
        tone(c, 880, 0.08, 0.12, "sine", v);
        break;
      case "error":
        tone(c, 200, 0, 0.2, "square", v * 0.7);
        break;
      case "copy":
        tone(c, 1180, 0, 0.045, "sine", v * 0.8);
        break;
      case "notification":
        tone(c, 520, 0, 0.12, "sine", v);
        break;
    }
  } catch {
    /* ignore — audio is best-effort */
  }
}
