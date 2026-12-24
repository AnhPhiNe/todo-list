/** Chuông báo khi xong phiên, tạo tại chỗ bằng Web Audio (không tải tệp). */

type Ctor = typeof AudioContext;
const ctor = (): Ctor | null => {
  if (typeof window === 'undefined') return null;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext ?? null;
};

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

/** Chuông cửa rất nhỏ, hai nốt thấp dần: có bạn vừa vào phòng học. */
export function doorbell(): void {
  playNotes([783.99, 587.33], 0.07, 0.2, 0.9, 1500);
}

/** Dọn mọi âm thanh khi rời trang. */
export function stopAllAudio(): void {
  closeChime();
}
