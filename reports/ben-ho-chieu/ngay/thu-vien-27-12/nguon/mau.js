import { dungCanh, GIO } from './canh.js';
import { nhac } from './nhac.js';
const $ = (q) => document.querySelector(q), hep = () => innerWidth < 900, q = new URLSearchParams(location.search);
const giam = matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = (goc, ten, loai, ao, dang, con, them = {}) => ({ goc, ten, loai, ao, dang, con, do: [], ...them });
const PH = [
  { ten: 'Nhóm mình', son: '#7fa394', o: '#c5dace', ban: [N(0, 'Vy', 'tho', '#d9775f', 'hoc', 33), N(1, 'Bạn', 'vit', '#4f74ad', 'cho', 0, { toi: 1, do: ['len'], mau: '#c9543f' }), N(2, 'Khoa', 'gau', '#4c8a86', 'hoc', 12, { do: ['kinh'] }), N(3, 'Trăng Nhỏ', 'meo', '#e0ad45', 'hoc', 18, { do: ['tainghe'], mau: '#3b4a6b' }), N(4, 'Gió Sớm', 'cao', '#3f7571', 'hoc', 41, { do: ['khan'], mau: '#e8c06a' }), N(5, 'Mây', 'raica', '#84527a', 'nghi', 0, { do: ['noi'], mau: '#a85a70' }), N(6, 'Đèn Nhỏ', 'gau', '#d08a45', 'hoc', 7, { do: ['len'], mau: '#5d8a6a' })] },
  { ten: 'Ôn thi', son: '#c98268', o: '#f3cfbd', ban: [N(0, 'Sao Khuya', 'cao', '#4c6095', 'hoc', 21, { do: ['kinh'] }), N(2, 'Nắng', 'vit', '#d9775f', 'hoc', 9), N(3, 'Lá Xanh', 'tho', '#5f9150', 'hoc', 44, { do: ['noi'], mau: '#3f7571' }), N(5, 'Mưa Nhỏ', 'meo', '#84527a', 'hoc', 15), N(6, 'Cát', 'raica', '#dfa94e', 'hoc', 30)] },
  { ten: 'Lập trình', son: '#7f93b8', o: '#c9d6ee', ban: [N(2, 'Đá Cuội', 'gau', '#4c6095', 'hoc', 38, { do: ['tainghe'], mau: '#d9775f' }), N(3, 'Biển', 'cao', '#eee0c2', 'hoc', 26, { do: ['tainghe'], mau: '#3f7571' }), N(4, 'Sương', 'tho', '#6f9a92', 'nghi')] },
  { ten: 'Đọc sách', son: '#d3a55c', o: '#f5dba6', ban: [N(5, 'Hạ', 'meo', '#b9563f', 'hoc', 17, { do: ['khan'], mau: '#eee0c2' }), N(2, 'Rêu', 'raica', '#7a9c62', 'hoc', 52), N(4, 'Mơ', 'vit', '#84527a', 'hoc', 11)] },
];
let chon = 0;
let phut = 25, het = 0, dai = 1, man = 'xa', C;
const toi = () => C.NHOM.find((n) => n.o.toi);
const trong = () => C.NHOM.filter((n) => n.ph === chon && n.o.ten);
function chonPhong(i) { chon = i; C.son(PH[i].son); for (const n of C.NHOM) n.dang = n.ph === i ? n.o.dang : 'vang'; document.querySelectorAll('#dsPhong button').forEach((b, j) => b.setAttribute('aria-pressed', j === i)); $('#tenPhong').textContent = PH[i].ten; $('#moVao').textContent = 'Vào phòng'; cap(); }

