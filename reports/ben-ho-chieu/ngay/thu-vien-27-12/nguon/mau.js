import { dungCanh, GIO } from './canh.js';
const $ = (q) => document.querySelector(q), hep = () => innerWidth < 900, q = new URLSearchParams(location.search);
const giam = matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = (goc, ten, loai, ao, dang, con, them = {}) => ({ goc, ten, loai, ao, dang, con, do: [], ...them });
const PH = [
  { ten: 'Nhóm mình', son: '#7fa394', ban: [N(0, 'Vy', 'tho', '#d9775f', 'hoc', 33), N(1, 'Bạn', 'vit', '#4f74ad', 'cho', 0, { toi: 1, do: ['len'], mau: '#c9543f' }), N(2, 'Khoa', 'gau', '#4c8a86', 'hoc', 12, { do: ['kinh'] }), N(3, 'Trăng Nhỏ', 'meo', '#e0ad45', 'hoc', 18, { do: ['tainghe'], mau: '#3b4a6b' }), N(4, 'Gió Sớm', 'cao', '#3f7571', 'hoc', 41, { do: ['khan'], mau: '#e8c06a' }), N(5, 'Mây', 'raica', '#84527a', 'nghi', 0, { do: ['noi'], mau: '#a85a70' }), N(6, 'Đèn Nhỏ', 'gau', '#d08a45', 'hoc', 7, { do: ['len'], mau: '#5d8a6a' })] },
  { ten: 'Ôn thi', son: '#c98268', ban: [N(0, 'Sao Khuya', 'cao', '#4c6095', 'hoc', 21, { do: ['kinh'] }), N(2, 'Nắng', 'vit', '#d9775f', 'hoc', 9), N(3, 'Lá Xanh', 'tho', '#5f9150', 'hoc', 44, { do: ['noi'], mau: '#3f7571' }), N(5, 'Mưa Nhỏ', 'meo', '#84527a', 'hoc', 15), N(6, 'Cát', 'raica', '#dfa94e', 'hoc', 30)] },
  { ten: 'Lập trình', son: '#7f93b8', ban: [N(2, 'Đá Cuội', 'gau', '#4c6095', 'hoc', 38, { do: ['tainghe'], mau: '#d9775f' }), N(3, 'Biển', 'cao', '#eee0c2', 'hoc', 26, { do: ['tainghe'], mau: '#3f7571' }), N(4, 'Sương', 'tho', '#6f9a92', 'nghi')] },
  { ten: 'Đọc sách', son: '#d3a55c', ban: [N(1, 'Hạ', 'meo', '#b9563f', 'hoc', 17, { do: ['khan'], mau: '#eee0c2' }), N(2, 'Rêu', 'raica', '#7a9c62', 'hoc', 52), N(4, 'Mơ', 'vit', '#84527a', 'hoc', 11)] },
];
let chon = 0;
let phut = 25, het = 0, dai = 1, man = 'xa', C;
const toi = () => C.NHOM.find((n) => n.o.toi);
const trong = () => C.NHOM.filter((n) => n.ph === chon && n.o.ten);
function chonPhong(i) { chon = i; C.son(PH[i].son); for (const n of C.NHOM) n.dang = n.ph === i ? n.o.dang : 'vang'; document.querySelectorAll('#dsPhong button').forEach((b, j) => b.setAttribute('aria-pressed', j === i)); $('#tenPhong').textContent = PH[i].ten; $('#moVao').textContent = `Vào ${PH[i].ten === 'Nhóm mình' ? 'nhóm mình' : 'phòng ' + PH[i].ten}`; cap(); }

