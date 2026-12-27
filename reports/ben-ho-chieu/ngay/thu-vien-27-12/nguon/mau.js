import { dungCanh, GIO } from './canh.js';
import { nhac } from './nhac.js';
import { docNV, ngauNhien, LOAI, LONG, MU, VAI, KINH, CO, AO } from './nguoi.js';
const $ = (q) => document.querySelector(q), hep = () => innerWidth < 900, q = new URLSearchParams(location.search);
const giam = matchMedia('(prefers-reduced-motion: reduce)').matches;
const N = (goc, ten, nv, dang, con, toi = 0) => ({ goc, ten, nv: docNV(nv), dang, con, toi });
// bộ đồ ghi đúng dạng app đang lưu: con vật, màu lông, đội đầu, màu mũ khăn, kính, cổ, áo, màu áo
const PH = [
  { ten: 'Nhóm mình', son: '#7fa394', o: '#c5dace', ban: [N(0, 'Vy', 'tho,trang,hoa,do,khong,khong,len,do', 'hoc', 33), N(1, 'Bạn', 'vit,vang,len,do,khong,khong,len,cham', 'cho', 0, 1), N(2, 'Khoa', 'gau,nau,khong,mo,tron,khong,yem,reu', 'hoc', 12), N(3, 'Trăng Nhỏ', 'meo,xam,tai,cham,khong,trang,len,mo', 'hoc', 18), N(4, 'Gió Sớm', 'cao,cam,khong,mo,khong,khan,len,reu', 'hoc', 41), N(5, 'Mây', 'raica,nau,noi,do,khong,khong,mua,mo', 'nghi', 0), N(6, 'Đèn Nhỏ', 'gau,trang,ngu,reu,khong,khong,len,tim', 'hoc', 7)] },
  { ten: 'Ôn thi', son: '#c98268', o: '#f3cfbd', ban: [N(0, 'Sao Khuya', 'cao,xam,khong,mo,vuong,khong,len,cham', 'hoc', 21), N(2, 'Nắng', 'vit,trang,no,do,khong,khong,yem,do', 'hoc', 9), N(3, 'Lá Xanh', 'tho,hong,noi,reu,khong,nocol,len,reu', 'hoc', 44), N(5, 'Mưa Nhỏ', 'meo,trang,khong,mo,khong,khong,mua,tim', 'hoc', 15), N(6, 'Cát', 'raica,xam,quyt,mo,khong,khong,len,mo', 'hoc', 30)] },
  { ten: 'Lập trình', son: '#7f93b8', o: '#c9d6ee', ban: [N(2, 'Đá Cuội', 'gau,nau,tai,do,ram,khong,len,cham', 'hoc', 38), N(3, 'Biển', 'cao,cam,tai,reu,khong,khong,yem,cham', 'hoc', 26), N(4, 'Sương', 'tho,xam,la,mo,khong,khong,len,kem', 'nghi', 0)] },
  { ten: 'Đọc sách', son: '#d3a55c', o: '#f5dba6', ban: [N(5, 'Hạ', 'meo,cam,la,kem,tron,khong,len,do', 'hoc', 17), N(2, 'Rêu', 'raica,nau,hoa,reu,khong,trang,khong,reu', 'hoc', 52), N(4, 'Mơ', 'vit,hong,ngu,tim,khong,khong,len,tim', 'hoc', 11)] },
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
  man = m; C.T.che = -1; for (const n of C.NHOM) if (n.el) n.el.w = undefined; if (m !== 'hoc') datToan(false); document.body.dataset.man = m; C.T.nhin = m === 'xa' ? 'xa' : m === 'ban' ? 'goc' : m === 'do' ? 'do' : m === 'hoc' ? 'cua' : 'thap'; if (m !== 'ban') C.T.goc = toi().goc;
  if (hetNghi && m !== 'hoc') { hetNghi = nghi = false; toi().dang = toi().o.dang = 'cho'; het = 0; } document.body.classList.toggle('dangNghi', nghi); nhac.nghi(nghi || m === 'ket'); $('#dung').textContent = nghi ? 'Học tiếp' : 'Dừng'; $('#dung').className = nghi ? 'nut chinh' : 'nut phu'; $('#thuKet').textContent = nghi ? 'Xem hết giờ nghỉ' : 'Xem lúc xong';
  document.body.classList.toggle('dangHoc', !!het); if (m === 'thap') $('#batDau').textContent = het ? 'Về bàn mình' : `Bắt đầu ${phut} phút`;
  document.querySelectorAll('[data-o]').forEach((e) => { const h = e.dataset.o.split(' ').includes(m); e.inert = !h; e.classList.toggle('an', !h); });
  canCho();
  const vao = m === 'hoc' || m === 'do'; if (vao !== dangVao) { dangVao = vao; const e = $('#man'); e.classList.add('mo'); setTimeout(() => { C.vaoGoc(toi(), vao); e.classList.remove('mo'); }, giam ? 0 : 260); }
}
let dangVao = false;
const cap = () => { const n = C.NHOM.filter((x) => x.dang === 'hoc').length; $('#soHoc').textContent = `${n} trong ${trong().length} người đang học`; };
function batDau() { const t = toi(); nghi = hetNghi = false; tua = 0; $('#hoc h2').textContent = 'Ôn từ vựng chương 4'; t.dang = 'hoc'; t.o.dang = 'hoc'; C.lam(t, 'bat', .45); t.o.con = undefined; dai = phut * 60000; het = Date.now() + dai; cap(); doi('hoc'); $('#cungHoc').textContent = `${C.NHOM.filter((x) => x.dang === 'hoc' && !x.o.toi).length} bạn khác cũng đang học`; }
// nghỉ ngay ở bàn mình: đèn và nhạc dịu xuống, sách gấp lại, dây đèn quanh cửa sổ sáng lên
function vaoNghi() { const t = toi(); t.dang = t.o.dang = 'nghi'; nghi = true; hetNghi = false; tua = 0; dai = 5 * 60000; het = Date.now() + dai; cap(); $('#hoc h2').textContent = 'Nghỉ 5 phút'; $('#cungHoc').textContent = 'Nhìn ra hồ cho đỡ mỏi mắt'; doi('hoc'); }
function xongNghi() { hetNghi = true; tua = 0; het = 0; nhac.chuong(false); $('#hoc h2').textContent = 'Hết giờ nghỉ'; $('#cungHoc').textContent = 'Học tiếp khi bạn sẵn sàng'; if (man === 'hoc') hienNut(); else doi(man); }
function ngung() { tua = 0; const t = toi(); t.dang = 'cho'; t.o.dang = 'cho'; het = 0; cap(); doi('thap'); }
function ket() { const t = toi(); t.dang = t.o.dang = 'nghi'; C.lam(t, 'vuon', .9); het = 0; tua = 0; nhac.chuong(true); doi('ket'); C.ketPhien(); setTimeout(() => { if (man === 'ket') trong().filter((n) => n.dang === 'hoc').forEach((n, i) => C.lam(n, i === 0 ? 'chao' : 'gat', i * .35)); }, 3000); }
function xemBan(n) { if (n.o.toi) return moDo(); C.T.goc = n.goc; doi('ban'); C.T.che = n.goc - 2; $('#tenBan').textContent = n.o.ten; $('#ttBan').textContent = n.dang === 'hoc' ? `Đang học, còn ${chuTT(n.o)}` : 'Đang nghỉ giải lao'; $('#loi').textContent = n.dang === 'hoc' ? 'Bạn ấy chỉ thấy đèn sáng lên, hết phiên mới đọc lời.' : ''; $('#ban').onclick = (e) => { const b = e.target.closest('[data-loi]'); if (!b) return; C.lam(n, 'gat', .25); $('#loi').textContent = `Đã gửi “${b.textContent}” cho ${n.o.ten}.`; }; }

