/** Âm thanh nền và chuông, tạo tại chỗ bằng Web Audio (không tải tệp). */

export type Sound = '' | 'rain' | 'cafe' | 'forest' | 'white';

export const SOUNDS: Array<{ id: Sound; label: string; long: string }> = [
  { id: '', label: 'Tắt', long: 'Tắt' },
  { id: 'rain', label: 'Mưa nhẹ', long: 'Mưa nhẹ' },
  { id: 'cafe', label: 'Quán cà phê', long: 'Quán cà phê' },
  { id: 'forest', label: 'Rừng', long: 'Gió rừng' },
  { id: 'white', label: 'Ồn trắng', long: 'Tiếng ồn trắng' },
];

/** Sắc khí nền theo từng âm thanh. */
export const AURA: Record<Sound, [string, string]> = {
  '': ['rgba(255,204,112,.22)', 'rgba(255,178,92,.06)'],
  rain: ['rgba(130,186,255,.24)', 'rgba(108,158,235,.07)'],
  cafe: ['rgba(255,180,104,.24)', 'rgba(214,132,76,.08)'],
  forest: ['rgba(116,226,170,.23)', 'rgba(82,188,136,.07)'],
  white: ['rgba(208,224,255,.20)', 'rgba(170,196,240,.06)'],
};

type Ctor = typeof AudioContext;
const ctor = (): Ctor | null => {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext ?? null;
};

const level = (kind: Sound, vol: number) => (kind === 'white' ? 0.045 : 0.095) * vol;

let ctx: AudioContext | null = null;
let src: AudioBufferSourceNode | null = null;
let gain: GainNode | null = null;
let kindNow: Sound = '';

/** Dừng âm thanh nền và đóng bộ phát. Gọi bao nhiêu lần cũng được. */
export function stopSound(): void {
  if (src) {
    try {
      src.stop();
    } catch {
      /* đã dừng */
    }
    src = null;
  }
  gain = null;
  kindNow = '';
  if (ctx) {
    try {
      void ctx.close();
    } catch {
      /* đã đóng */
    }
    ctx = null;
  }
}

/** Phát một loại âm thanh nền, thay cho loại đang phát. `volume` từ 0 đến 1. */
export function startSound(kind: Sound, volume: number): void {
  stopSound();
  if (!kind) return;
  const AC = ctor();
  if (!AC) return;
  try {
    const c = new AC();
    ctx = c;
    kindNow = kind;
    const white = kind === 'white';
    const len = c.sampleRate * 3;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + (white ? 0.4 : 0.035) * w) / (white ? 1.4 : 1.035);
      data[i] = last * (white ? 0.22 : 2.4);
    }
    const s = c.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = kind === 'rain' ? 'bandpass' : kind === 'white' ? 'highpass' : 'lowpass';
    f.frequency.value = kind === 'rain' ? 950 : kind === 'cafe' ? 420 : kind === 'forest' ? 280 : 600;
    f.Q.value = kind === 'rain' ? 0.7 : 0.8;
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, c.currentTime);
    g.gain.linearRampToValueAtTime(level(kind, volume), c.currentTime + 0.7);
    s.connect(f);
    f.connect(g);
    g.connect(c.destination);
    s.start();
    if (c.state === 'suspended') void c.resume().catch(() => undefined);
    src = s;
    gain = g;
  } catch {
    stopSound();
  }
}

/** Đổi âm lượng (0 đến 1) khi đang phát. */
export function setVolume(volume: number): void {
  if (gain && ctx) gain.gain.setTargetAtTime(level(kindNow, volume), ctx.currentTime, 0.08);
}

let chimeCtx: AudioContext | null = null;
let chimeTimer: ReturnType<typeof setTimeout> | null = null;

function closeChime() {
  if (chimeTimer) clearTimeout(chimeTimer);
  chimeTimer = null;
  if (chimeCtx) {
    try {
      void chimeCtx.close();
    } catch {
      /* đã đóng */
    }
    chimeCtx = null;
  }
}

function playNotes(notes: number[], peak: number, gap: number, sustain: number, closeAfter: number): void {
  const AC = ctor();
  if (!AC) return;
  closeChime();
  try {
    const c = new AC();
    chimeCtx = c;
    notes.forEach((hz, i) => {
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = hz;
      const t0 = c.currentTime + i * gap;
      g.gain.setValueAtTime(0.001, t0);
      g.gain.exponentialRampToValueAtTime(peak, t0 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0008, t0 + sustain);
      o.connect(g);
      g.connect(c.destination);
      o.start(t0);
      o.stop(t0 + sustain + 0.05);
    });
    if (c.state === 'suspended') void c.resume().catch(() => undefined);
    chimeTimer = setTimeout(closeChime, closeAfter);
  } catch {
    closeChime();
  }
}

/** Ba nốt chuông ngắn khi hết giờ làm. */
export function chime(): void {
  playNotes([523.25, 659.25, 783.99], 0.12, 0.14, 0.9, 1600);
}

/** Hai nốt chuông dịu xuống cao độ nhẹ khi hết giờ nghỉ. */
export function breakChime(): void {
  playNotes([659.25, 523.25], 0.095, 0.18, 0.85, 1400);
}

/** Một nốt nhắc rất êm mỗi 15 phút đang flow dư giờ. */
export function flowPing(): void {
  playNotes([587.33], 0.06, 0, 0.75, 1000);
}

/** Dọn mọi âm thanh khi rời trang. */
export function stopAllAudio(): void {
  stopSound();
  closeChime();
}