const chuTT = (o) => (o.dang === 'hoc' ? `${o.con ?? Math.ceil((het - Date.now()) / 60000)} phút` : o.dang === 'nghi' ? 'đang nghỉ' : o.toi ? 'chưa học' : '');
function doi(m, them) {
  man = m; C.T.che = -1; document.body.dataset.man = m; C.T.nhin = m === 'xa' ? 'xa' : m === 'hoc' || m === 'ban' ? 'goc' : 'thap'; if (m === 'hoc') C.T.goc = 1;
  const o = hep() ? { xa: [62, 330], thap: [62, 226], hoc: [66, 262], ban: [66, 260], ket: [62, 240] }[m] : { xa: [110, 60], thap: [22, 20], hoc: [96, 60], ban: [80, 60], ket: [22, 20] }[m];
  C.T.o = { tren: o[0], duoi: o[1], trai: hep() ? 0 : { xa: Math.min(360, innerWidth * .25), thap: 380, hoc: 460, ban: 440, ket: 380 }[m], phai: 0 };
  document.querySelectorAll('[data-o]').forEach((e) => { const h = e.dataset.o.split(' ').includes(m); e.inert = !h; e.classList.toggle('an', !h); });
  if (them) them();
}
const cap = () => { const n = C.NHOM.filter((x) => x.dang === 'hoc').length; $('#soHoc').textContent = `${n} trong ${trong().length} người đang học`; };
function batDau() { const t = toi(); t.dang = 'hoc'; t.o.dang = 'hoc'; t.o.con = undefined; dai = phut * 60000; het = Date.now() + dai; C.T.qua = 0; cap(); doi('hoc'); $('#cungHoc').textContent = `Cùng học với ${C.NHOM.filter((x) => x.dang === 'hoc' && !x.o.toi).length} người`; }
function ngung() { const t = toi(); t.dang = 'cho'; t.o.dang = 'cho'; het = 0; C.T.qua = 0; cap(); doi('thap'); }
function ket() { const t = toi(); t.dang = 'vay'; t.o.dang = 'nghi'; het = 0; C.T.qua = 1; doi('ket'); C.ketPhien(); setTimeout(() => { if (man === 'ket') { t.dang = 'nghi'; for (const n of trong()) if (n.dang === 'hoc') n.nay = .9; } }, 3000); }
function xemBan(n) { if (n.o.toi) return; C.T.goc = n.goc; doi('ban'); C.T.che = n.goc - 2; $('#tenBan').textContent = n.o.ten; $('#ttBan').textContent = n.dang === 'hoc' ? `Đang học, còn ${chuTT(n.o)}` : 'Đang nghỉ giải lao'; $('#loi').textContent = n.dang === 'hoc' ? 'Bạn ấy chỉ thấy đèn sáng lên, hết phiên mới đọc lời.' : ''; $('#ban').onclick = (e) => { const b = e.target.closest('[data-loi]'); if (!b) return; n.nay = 1.6; $('#loi').textContent = `Đã gửi “${b.textContent}” cho ${n.o.ten}.`; }; }