// tủ đồ: bốn thẻ như app, chạm món nào mặc ngay món đó
const THE = [['Nhân vật', [['Bạn là ai', 'loai', LOAI, 3], ['Màu lông', 'long', LONG, 6]]], ['Mũ, kính', [['Đội đầu', 'doi', MU, 5], ['Kính', 'kinh', KINH, 4]]], ['Cổ, áo', [['Trên cổ', 'co', CO, 4], ['Áo', 'ao', AO, 4]]], ['Màu', [['Màu mũ, nơ và khăn', 'vai', VAI, 6], ['Màu áo', 'mau', VAI, 6]]]];
let the = 0, truocDo = 'thap';
function moDo() { if (man !== 'do') truocDo = man === 'ket' ? 'thap' : man; $('#tenDo').scrollIntoView?.({ block: 'nearest' }); veDo(); doi('do'); }
function macDo(nv) { const t = toi(); if (nv.loai === 'cao' && t.o.nv.loai !== 'cao') nv.long = 'cam'; t.o.nv = nv; t.nguoi.mac(nv); C.lam(t, 'gat'); veDo(); }
function veDo() {
  const nv = toi().o.nv, tab = $('#theDo'); if (!tab.children.length) THE.forEach(([t], i) => { const b = document.createElement('button'); b.role = 'tab'; b.textContent = t; b.onclick = () => { the = i; veDo(); }; tab.append(b); });
  [...tab.children].forEach((b, i) => { b.ariaSelected = i === the; b.tabIndex = i === the ? 0 : -1; }); const h = $('#monDo'), giu = document.activeElement?.dataset?.mon; h.replaceChildren(); const ve = [];
  for (const [ten, k, o, cot] of THE[the][1]) {
    const g = document.createElement('div'); g.role = 'group'; g.ariaLabel = ten; g.className = 'nhomDo'; g.innerHTML = '<b></b><div></div>'; g.firstChild.textContent = ten; g.lastChild.style.setProperty('--c', cot);
    for (const [v, x] of Object.entries(o)) { const b = document.createElement('button'); b.dataset.mon = k + v; b.ariaPressed = nv[k] === v; b.onclick = () => macDo({ ...toi().o.nv, [k]: v }); if (Array.isArray(x)) { b.className = 'mau'; b.innerHTML = '<i></i>'; b.firstChild.style.background = x[1]; b.append(x[0]); } else { const n = { ...nv, [k]: v }; if (k === 'loai') n.long = v === 'cao' && nv.loai !== 'cao' ? 'cam' : nv.long; ve.push([b, { nv: n, ca: k === 'co' || k === 'ao' }]); b.append(x); } g.lastChild.append(b); }
    h.append(g);
  }
  $('#ghiDo').textContent = the !== 3 ? '' : nv.ao === 'mua' ? 'Áo mưa luôn màu vàng.' : nv.ao === 'khong' ? 'Bạn chưa mặc áo, chọn ở thẻ Cổ, áo.' : '';
  if (ve.length) C.chanDung(ve.map((x) => x[1]), '#e9d2aa', 128).forEach((c, i) => ve[i][0].prepend(c)); if (giu) h.querySelector(`[data-mon=${giu}]`)?.focus({ preventScroll: true });
}

