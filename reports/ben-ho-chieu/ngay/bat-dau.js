/* Nhịp · Hướng dẫn bắt đầu trên Hôm nay (mockup 14/12/2026)
 *   ?bd=0..4          dải hướng dẫn, n = số bước đã xong (4 = xong rồi)
 *   ?viec=<chữ>       việc đầu tiên vừa thả (chưa xếp giờ), hiện ở giữa Hôm nay
 *   ?trong=1          Hôm nay trang trắng (dùng lịch mẫu "empty" của mau.js, giữ cảnh Hoàng hôn)
 *   ?ten=<tên>        lời chào gọi tên
 *   ?nhap=1           hộp "Nhập dữ liệu trên máy vào tài khoản?" (không chặn màn; dải ẩn trong lúc hiện)
 * Chạy sau khung.js. mau.js xóa query khỏi địa chỉ nên đọc từ mobileParams. */
;(() => {
  const P = mobileParams
  const bdRaw = P.get('bd'), nhap = P.get('nhap') === '1', viec = (P.get('viec') || '').trim(), ten = (P.get('ten') || '').trim()
  const bd = bdRaw === null ? null : Math.max(0, Math.min(4, parseInt(bdRaw, 10) || 0))
  if (bd === null && !nhap && !viec && P.get('trong') !== '1' && !ten) return

  const mark = (n) => '<svg viewBox="0 0 24 24" aria-hidden="true" class="' + (n ? 'on' : '') + '">' + (n
    ? '<g fill="currentColor">' + [0, 72, 144, 216, 288].map((a) => '<ellipse cx="12" cy="6.4" rx="3.5" ry="5.2" transform="rotate(' + a + ' 12 12)"/>').join('') + '</g><circle cx="12" cy="12" r="2.4" fill="var(--bdInk)"/>'
    : '<g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4C16.5 9 16.5 14 12 18.5C7.5 14 7.5 9 12 4Z"/><path d="M12 18.5V22"/></g>') + '</svg>'
  const chev = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  const xIco = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'
  const spark = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8ZM19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7Z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'
  const tray = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11M7.5 10l4.5 4.5 4.5-4.5M3.5 14v5.5h17V14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>'

  // Hôm nay trang trắng: dữ liệu rỗng, giữ cảnh Hoàng hôn (hoặc cảnh đã chọn)
  if (P.get('trong') === '1' || viec) {
    loadDemo('empty')
    let sv = null
    try { sv = localStorage.getItem('nhip-mock-canh') } catch {}
    const cq = P.get('canh')
    scene = Object.hasOwn(scenes, cq) ? cq : Object.hasOwn(scenes, sv) ? sv : 'sunset'
    now = 1065
    if (viec) tasks.push({ name: viec, t: null, d: 30, done: false, id: nextID++ })
  }

  const prevDraw = draw
  draw = function () {
    prevDraw()
    const em = document.querySelector('h1 em')
    if (ten && em) em.textContent = ten + ' ơi.'
    const first = viec && !session && !scheduled().length ? tasks.find((x) => x.name === viec && !x.done) : null
    if (first) {
      $('work').innerHTML = '<div class=when>Việc đầu tiên · chưa xếp giờ</div><h3>' + esc(first.name) + '</h3><div class=actions><button class=cta onclick="location.href=\'lich-moi.html\'">' + icon('cal') + 'Xếp giờ</button><button class=glass onclick="focusTask()">Tập trung</button></div>'
      $('summary').hidden = true
      $('next').innerHTML = '<span class=words><small>Hộp việc</small><b>Xem việc chưa xếp giờ</b></span>' + (typeof go === 'string' ? go : '')
    }
  }
  refreshDay()

  // ---------- dải hướng dẫn ----------
  const STEPS = [
    ['Thêm việc', 'edit()'],
    ['Xếp giờ', "location.href='lich-moi.html'"],
    ['Làm xong', "($('work').querySelector('button')||document.body).focus()"],
    ['Tạo thói quen', "location.href='thoi-quen-moi.html'"],
  ]
  let strip = null
  if (bd !== null) {
    strip = document.createElement('section')
    strip.className = 'bdStrip' + (bd === 4 ? ' fin' : '')
    strip.setAttribute('aria-label', 'Hướng dẫn bắt đầu')
    const flowers = '<span class=bdFl role=img aria-label="' + bd + ' trên 4 bước đã xong">' + STEPS.map((_, i) => mark(i < bd)).join('') + '</span>'
    strip.innerHTML = bd === 4
      ? '<div class=bdHead>' + flowers + '<span class=bdDone>Xong rồi, giờ cứ ghi việc và làm thôi.</span></div><button class=bdX type=button aria-label="Ẩn hướng dẫn" title="Ẩn hướng dẫn">' + xIco + '</button>'
      : '<div class=bdHead><span class=bdT>Bắt đầu <em>·</em> ' + bd + '/4</span>' + flowers + '</div>' +
        '<button class=bdNext type=button onclick="' + STEPS[bd][1].replaceAll('"', '&quot;') + '" aria-label="Bước tiếp: ' + STEPS[bd][0] + '"><span class=bdPre>Bước tiếp: </span>' + STEPS[bd][0] + chev + '</button>' +
        '<a class=bdAsk href="#" onclick="event.preventDefault();assistant()">' + spark + 'Thử hỏi Trợ lý</a>' +
        '<button class=bdX type=button aria-label="Ẩn hướng dẫn" title="Ẩn hướng dẫn">' + xIco + '</button>'
    document.querySelector('main > header').insertAdjacentElement('afterend', strip)
    strip.querySelector('.bdX').onclick = () => {
      strip.hidden = true
      notify('Đã ẩn. Mở lại trong Cài đặt.', () => { strip.hidden = !!document.querySelector('.bdSheet:not([hidden])') })
    }
  }

  // ---------- hộp nhập dữ liệu trên máy ----------
  if (nhap) {
    if (strip) strip.hidden = true
    const sh = document.createElement('div')
    sh.className = 'bdSheet'; sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-labelledby', 'bdSheetT')
    sh.innerHTML = '<div class=bdSheetHead>' + tray + '<h2 id=bdSheetT>Nhập dữ liệu trên máy vào tài khoản?</h2></div><p>Máy này có 12 việc, 3 thói quen.</p><div class=bdSheetAct><button class=cta type=button id=bdIn>Nhập</button><button class=txt type=button id=bdLater>Để sau</button></div>'
    document.body.appendChild(sh)
    const close = (msg) => {
      sh.hidden = true
      if (strip) strip.hidden = false
      if (msg) { const t = $('toast'); clearTimeout(toast); t.hidden = false; t.textContent = msg; toast = setTimeout(() => { t.hidden = true }, 3500) }
    }
    $('bdIn').onclick = () => close('Đã nhập 12 việc, 3 thói quen.')
    $('bdLater').onclick = () => close()
    sh.addEventListener('keydown', (e) => { if (e.key === 'Escape') close() })
  }
})()