const chuTT = (o) => (o.dang === 'hoc' ? `${o.con ?? Math.ceil((het - Date.now()) / 60000)} phút` : o.dang === 'nghi' ? 'đang nghỉ' : o.toi ? 'chưa học' : '');
// toàn màn hình như app hiện nay: để yên thì chỉ còn đồng hồ và cảnh, chạm hoặc rê chuột là nút hiện lại
let toan = false, hen = 0, nghi = false, hetNghi = false, tua = 0; // tua: chỉ để xem nhanh trong mẫu
function datToan(b) { if (toan === b) return; toan = b; document.body.classList.toggle('toan', b); $('#toan').textContent = b ? 'Thu nhỏ' : 'Toàn màn hình'; if (b) document.documentElement.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); hienNut(); }
function hienNut() { document.body.classList.remove('lang'); clearTimeout(hen); if (toan) hen = setTimeout(() => document.body.classList.add('lang'), 3000); }
for (const e of ['pointermove', 'pointerdown', 'keydown', 'focusin']) addEventListener(e, hienNut); addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) datToan(false); });
// chừa đúng chỗ tấm giấy đang chiếm để camera đặt cảnh vào phần còn trống
function canCho() { const e = document.querySelector(`.giay[data-o="${man}"]`), k = e.getBoundingClientRect(), duoi = hep() || man === 'hoc'; C.T.o = { tren: hep() ? 60 : 24, duoi: duoi ? e.offsetHeight + (hep() ? 6 : 30) : 24, trai: duoi ? 0 : man === 'xa' ? Math.min(e.offsetWidth + 40, innerWidth * .2) : e.offsetWidth + 40, phai: 0 }; }
function doi(m) {
  man = m; C.T.che = -1; for (const n of C.NHOM) if (n.el) n.el.w = undefined; if (m !== 'hoc') datToan(false); document.body.dataset.man = m; C.T.nhin = m === 'xa' ? 'xa' : m === 'ban' ? 'goc' : m === 'hoc' ? 'cua' : 'thap'; if (m !== 'ban') C.T.goc = toi().goc;
  if (hetNghi && m !== 'hoc') { hetNghi = nghi = false; toi().dang = toi().o.dang = 'cho'; het = 0; } document.body.classList.toggle('dangNghi', nghi); nhac.nghi(nghi || m === 'ket'); $('#dung').textContent = nghi ? 'Học tiếp' : 'Dừng'; $('#dung').className = nghi ? 'nut chinh' : 'nut phu'; $('#thuKet').textContent = nghi ? 'Xem hết giờ nghỉ' : 'Xem lúc xong';
  document.body.classList.toggle('dangHoc', !!het); if (m === 'thap') $('#batDau').textContent = het ? 'Về bàn mình' : `Bắt đầu ${phut} phút`;
  document.querySelectorAll('[data-o]').forEach((e) => { const h = e.dataset.o.split(' ').includes(m); e.inert = !h; e.classList.toggle('an', !h); });
  canCho();
  const vao = m === 'hoc'; if (vao !== dangVao) { dangVao = vao; const e = $('#man'); e.classList.add('mo'); setTimeout(() => { C.vaoGoc(toi(), vao); e.classList.remove('mo'); }, giam ? 0 : 260); }
}
let dangVao = false;
const cap = () => { const n = C.NHOM.filter((x) => x.dang === 'hoc').length; $('#soHoc').textContent = `${n} trong ${trong().length} người đang học`; };
function batDau() { const t = toi(); nghi = hetNghi = false; tua = 0; $('#hoc h2').textContent = 'Ôn từ vựng chương 4'; t.dang = 'hoc'; t.o.dang = 'hoc'; t.o.con = undefined; dai = phut * 60000; het = Date.now() + dai; cap(); doi('hoc'); $('#cungHoc').textContent = `${C.NHOM.filter((x) => x.dang === 'hoc' && !x.o.toi).length} bạn khác cũng đang học`; }
// nghỉ ngay ở bàn mình: đèn và nhạc dịu xuống, sách gấp lại, dây đèn quanh cửa sổ sáng lên
function vaoNghi() { const t = toi(); t.dang = t.o.dang = 'nghi'; nghi = true; hetNghi = false; tua = 0; dai = 5 * 60000; het = Date.now() + dai; cap(); $('#hoc h2').textContent = 'Nghỉ 5 phút'; $('#cungHoc').textContent = 'Nhìn ra hồ cho đỡ mỏi mắt'; doi('hoc'); }
function xongNghi() { hetNghi = true; tua = 0; het = 0; nhac.chuong(false); $('#hoc h2').textContent = 'Hết giờ nghỉ'; $('#cungHoc').textContent = 'Học tiếp khi bạn sẵn sàng'; if (man === 'hoc') hienNut(); else doi(man); }
function ngung() { tua = 0; const t = toi(); t.dang = 'cho'; t.o.dang = 'cho'; het = 0; cap(); doi('thap'); }
function ket() { const t = toi(); t.dang = 'vay'; t.o.dang = 'nghi'; het = 0; tua = 0; nhac.chuong(true); doi('ket'); C.ketPhien(); setTimeout(() => { if (man === 'ket') { t.dang = 'nghi'; for (const n of trong()) if (n.dang === 'hoc') n.nay = .9; } }, 3000); }
function xemBan(n) { if (n.o.toi) return; C.T.goc = n.goc; doi('ban'); C.T.che = n.goc - 2; $('#tenBan').textContent = n.o.ten; $('#ttBan').textContent = n.dang === 'hoc' ? `Đang học, còn ${chuTT(n.o)}` : 'Đang nghỉ giải lao'; $('#loi').textContent = n.dang === 'hoc' ? 'Bạn ấy chỉ thấy đèn sáng lên, hết phiên mới đọc lời.' : ''; $('#ban').onclick = (e) => { const b = e.target.closest('[data-loi]'); if (!b) return; n.nay = 1.6; $('#loi').textContent = `Đã gửi “${b.textContent}” cho ${n.o.ten}.`; }; }

