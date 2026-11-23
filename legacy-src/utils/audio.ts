import type { AmbientSound } from '../types';

let ambientCtx: AudioContext | null = null;
let ambientNodes: { stop: () => void } | null = null;

export function playBellChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const t0 = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.exponentialRampToValueAtTime(0.14, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.9);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.92);
    });
  } catch {
    // Ignore autoplay restrictions cleanly
  }
}

export function stopAmbientSound(): void {
  if (ambientNodes) {
    try { ambientNodes.stop(); } catch { /* noop */ }
    ambientNodes = null;
  }
  if (ambientCtx) {
    try { void ambientCtx.close(); } catch { /* noop */ }
    ambientCtx = null;
  }
}

export function startAmbientSound(kind: AmbientSound): void {
  stopAmbientSound();
  if (kind === 'off') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    ambientCtx = ctx;

    // Synthesize gentle organic brown/pink-filtered soundscape (rain or soft meadow breeze)
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.8;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = kind === 'rain' ? 'bandpass' : 'lowpass';
    filter.frequency.value = kind === 'rain' ? 920 : 340;
    filter.Q.value = kind === 'rain' ? 0.65 : 0.9;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(kind === 'rain' ? 0.08 : 0.11, ctx.currentTime + 1.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();

    ambientNodes = {
      stop: () => {
        try { src.stop(); } catch { /* noop */ }
      },
    };
  } catch {
    // Ignore browser audio errors cleanly
  }
}
