/* Nhịp · Chào lần đầu (mockup 14/12/2026)
 * ?buoc=1|2|3 chọn bước, ?buoc=tha (hoặc gieo) xem khung đèn đã thả trên mặt hồ, ?canh= đổi cảnh (như các trang khác).
 * Dùng vỏ mau.js / ngay.js để vẽ cảnh, không gọi khung.js. */
;(() => {
  const P = mobileParams
  const $c = (id) => document.getElementById(id)
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches

  // phím tắt của vỏ (n = thêm việc, v = đổi kiểu, Ctrl K = tìm) không được chen vào lúc gõ tên
  for (const fn of ['edit', 'find', 'selectStyle', 'useMode']) { try { globalThis[fn] = () => {} } catch {} }

  // cảnh: ?canh= trước, rồi cảnh đã chọn ở Cài đặt, mặc định Hoàng hôn (Bên hồ chiều)
  let sv = null
  try { sv = localStorage.getItem('nhip-mock-canh') } catch {}
  const q = P.get('canh')
  scene = Object.hasOwn(scenes, q) ? q : Object.hasOwn(scenes, sv) ? sv : 'sunset'
  refreshDay()
  document.body.dataset.canh = scene

  let name = (P.get('ten') || '').trim(), step = 1, picked = null
  const body = $c('chaoBody'), card = $c('chaoCard')

  const flag = (extra) => { const u = new URLSearchParams(); if (name) u.set('ten', name); Object.entries(extra || {}).forEach(([k, v]) => u.set(k, v)); const s = u.toString(); return s ? '?' + s : '' }
  const toDay = (extra, hash) => { location.href = 'khung.html' + flag(extra) + (hash || '') }
  const blank = (extra) => toDay({ th: 'trong', ...extra }, '#empty')
  const sample = () => toDay({ th: 'binh-thuong' }, '#usual')

  function toast(msg) {
    const t = $c('toast'); clearTimeout(toast.t)
    t.hidden = false; t.textContent = msg
    toast.t = setTimeout(() => { t.hidden = true }, 3200)
  }

  // đèn hoa đăng: giấy gấp hình hoa sen, ruột sáng ấm, thả xuống mặt hồ trước ngôi nhà rồi trôi về phía nhà
  const lantern = '<svg viewBox="0 0 64 46" aria-hidden="true"><defs>' +
    '<radialGradient id=lanG cx=50% cy=58% r=60%><stop offset=0 stop-color="#fffbe9"/><stop offset=.45 stop-color="#ffe7b8"/><stop offset=1 stop-color="#f1c986"/></radialGradient>' +
    '<radialGradient id=lanC cx=50% cy=50% r=50%><stop offset=0 stop-color="#fff9dd" stop-opacity=".95"/><stop offset=1 stop-color="#ffd58a" stop-opacity="0"/></radialGradient></defs>' +
    '<g stroke="#b98443" stroke-width=".9" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M32 3C39 9 41.5 15 40 24H24C22.5 15 25 9 32 3Z" fill="url(#lanG)"/>' +
    '<path d="M16 11C24 12 29.5 18 29 26L11 25C9.5 19 11.5 14 16 11Z" fill="url(#lanG)"/>' +
    '<path d="M48 11C40 12 34.5 18 35 26L53 25C54.5 19 52.5 14 48 11Z" fill="url(#lanG)"/>' +
    '<path d="M5 24H59L51 40Q32 44 13 40Z" fill="url(#lanG)"/></g>' +
    '<ellipse cx=32 cy=29 rx=17 ry=7 fill="url(#lanC)"/>' +
    '<g fill=none stroke="#b98443" stroke-width=".6" opacity=".55" stroke-linecap="round"><path d="M32 4V23"/><path d="M13 14L27 24"/><path d="M51 14L37 24"/><path d="M14 31H50"/><path d="M20 24L24 40M44 24L40 40"/></g></svg>'
  // thuyền giấy cho cảnh sáng (bình minh, ban ngày, mưa): đèn hoa đăng chỉ thả khi trời tối
  const boat = '<svg viewBox="0 0 64 46" aria-hidden="true"><g stroke="#7d8596" stroke-width=".9" stroke-linejoin="round">' +
    '<path d="M4 27H60L50 40H14Z" fill="#efeae1"/>' +
    '<path d="M4 27L14 40H24L18 27Z" fill="#dcd5c9"/><path d="M60 27L50 40H40L46 27Z" fill="#dcd5c9"/>' +
    '<path d="M32 3L18 27H46Z" fill="#fbf8f2"/><path d="M32 3L32 27H46Z" fill="#e6e0d5"/></g>' +
    '<path d="M14 40H50" stroke="#5b6272" stroke-width=".8" opacity=".5"/></svg>'
  const vat = ['dawn', 'day', 'rain'].includes(scene) ? 'thuyen' : 'den'
  document.body.dataset.vat = vat
  $c('gieoStage').innerHTML =
    '<div class=lanSpot><div class=lanTxt id=lanTxt></div><div class=lanRef aria-hidden=true><i class=rg></i><i class=rp></i><i class=rl></i><i class=rl></i><i class=rl></i></div><div class=lanDrift><div class=lan>' + (vat === 'thuyen' ? boat : lantern) + '</div></div></div>'

  // đặt đèn đúng chỗ mặt nước trước nhà, tính theo tranh phủ kín màn (background-size:cover)
  const anchor = { x: 0.845, y: 0.745 }
  const artImg = new Image()
  function place() {
    const st = $c('gieoStage'), W = innerWidth, H = innerHeight
    const iw = artImg.naturalWidth || 1586, ih = artImg.naturalHeight || 992
    const sc = Math.max(W / iw, H / ih), dw = iw * sc, dh = ih * sc
    const ox = (W - dw) * (W <= 840 ? 0.86 : 0.5), oy = H - dh
    st.style.setProperty('--x', (ox + dw * anchor.x).toFixed(1) + 'px')
    st.style.setProperty('--y', (oy + dh * anchor.y).toFixed(1) + 'px')
    st.style.setProperty('--u', Math.max(0.85, dw / 1440).toFixed(3))
  }
  artImg.onload = place
  try { artImg.src = art[scene] } catch {}
  addEventListener('resize', place)
  place()

  function dots() {
    $c('chaoDots').setAttribute('aria-label', 'Bước ' + step + ' trên 3')
    $c('chaoDots').querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < step))
  }

  const steps = {
    1() {
      body.innerHTML = '<h1 id=chaoTi>Chào bạn</h1><p class=lead>Mình là Nhịp.</p>' +
        '<form id=f1 autocomplete=off><label class=fld><span>Mình gọi bạn là gì?</span><input id=ten maxlength=24 placeholder="Để trống cũng được" value="' + esc(name) + '" enterkeyhint=next></label>' +
        '<div class=chaoAct><button class=cta type=submit>Tiếp</button></div></form>'
      $c('f1').onsubmit = (e) => { e.preventDefault(); name = $c('ten').value.trim(); go(2) }
    },
    2() {
      body.innerHTML = '<h1 id=chaoTi>Bắt đầu thế nào?</h1><div class=tiles>' +
        '<button type=button class=tile data-k=trang aria-pressed="' + (picked === 'trang') + '"><span class="pv blank" aria-hidden=true><i></i><i></i><i></i><i></i></span><span><b>Trang trắng</b><small>Tự thêm việc của bạn</small></span></button>' +
        '<button type=button class=tile data-k=mau aria-pressed="' + (picked === 'mau') + '"><span class="pv rows" aria-hidden=true><div><b></b><i style="width:68%"></i></div><div><b></b><i style="width:52%"></i></div><div class=fin><b></b><i style="width:60%"></i></div></span><span><b>Xem thử dữ liệu mẫu</b><small>Có sẵn việc và nhật ký mẫu</small></span></button></div>'
      body.querySelectorAll('.tile').forEach((t) => (t.onclick = () => {
        picked = t.dataset.k
        body.querySelectorAll('.tile').forEach((x) => x.setAttribute('aria-pressed', x === t))
        setTimeout(() => (picked === 'mau' ? sample() : go(3)), 160)
      }))
    },
    3() {
      body.innerHTML = '<h1 id=chaoTi>Thả việc đầu tiên</h1>' +
        '<form id=f3 autocomplete=off><label class=fld><span>Hôm nay bạn muốn làm gì?</span><input id=viec maxlength=120 placeholder="Ví dụ: Viết email cho cô" enterkeyhint=done></label>' +
        '<div class=chaoAct><button class=cta id=tha type=submit aria-disabled=true>Thả</button><button class=txt id=sau type=button>Để sau</button></div></form>'
      const v = $c('viec'), b = $c('tha')
      v.oninput = () => b.setAttribute('aria-disabled', !v.value.trim())
      $c('f3').onsubmit = (e) => { e.preventDefault(); const t = v.value.trim(); if (t) tha(t) }
      $c('sau').onclick = () => blank({ bd: 0, trong: 1 })
    },
  }

  function go(n, silent) {
    step = n
    card.hidden = false
    $c('chaoBack').hidden = n < 2
    $c('chaoLogin').style.display = n === 1 ? '' : 'none'
    dots()
    steps[n]()
    if (!silent) { const u = new URL(location.href); u.searchParams.set('buoc', n); history.replaceState(null, '', u) }
    if (!silent && !('ontouchstart' in window)) $c(n === 3 ? 'viec' : 'ten')?.focus({ preventScroll: true })
  }

  function tha(text) {
    $c('lanTxt').textContent = text
    document.body.classList.add('tha')
    setTimeout(() => blank({ bd: 1, viec: text }), reduce ? 1300 : 2900)
  }

  $c('chaoBack').onclick = () => go(step - 1)
  $c('chaoSkip').onclick = () => blank({ bd: 0, trong: 1 })
  $c('chaoIn').onclick = () => toast('Đăng nhập sẽ nối tài khoản ở bản chạy thật')

  const b = P.get('buoc')
  if (b === 'tha' || b === 'gieo') { $c('lanTxt').textContent = 'Viết email cho cô'; document.body.classList.add('tha', 'fin'); go(3, true) }
  else go([1, 2, 3].includes(+b) ? +b : 1, true)
  if (b !== 'tha' && b !== 'gieo' && !('ontouchstart' in window) && step !== 2) $c(step === 3 ? 'viec' : 'ten')?.focus({ preventScroll: true })
})()
