"use client";

/**
 * Move sounds, made in the browser (no audio files): a short wooden "tap"
 * for a move and a slightly fuller knock for a capture. Players can turn
 * them off with the speaker button next to the board colours.
 */

const KEY = "smc-board-sound";
export const SOUND_EVENT = "smc-board-sound";

export function soundOn(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(SOUND_EVENT));
}

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
  return ctx;
}

// Browsers only allow sound after the person has touched the page once.
if (typeof window !== "undefined") {
  const unlock = () => {
    audio();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

/** One knock: a burst of filtered noise (the wood) plus a low thump (the piece landing). */
export function playMoveSound(capture = false) {
  if (!soundOn()) return;
  const ac = audio();
  if (!ac || ac.state !== "running") return;
  const t = ac.currentTime;
  const len = Math.floor(ac.sampleRate * 0.06);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
  const noise = ac.createBufferSource();
  noise.buffer = buf;
  const band = ac.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = capture ? 1500 : 2200;
  band.Q.value = 1.2;
  const nGain = ac.createGain();
  nGain.gain.value = capture ? 0.9 : 0.7;
  noise.connect(band).connect(nGain).connect(ac.destination);
  noise.start(t);

  const osc = ac.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(capture ? 190 : 240, t);
  osc.frequency.exponentialRampToValueAtTime(capture ? 90 : 120, t + 0.08);
  const oGain = ac.createGain();
  oGain.gain.setValueAtTime(capture ? 0.55 : 0.35, t);
  oGain.gain.exponentialRampToValueAtTime(0.001, t + (capture ? 0.12 : 0.08));
  osc.connect(oGain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.15);
}

/** Number of pieces in a FEN's board part (fewer than before = a capture). */
export const pieceCount = (fen: string) => (fen.split(" ")[0].match(/[a-zA-Z]/g) ?? []).length;
