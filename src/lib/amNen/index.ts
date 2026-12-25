import { useSyncExternalStore } from 'react';
import { AM_EVENT, NHAC_EVENT } from '../nhac/suKien';
import { stopSong } from '../tiengSong';
import { renderAm, type AmKey } from './gen';
import { AM_KEY } from './khoa';

export type { AmKey } from './gen';

/** Danh sách âm thanh nền (mockup Tập trung v3, duyệt 20/12). */
export const AM_LIST: ReadonlyArray<{ key: AmKey; ten: string; mo: string }> = [
  { key: 'song', ten: 'Sóng hồ', mo: 'Nước vỗ chậm, đều' },
  { key: 'mua', ten: 'Mưa nhẹ', mo: 'Mưa lâm râm, giọt nhỏ' },
  { key: 'nau', ten: 'Ồn nâu', mo: 'Trầm, che tiếng ồn xung quanh' },
  { key: 'lua', ten: 'Lửa trại', mo: 'Lửa ấm, lách tách thưa' },
  { key: 'gio', ten: 'Gió nhẹ', mo: 'Gió qua rặng thông' },
];
export const isAmKey = (v: unknown): v is AmKey => AM_LIST.some((a) => a.key === v);

/** Lựa chọn lưu ở localStorage (không thuộc dữ liệu đồng bộ): âm đang chọn, âm lượng 0–100, nhỏ dần khi hết phiên. */
export { AM_KEY };
export interface AmPrefs { key: AmKey | null; vol: number; fade: boolean }
const DEFAULT: AmPrefs = { key: null, vol: 40, fade: true };

function load(): AmPrefs {
  try {
    const o = JSON.parse(localStorage.getItem(AM_KEY) ?? 'null') as Partial<AmPrefs> | null;
    if (!o) return { ...DEFAULT };
    const vol = typeof o.vol === 'number' && o.vol >= 0 && o.vol <= 100 ? Math.round(o.vol) : DEFAULT.vol;
    return { key: isAmKey(o.key) ? o.key : null, vol, fade: typeof o.fade === 'boolean' ? o.fade : true };
  } catch {
    return { ...DEFAULT };
  }
}
function save(p: AmPrefs) {
  try {
    localStorage.setItem(AM_KEY, JSON.stringify(p));
  } catch {
    /* bị chặn: bỏ qua */
  }
}