(async () => {
  try { C = await dungCanh($('#cv'), { nhe: hep() }); } catch (e) { console.error(e); $('#tai').textContent = 'Máy này chưa vẽ được cảnh 3D. Trong app sẽ dùng căn phòng hiện nay.'; return; }
  PH.forEach((p, i) => p.ban.forEach((b) => { C.thu(b.goc, b).ph = i; })); C.T.gio = GIO[q.get('gio')] ? q.get('gio') : 'chieu';
  const nhan = $('#nhan'); for (const n of C.NHOM) { const b = document.createElement('button'); b.className = 'ng' + (n.o.toi ? ' toi' : ''); b.innerHTML = '<b></b> <span></span>'; b.firstChild.textContent = n.o.ten; b.onclick = () => xemBan(n); nhan.append(b); n.el = b; }
  PH.forEach((p, i) => { const b = document.createElement('button'), n = p.ban.filter((x) => x.dang === 'hoc').length; b.innerHTML = '<b></b><span></span>'; b.firstChild.textContent = p.ten; b.lastChild.textContent = `${n} người đang học`; b.onclick = () => chonPhong(i); $('#dsPhong').append(b); });
  $('#moVao').onclick = () => { if (chon) { const t = toi(), g = 1; if (!C.NHOM.some((n) => n.ph === chon && n.goc === g)) { t.ph = chon; } else chonPhong(0); chonPhong(chon); } doi('thap'); }; $('#moi').onclick = () => { $('#ma').hidden = !$('#ma').hidden; }; $('#veBen').onclick = () => { toi().ph = 0; chonPhong(chon); doi('xa'); }; $('#batDau').onclick = batDau; $('#dung').onclick = ngung; $('#caThap').onclick = () => { doi('thap'); $('#veGoc').hidden = false; }; $('#veGoc').onclick = () => doi('hoc'); $('#dongBan').onclick = () => doi(het ? 'hoc' : 'thap'); $('#hocTiep').onclick = batDau; $('#nghi').onclick = () => { toi().dang = 'nghi'; doi('thap'); };
  document.querySelectorAll('[data-phut]').forEach((b) => (b.onclick = () => { phut = +b.dataset.phut; document.querySelectorAll('[data-phut]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#batDau').textContent = `Bắt đầu ${phut} phút`; }));
  document.querySelectorAll('[data-gio]').forEach((b) => (b.onclick = () => { C.T.gio = b.dataset.gio; document.querySelectorAll('[data-gio]').forEach((x) => x.setAttribute('aria-pressed', x === b)); })); document.querySelector(`[data-gio=${C.T.gio}]`).setAttribute('aria-pressed', true);
  $('#thuKet').onclick = () => { if (!het) batDau(); setTimeout(ket, 600); };
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && !giam) { C.re.x = e.clientX / innerWidth * 2 - 1; C.re.y = e.clientY / innerHeight * 2 - 1; } });
  $('#cv').addEventListener('click', (e) => { if (man !== 'thap') return; let g = null, d = 46; for (const n of trong()) { const [x, y] = C.chieu(C.nguoi(n.goc)), k = Math.hypot(x - e.clientX, y - e.clientY); if (k < d) { d = k; g = n; } } if (g) xemBan(g); });
  let kx = null; $('#cv').addEventListener('pointerdown', (e) => (kx = [e.clientX, C.re.x])); addEventListener('pointerup', () => { kx = null; if (hep()) C.re.x = 0; }); addEventListener('pointermove', (e) => { if (kx && e.pointerType !== 'mouse') C.re.x = Math.max(-2, Math.min(2, kx[1] - (e.clientX - kx[0]) / innerWidth * 3)); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && man === 'ban') $('#dongBan').click(); }); addEventListener('resize', () => doi(man));
  chonPhong(+q.get('phong') || 0); doi(q.get('man') === 'thap' ? 'thap' : 'xa'); if (q.get('man') === 'hoc') batDau(); if (q.get('man') === 'ket') { batDau(); ket(); }
  window.C = C; window.ket = ket; window.doiMan = doi;
  let cu = performance.now(), t = 0, gia = 0; let tb = 10, cham = false; const NHIP = () => (cham || (man === 'hoc' && performance.now() - doiLuc > 6000) ? 1000 / 30 : 0); let doiLuc = cu, manCu = man, veCu = 0;
  const datNhan = (el, p, hien, gan = 1) => { if (!hien) { if (el.hien !== false) { el.hien = false; el.style.opacity = 0; el.style.pointerEvents = 'none'; el.tabIndex = -1; } return; } if (!el.hien) { el.hien = true; el.tabIndex = 0; } let [x, y, z] = C.chieu(p); if (hien) { const w = (el.w ??= el.offsetWidth); x = gan > 1 ? Math.min(x, innerWidth - w - 8) : Math.max(x, w + 8); } el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(${gan > 1 ? 0 : '-100%'},-50%)`; if (el.style.opacity !== '1') { el.style.opacity = 1; el.style.pointerEvents = ''; } };
  const vong = (now) => {
    requestAnimationFrame(vong); if (document.hidden) return (cu = now); if (man !== manCu) { manCu = man; doiLuc = now; }
    if (now - veCu < NHIP() - 2) return; veCu = now; tb += (Math.min(100, now - cu) - tb) * .03; if (!cham && t > 1.5 && tb > 21 && man !== 'hoc') cham = true; const dt = Math.min(.05, (now - cu) / 1000); cu = now; t += giam ? 0 : dt; C.buoc(giam ? 1 : dt, t + 20); C.ve();
    const hT = man === 'thap' || man === 'ket'; for (const n of C.NHOM) { datNhan(n.el, C.choTen(n.goc), hT && n.ph === chon, n.goc % 2 ? 2 : 1); const s = chuTT(n.o); if (n.s !== s) { n.el.lastChild.textContent = n.s = s; n.el.w = undefined; } }
    if (het) { const c = Math.max(0, het - Date.now()), g = Math.ceil(c / 1000); if (g !== gia) { gia = g; $('#gio').textContent = `${String(Math.floor(g / 60)).padStart(2, '0')}:${String(g % 60).padStart(2, '0')}`; } C.T.qua = 1 - c / dai; if (!c) ket(); }
  };
  $('#tai').remove(); requestAnimationFrame((n) => { cu = n; vong(n); }); document.body.classList.add('san');
})();
