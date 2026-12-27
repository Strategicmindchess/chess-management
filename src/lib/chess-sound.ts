"use client";

/**
 * Sounds, made in the browser (no audio files): a short wooden "tap" for a
 * move, a slightly fuller knock for a capture, a rising horn call when a
 * tournament starts and a closing fanfare when it ends. Players can turn
 * them off with the speaker button.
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

// Browsers only allow sound after the person has touched the page once (a
// phone counts it when the finger is lifted): keep trying until it works.
if (typeof window !== "undefined") {
  const events = ["pointerdown", "pointerup", "click", "keydown"] as const;
  const unlock = () => {
    if (audio()?.state === "running") events.forEach((e) => window.removeEventListener(e, unlock));
  };
  events.forEach((e) => window.addEventListener(e, unlock));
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

/** One note: a soft brass-like tone (two voices), or a bell. */
function note(ac: AudioContext, out: AudioNode, freq: number, at: number, len: number, loud: number, bell = false) {
  for (const [mult, share, type] of bell ? ([[1, 1, "sine"], [2.76, 0.35, "sine"]] as const) : ([[1, 0.6, "triangle"], [2, 0.12, "sawtooth"]] as const)) {
    const osc = ac.createOscillator();
    osc.type = type;
    osc.frequency.value = freq * mult;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(loud * share, at + (bell ? 0.008 : 0.025));
    if (!bell) g.gain.setValueAtTime(loud * share, at + len * 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(g).connect(out);
    osc.start(at);
    osc.stop(at + len + 0.05);
  }
}

/** The tournament has started ("start") or is over ("end"). */
export function playTournamentSound(which: "start" | "end") {
  if (!soundOn()) return;
  const ac = audio();
  if (!ac) return;
  if (ac.state === "running") return tournamentTune(ac, which);
  // The browser had put sound to sleep (a phone in the background, say): wake it, but don't play late.
  const asked = Date.now();
  void ac
    .resume()
    .then(() => {
      if (Date.now() - asked < 2000 && ac.state === "running") tournamentTune(ac, which);
    })
    .catch(() => undefined);
}

function tournamentTune(ac: AudioContext, which: "start" | "end") {
  // (Tests look at this; it carries nothing else.)
  window.dispatchEvent(new CustomEvent("smc-tournament-sound", { detail: which }));
  const out = ac.createBiquadFilter();
  out.type = "lowpass";
  out.frequency.value = 5200;
  out.connect(ac.destination);
  const t = ac.currentTime + 0.03;
  if (which === "start") {
    // G4 – C5 – E5, then a held G5 with a bell on top: "to your boards!"
    note(ac, out, 392, t, 0.17, 0.3);
    note(ac, out, 523.25, t + 0.16, 0.17, 0.3);
    note(ac, out, 659.25, t + 0.32, 0.17, 0.3);
    note(ac, out, 783.99, t + 0.48, 0.75, 0.36);
    note(ac, out, 1567.98, t + 0.48, 1.1, 0.12, true);
  } else {
    // Three calls, then a full C major chord that rings out.
    note(ac, out, 523.25, t, 0.14, 0.28);
    note(ac, out, 523.25, t + 0.15, 0.14, 0.28);
    note(ac, out, 659.25, t + 0.3, 0.28, 0.3);
    for (const f of [523.25, 659.25, 783.99, 1046.5]) note(ac, out, f, t + 0.6, 1.4, 0.2);
    note(ac, out, 2093, t + 0.62, 1.9, 0.1, true);
  }
}

/** Number of pieces in a FEN's board part (fewer than before = a capture). */
export const pieceCount = (fen: string) => (fen.split(" ")[0].match(/[a-zA-Z]/g) ?? []).length;
