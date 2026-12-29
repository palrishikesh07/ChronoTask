// Cross-platform Web Audio synthesizer (works alongside native Rust rodio alarm).
// Plays reliably inside the app even when OS notifications / DND are disabled.

let audioCtx: AudioContext | null = null;
let repeatTimer: number | null = null;

function getContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  volume: number,
  type: OscillatorType = "sine"
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(
    Math.max(0.01, volume * 0.25),
    ctx.currentTime + startOffset + 0.025
  );
  gain.gain.exponentialRampToValueAtTime(
    0.0001,
    ctx.currentTime + startOffset + duration
  );
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

function playPattern(tone: string, volume: number) {
  const ctx = getContext();
  if (!ctx) return;

  const v = Math.min(1, Math.max(0.05, volume));
  switch (tone) {
    case "warning":
      playTone(ctx, 587.33, 0, 0.22, v, "sine");
      playTone(ctx, 880, 0.24, 0.34, v, "triangle");
      break;
    case "bell":
      for (let i = 0; i < 2; i++) {
        playTone(ctx, 783.99, i * 0.45, 0.2, v, "triangle");
        playTone(ctx, 1046.5, i * 0.45 + 0.18, 0.28, v, "sine");
      }
      break;
    case "digital":
      for (let i = 0; i < 2; i++) {
        playTone(ctx, 1046.5, i * 0.42, 0.09, v, "square");
        playTone(ctx, 1046.5, i * 0.42 + 0.12, 0.09, v, "square");
        playTone(ctx, 1318.5, i * 0.42 + 0.24, 0.12, v, "square");
      }
      break;
    case "gong":
      playTone(ctx, 392, 0, 0.5, v, "sine");
      playTone(ctx, 493.88, 0.32, 0.5, v, "sine");
      playTone(ctx, 587.33, 0.64, 0.75, v, "triangle");
      break;
    case "urgent":
      for (let i = 0; i < 3; i++) {
        playTone(ctx, 987.77, i * 0.3, 0.11, v, "sawtooth");
        playTone(ctx, 1318.5, i * 0.3 + 0.13, 0.14, v, "triangle");
      }
      break;
    default:
      playTone(ctx, 523.25, 0, 0.2, v, "sine");
      playTone(ctx, 659.25, 0.18, 0.2, v, "sine");
      playTone(ctx, 783.99, 0.36, 0.28, v, "sine");
      playTone(ctx, 1046.5, 0.56, 0.45, v, "triangle");
      break;
  }
}

export function playWebAlarm(
  tone: string,
  volume: number,
  repeat = false
) {
  stopWebAlarm();
  playPattern(tone, volume);
  if (repeat) {
    repeatTimer = window.setInterval(() => {
      playPattern(tone, volume);
    }, 3200);
  }
}

export function stopWebAlarm() {
  if (repeatTimer !== null) {
    window.clearInterval(repeatTimer);
    repeatTimer = null;
  }
}