(async () => {
  try { C = await dungCanh($('#cv'), { nhe: hep() }); } catch (e) { console.error(e); $('#tai').textContent = 'Máy này chưa vẽ được cảnh 3D. Trong app sẽ dùng căn phòng hiện nay.'; return; }
  PH.forEach((p, i) => p.ban.forEach((b) => { C.thu(b.goc, b).ph = i; })); C.T.giam = giam; C.T.gio = GIO[q.get('gio')] ? q.get('gio') : 'chieu';
  const nhan = $('#nhan'); for (const n of C.NHOM) { const b = document.createElement('button'); b.className = 'ng' + (n.o.toi ? ' toi' : ''); b.innerHTML = '<b></b> <span></span>'; b.firstChild.textContent = n.o.ten; b.onclick = () => xemBan(n); nhan.append(b); n.el = b; }
  PH.forEach((p, i) => { const b = document.createElement('button'), n = p.ban.filter((x) => x.dang === 'hoc').length; b.style.setProperty('--son', p.o); b.innerHTML = '<b></b><span></span><i aria-hidden="true"></i>'; b.children[0].textContent = p.ten; b.children[1].textContent = `${n} người đang học`; for (const x of C.NHOM.filter((x) => x.ph === i && x.o.dang === 'hoc').slice(0, 5)) b.children[2].append(C.chanDung([{ nv: x.o.nv }], '#fff3dc')[0]); b.onclick = () => chonPhong(i); $('#dsPhong').append(b); });
  $('#moVao').onclick = () => { if (chon) { const t = toi(), g = 1; if (!C.NHOM.some((n) => n.ph === chon && n.goc === g)) { t.ph = chon; } else chonPhong(0); chonPhong(chon); } doi('thap'); C.lam(toi(), 'chao', 1.1); }; $('#moi').onclick = () => { $('#ma').hidden = !$('#ma').hidden; canCho(); }; $('#veBen').onclick = () => { toi().ph = 0; chonPhong(chon); doi('xa'); }; $('#batDau').onclick = () => (het ? doi('hoc') : batDau()); $('#dung').onclick = () => (nghi ? batDau() : ngung()); $('#thuNhac').onclick = () => { nhac.doi(); $('#thuNhac').setAttribute('aria-pressed', nhac.bat); }; $('#toan').onclick = () => datToan(!toan); $('#caThap').onclick = () => { doi('thap');  };  $('#doiDo').onclick = moDo; $('#xongDo').onclick = () => doi(truocDo); $('#ngauDo').onclick = () => macDo(ngauNhien(toi().o.nv)); $('#dongBan').onclick = () => doi(het ? 'hoc' : 'thap'); $('#hocTiep').onclick = batDau; $('#nghi').onclick = vaoNghi;
  document.querySelectorAll('[data-phut]').forEach((b) => (b.onclick = () => { phut = +b.dataset.phut; document.querySelectorAll('[data-phut]').forEach((x) => x.setAttribute('aria-pressed', x === b)); $('#batDau').textContent = `Bắt đầu ${phut} phút`; }));
  document.querySelectorAll('[data-gio]').forEach((b) => (b.onclick = () => { C.T.gio = b.dataset.gio; document.querySelectorAll('[data-gio]').forEach((x) => x.setAttribute('aria-pressed', x === b)); })); document.querySelector(`[data-gio=${C.T.gio}]`).setAttribute('aria-pressed', true);
  $('#thuKet').onclick = () => { if (hetNghi) return batDau(); if (!het) batDau(); else if (man !== 'hoc') doi('hoc'); tua = (het - Date.now()) / 4.2; };
  $('#cv').addEventListener('click', (e) => { if (man !== 'thap') return; let g = null, d = 46; for (const n of trong()) { const [x, y] = C.chieu(C.nguoi(n.goc)), k = Math.hypot(x - e.clientX, y - e.clientY); if (k < d) { d = k; g = n; } } if (g) xemBan(g); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (man === 'ban') $('#dongBan').click(); if (man === 'do') $('#xongDo').click(); } }); addEventListener('resize', () => doi(man));
  chonPhong(+q.get('phong') || 0); doi(q.get('man') === 'thap' ? 'thap' : 'xa'); if (q.get('man') === 'hoc') batDau(); if (q.get('man') === 'do') moDo(); if (q.get('man') === 'nghi') { vaoNghi(); } if (q.get('man') === 'ket') { batDau(); ket(); }
  window.C = C; window.macDo = macDo; window.docNV = docNV; window.the = (i) => { the = i; veDo(); }; window.nhac = nhac; window.ket = ket; window.doiMan = doi;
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
