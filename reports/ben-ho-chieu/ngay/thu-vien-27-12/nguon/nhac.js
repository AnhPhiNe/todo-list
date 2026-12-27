// Nhạc tạm để nghe thử lúc học và lúc nghỉ. Trong app là hộp Âm thanh có sẵn, không dùng tệp này.
let c = null, tong = null, hen = 0, sau = 0, i = 0, bat = false, nghi = false;
const HOP = [[196, 246.94, 293.66, 369.99], [164.81, 246.94, 293.66, 392], [130.81, 196, 246.94, 329.63], [146.83, 220, 261.63, 329.63]];
const DAI = 7;
const not = (hz, luc, dai, to, kieu, vao, dich = tong) => { const o = c.createOscillator(), g = c.createGain(); o.type = kieu; o.frequency.value = hz; g.gain.setValueAtTime(.0001, luc); g.gain.linearRampToValueAtTime(to, luc + vao); g.gain.setTargetAtTime(0, luc + dai * .7, dai * .16); o.connect(g).connect(dich); o.start(luc); o.stop(luc + dai * 1.5); };
const mo = () => { if (!c) { c = new AudioContext(); const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = 1500; tong = c.createGain(); tong.gain.value = 0; tong.connect(l).connect(c.destination); } c.resume(); };
const xep = () => { while (sau < c.currentTime + 1.5) { const h = HOP[i++ % 4]; h.forEach((f) => not(f, sau, DAI, .075, 'triangle', 1.6)); for (let k = 0; k < 4; k++) not(h[(k * 3 + i) % 4] * 2, sau + 1 + k * 1.5 + (k % 2) * .25, 2.4, .05, 'sine', .02); sau += DAI; } };
const muc = () => tong?.gain.setTargetAtTime(bat ? (nghi ? .28 : .8) : 0, c.currentTime, .9);
export const nhac = { get bat() { return bat; }, doi() { bat = !bat; mo(); clearInterval(hen); if (bat) { sau = Math.max(sau, c.currentTime + .05); xep(); hen = setInterval(xep, 500); } muc(); }, nghi(b) { nghi = b; if (c) muc(); }, muc: () => (tong ? +tong.gain.value.toFixed(2) : 0),
  // chuông như app: ba nốt lên khi xong phiên, hai nốt xuống khi hết giờ nghỉ
  chuong(xong) { mo(); (xong ? [523.25, 659.25, 783.99] : [659.25, 523.25]).forEach((f, k) => not(f, c.currentTime + .02 + k * .16, .9, .10, 'sine', .03, c.destination)); } };
