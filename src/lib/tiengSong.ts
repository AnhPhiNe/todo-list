import { useSyncExternalStore } from 'react';

/**
 * Tiếng sóng nền, sinh bằng WebAudio (không có file âm thanh): nhiễu lọc thấp, nhịp sóng lên xuống, vòng lặp 12 giây, âm lượng nhỏ.
 * Chỉ bật khi người dùng bấm; đổi trang vẫn chạy (nút loa còn hiện để tắt), `stopSong()` khi âm nền của Tập trung bắt đầu. Lựa chọn lưu ở localStorage `nhip-song` ('1' bật, '0' tắt),
 * không nằm trong schema dữ liệu; trình duyệt chặn phát tiếng khi chưa có thao tác nên lần mở sau vẫn đợi người dùng bấm.
 */
export const SONG_KEY = 'nhip-song';
const LOOP_SEC = 12;
/** âm lượng cuối: 25% của thang 0–100 nhân 0.005 như mockup */
const GAIN = 25 * 0.005;

let audio: AudioContext | null = null;
let volume: GainNode | null = null;
let on = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function save(v: boolean) {
  try {
    localStorage.setItem(SONG_KEY, v ? '1' : '0');
  } catch {
    /* bộ nhớ bị chặn: bỏ qua */
  }
}
/** Lần trước người dùng để bật hay tắt (chỉ để các màn khác đọc; không tự phát). */
export function savedSongPref(): boolean {
  try {
    return localStorage.getItem(SONG_KEY) === '1';
  } catch {
    return false;
  }
}

function buildBuffer(ctx: AudioContext): AudioBuffer {
  const len = ctx.sampleRate * LOOP_SEC;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let j = 0; j < 2; j++) {
    const x = buf.getChannelData(j);
    let lo = 0;
    let mid = 0;
    for (let i = 0; i < len; i++) {
      const n = Math.random() * 2 - 1;
      const t = i / len;
      const sw = 0.58 + 0.23 * Math.sin(6 * Math.PI * t + j * 0.5) + 0.15 * Math.sin(10 * Math.PI * t);
      lo += 0.018 * (n - lo);
      mid += 0.25 * (n - mid);
      x[i] = (lo * 2.7 + mid * 0.28 + n * 0.022) * sw * Math.min(1, i / 1500, (len - i) / 1500);
    }
  }
  return buf;
}

/** Bật hoặc tắt. Trả về 'on' | 'off', hoặc 'error' khi trình duyệt không mở được âm thanh. */
export async function toggleSong(): Promise<'on' | 'off' | 'error'> {
  try {
    if (!audio) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return 'error';
      audio = new Ctor();
      volume = audio.createGain();
      volume.gain.value = 0;
      volume.connect(audio.destination);
      const src = audio.createBufferSource();
      src.buffer = buildBuffer(audio);
      src.loop = true;
      src.connect(volume);
      src.start();
    }
    await audio.resume();
    on = !on;
    volume!.gain.setTargetAtTime(on ? GAIN : 0, audio.currentTime, 0.18);
    save(on);
    emit();
    return on ? 'on' : 'off';
  } catch {
    on = false;
    emit();
    return 'error';
  }
}

/** Tắt hẳn và nhả bộ nhớ âm thanh. Không đổi lựa chọn đã lưu. */
export function stopSong(): void {
  if (!audio) return;
  const a = audio;
  audio = null;
  volume = null;
  on = false;
  void a.close().catch(() => {});
  emit();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useSongOn = (): boolean => useSyncExternalStore(subscribe, () => on, () => false);