interface State { prefs: AmPrefs; playing: boolean; loading: boolean }
let state: State = { prefs: load(), playing: false, loading: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let ctx: AudioContext | null = null;
let gain: GainNode | null = null;
let src: AudioBufferSourceNode | null = null;
let srcKey: AmKey | null = null;
const cache = new Map<string, AudioBuffer>();
let worker: Worker | null | undefined;
let reqId = 0;
/** người dùng muốn nghe (chưa tính trang tạm tắt) */
let wanted = false;
/** trang Tập trung cho phát hay không (giờ nghỉ, tạm dừng thì tắt nhỏ) */
let audible = true;

/** âm lượng thanh trượt → hệ số (cong, để nửa dưới thanh trượt vẫn nhỏ) */
const level = (vol: number) => Math.pow(vol / 100, 1.6) * 0.9;

function ensureCtx(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window === 'undefined' ? undefined : (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  ctx = new Ctor();
  gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(ctx.destination);
  return ctx;
}

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = typeof Worker === 'undefined' ? null : new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  return worker;
}

function bufferFor(c: AudioContext, key: AmKey): Promise<AudioBuffer> {
  const ck = `${key}@${c.sampleRate}`;
  const hit = cache.get(ck);
  if (hit) return Promise.resolve(hit);
  const make = (l: Float32Array, r: Float32Array) => {
    const b = c.createBuffer(2, l.length, c.sampleRate);
    b.copyToChannel(l as Float32Array<ArrayBuffer>, 0);
    b.copyToChannel(r as Float32Array<ArrayBuffer>, 1);
    cache.set(ck, b);
    return b;
  };
  const w = getWorker();
  if (!w) {
    const [l, r] = renderAm(key, c.sampleRate);
    return Promise.resolve(make(l, r));
  }
  const id = ++reqId;
  return new Promise((resolve) => {
    const onMsg = (e: MessageEvent<{ id: number; l: Float32Array; r: Float32Array }>) => {
      if (e.data.id !== id) return;
      w.removeEventListener('message', onMsg);
      resolve(make(e.data.l, e.data.r));
    };
    w.addEventListener('message', onMsg);
    w.postMessage({ key, sr: c.sampleRate, id });
  });
}

function applyGain(fast = false) {
  if (!ctx || !gain) return;
  const target = wanted && audible && state.prefs.key ? level(state.prefs.vol) : 0;
  gain.gain.setTargetAtTime(target, ctx.currentTime, fast ? 0.05 : target > 0 ? 0.6 : 0.5);
  const on = target > 0;
  if (on !== state.playing) set({ playing: on });
}

async function startSource(key: AmKey) {
  const c = ensureCtx();
  if (!c || !gain) throw new Error('no-audio');
  await c.resume();
  if (src && srcKey === key) return;
  set({ loading: true });
  const buf = await bufferFor(c, key);
  set({ loading: false });
  if (state.prefs.key !== key || !wanted) return; // đã đổi ý trong lúc tạo
  const old = src;
  const next = c.createBufferSource();
  next.buffer = buf;
  next.loop = true;
  next.connect(gain);
  // đổi âm: tắt nhỏ âm cũ rồi mới phát âm mới
  if (old) {
    gain.gain.setTargetAtTime(0, c.currentTime, 0.15);
    await new Promise((r) => setTimeout(r, 400));
    try {
      old.stop();
    } catch {
      /* đã dừng */
    }
  }
  next.start();
  src = next;
  srcKey = key;
}

/** Chọn và phát một âm (bấm lần nữa vào âm đang phát thì tắt). Trả 'error' khi máy không phát được âm. */
export async function playAm(key: AmKey): Promise<'on' | 'off' | 'error'> {
  if (state.prefs.key === key && wanted) {
    stopAm();
    return 'off';
  }
  const prefs = { ...state.prefs, key };
  save(prefs);
  set({ prefs });
  wanted = true;
  stopSong(); // không chồng với tiếng sóng của Hôm nay
  window.dispatchEvent(new Event(AM_EVENT)); // và không chồng với nhạc
  try {
    await startSource(key);
    applyGain();
    return 'on';
  } catch {
    wanted = false;
    set({ loading: false, playing: false });
    return 'error';
  }
}

/** Tắt hẳn (giữ âm đã chọn để lần sau gợi ý lại). */
export function stopAm(): void {
  wanted = false;
  const prefs = { ...state.prefs, key: null };
  save(prefs);
  set({ prefs });
  applyGain();
}

export function setAmVolume(vol: number): void {
  const prefs = { ...state.prefs, vol: Math.max(0, Math.min(100, Math.round(vol))) };
  save(prefs);
  set({ prefs });
  applyGain(true);
}

export function setAmFade(fade: boolean): void {
  const prefs = { ...state.prefs, fade };
  save(prefs);
  set({ prefs });
}

/** Trang Tập trung báo lúc nào được phát (đang làm) và lúc nào tắt nhỏ (nghỉ, tạm dừng). */
export function setAmAudible(on: boolean): void {
  if (audible === on) return;
  audible = on;
  applyGain();
}

/** Rời trang Tập trung: tắt nhỏ rồi nhả bộ nhớ âm thanh. Giữ lựa chọn đã lưu. */
export function releaseAm(): void {
  wanted = false;
  audible = true;
  if (!ctx) return;
  const c = ctx;
  gain?.gain.setTargetAtTime(0, c.currentTime, 0.2);
  ctx = null;
  gain = null;
  src = null;
  srcKey = null;
  cache.clear();
  setTimeout(() => void c.close().catch(() => {}), 700);
  set({ playing: false, loading: false });
}

/** Âm đang chọn nhưng chưa phát (mở lại trang): người dùng bấm thì phát lại, trình duyệt không cho tự phát. */
export function resumeAm(): Promise<'on' | 'off' | 'error'> {
  const k = state.prefs.key;
  if (!k) return Promise.resolve('off');
  wanted = false;
  return playAm(k);
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
export const useAmNen = (): State => useSyncExternalStore(subscribe, () => state, () => state);

// bật nhạc thì âm nền tự tắt
if (typeof window !== 'undefined') window.addEventListener(NHAC_EVENT, () => wanted && stopAm());

/** chỉ cho test */
export function __resetAmForTest(): void {
  ctx = null;
  gain = null;
  src = null;
  srcKey = null;
  wanted = false;
  audible = true;
  cache.clear();
  state = { prefs: load(), playing: false, loading: false };
}