(async () => {
  try { C = await dungCanh($('#cv'), { nhe: hep() }); } catch (e) { console.error(e); $('#tai').textContent = 'Máy này chưa vẽ được cảnh 3D. Trong app sẽ dùng căn phòng hiện nay.'; return; }
  PH.forEach((p, i) => p.ban.forEach((b) => { C.thu(b.goc, b).ph = i; })); C.T.gio = GIO[q.get('gio')] ? q.get('gio') : 'chieu';
  const nhan = $('#nhan'); for (const n of C.NHOM) { const b = document.createElement('button'); b.className = 'ng' + (n.o.toi ? ' toi' : ''); b.innerHTML = '<b></b> <span></span>'; b.firstChild.textContent = n.o.ten; b.onclick = () => xemBan(n); nhan.append(b); n.el = b; }
  PH.forEach((p, i) => { const b = document.createElement('button'), n = p.ban.filter((x) => x.dang === 'hoc').length; b.style.setProperty('--son', p.o); b.innerHTML = '<b></b><span></span><i aria-hidden="true"></i>'; b.children[0].textContent = p.ten; b.children[1].textContent = `${n} người đang học`; for (const x of C.NHOM.filter((x) => x.ph === i && x.o.dang === 'hoc').slice(0, 5)) b.children[2].append(C.chanDung(x, '#fff3dc')); b.onclick = () => chonPhong(i); $('#dsPhong').append(b); });
  $('#moVao').onclick = () => { if (chon) { const t = toi(), g = 1; if (!C.NHOM.some((n) => n.ph === chon && n.goc === g)) { t.ph = chon; } else chonPhong(0); chonPhong(chon); } doi('thap'); }; $('#moi').onclick = () => { $('#ma').hidden = !$('#ma').hidden; canCho(); }; $('#veBen').onclick = () => { toi().ph = 0; chonPhong(chon); doi('xa'); }; $('#batDau').onclick = () => (het ? doi('hoc') : batDau()); $('#dung').onclick = () => (nghi ? batDau() : ngung()); $('#thuNhac').onclick = () => { nhac.doi(); $('#thuNhac').setAttribute('aria-pressed', nhac.bat); }; $('#toan').onclick = () => datToan(!toan); $('#caThap').onclick = () => { doi('thap');  };  $('#dongBan').onclick = () => doi(het ? 'hoc' : 'thap'); $('#hocTiep').onclick = batDau; $('#nghi').onclick = vaoNghi;
  document.querySelectorAll('[data-phut]').forEach((b) => (b.onclick = () => { phut = +b.dataset.phut; document.querySelectorAll('[data-phut]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#batDau').textContent = `Bắt đầu ${phut} phút`; }));
  document.querySelectorAll('[data-gio]').forEach((b) => (b.onclick = () => { C.T.gio = b.dataset.gio; document.querySelectorAll('[data-gio]').forEach((x) => x.setAttribute('aria-pressed', x === b)); })); document.querySelector(`[data-gio=${C.T.gio}]`).setAttribute('aria-pressed', true);
  $('#thuKet').onclick = () => { if (hetNghi) return batDau(); if (!het) batDau(); else if (man !== 'hoc') doi('hoc'); tua = (het - Date.now()) / 4.2; };
  $('#cv').addEventListener('click', (e) => { if (man !== 'thap') return; let g = null, d = 46; for (const n of trong()) { const [x, y] = C.chieu(C.nguoi(n.goc)), k = Math.hypot(x - e.clientX, y - e.clientY); if (k < d) { d = k; g = n; } } if (g) xemBan(g); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && man === 'ban') $('#dongBan').click(); }); addEventListener('resize', () => doi(man));
  chonPhong(+q.get('phong') || 0); doi(q.get('man') === 'thap' ? 'thap' : 'xa'); if (q.get('man') === 'hoc') batDau(); if (q.get('man') === 'nghi') { vaoNghi(); } if (q.get('man') === 'ket') { batDau(); ket(); }
  window.C = C; window.nhac = nhac; window.ket = ket; window.doiMan = doi;
  let cu = performance.now(), t = 0, gia = 0; let tb = 10, cham = false; const NHIP = () => (cham || (man === 'hoc' && performance.now() - doiLuc > 6000) ? 1000 / 30 : 0); let doiLuc = cu, manCu = man, veCu = 0;
  const datNhan = (el, p, hien, gan = 1) => { if (!hien) { if (el.hien !== false) { el.hien = false; el.style.opacity = 0; el.style.pointerEvents = 'none'; el.tabIndex = -1; } return; } if (!el.hien) { el.hien = true; el.tabIndex = 0; } let [x, y, z] = C.chieu(p); if (hien) { const w = (el.w ??= el.offsetWidth); x = gan > 1 ? Math.min(x, innerWidth - w - 8) : Math.max(x, w + 8); } el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(${gan > 1 ? 0 : '-100%'},-50%)`; if (el.style.opacity !== '1') { el.style.opacity = 1; el.style.pointerEvents = ''; } };
  const vong = (now) => {
    requestAnimationFrame(vong); if (document.hidden) return (cu = now); if (man !== manCu) { manCu = man; doiLuc = now; }
    if (now - veCu < NHIP() - 2) return; veCu = now; if (!NHIP() && now - doiLuc > 300) tb += (Math.min(100, now - cu) - tb) * .03; /* lúc tự giữ 30 khung thì không tính là máy chậm */ if (!cham && t > 1.5 && tb > 21 && man !== 'hoc') cham = true; const dt = Math.min(.05, (now - cu) / 1000); cu = now; t += giam ? 0 : dt; C.buoc(giam ? 1 : dt, t + 20); C.ve();
    const hT = man === 'thap' || man === 'ket'; for (const n of C.NHOM) { datNhan(n.el, C.choTen(n.goc), hT && n.ph === chon, n.goc % 2 ? 2 : 1); const s = chuTT(n.o); if (n.s !== s) { n.el.lastChild.textContent = n.s = s; n.el.w = undefined; } }
    if (tua) het -= tua * dt; if (het) { const c = Math.max(0, het - Date.now()), g = Math.ceil(c / 1000); if (g !== gia) { gia = g; $('#gio').textContent = `${String(Math.floor(g / 60)).padStart(2, '0')}:${String(g % 60).padStart(2, '0')}`; } $('#thanh').style.transform = `scaleX(${1 - c / dai})`; if (!c) (nghi ? xongNghi : ket)(); }
  };
  $('#tai').remove(); requestAnimationFrame((n) => { cu = n; vong(n); }); document.body.classList.add('san');
})();
