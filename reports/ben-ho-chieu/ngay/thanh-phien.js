/* Nhịp · Thanh phiên ở mọi trang (mockup 14/12/2026, đề xuất 7)
 * Hiện "● 18:24 · Tên việc" khi có phiên Tập trung đang chạy: ?phien=1 (xem thử) hoặc localStorage 'nhipPhien' do trang Tập trung ghi.
 * Desktop: nằm trong thanh bên, ngay trên khu tài khoản. Mobile: dải mỏng ngay trên thanh dưới. Chạm để về Tập trung.
 * Không hiện ở chính trang Tập trung. ?dong=1 giữ đứng yên cho ảnh chụp. */
;(() => {
  if (document.body.dataset.page === 'tap-trung') return
  const P = typeof mobileParams !== 'undefined' ? mobileParams : new URLSearchParams(location.search)
  const KEY = 'nhipPhien'
  let data = null
  if (P.get('phien') === '1') data = { title: 'Gửi email cho thầy hướng dẫn về đề cương', mode: 'work', base: 1104, ts: Date.now(), paused: false }
  else { try { data = JSON.parse(localStorage.getItem(KEY) || 'null') } catch { data = null } }
  if (!data) return
  const mm = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0')
  const read = () => {
    const dt = data.paused || P.get('dong') === '1' ? 0 : Math.floor((Date.now() - data.ts) / 1000)
    if (data.mode === 'over') return '+' + mm(data.base + dt)
    return mm(Math.max(0, data.base - dt))
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const html = '<span class=dot aria-hidden=true></span><b class=t>' + read() + '</b><span class=n>' + esc(data.title || 'Tập trung tự do') + '</span><span class=go aria-hidden=true>Về phiên</span>'
  const bar = document.createElement('a')
  bar.className = 'sessionBar'; bar.href = 'tap-trung-moi.html?th=dang-chay'
  bar.setAttribute('aria-label', 'Đang tập trung, quay lại phiên')
  bar.innerHTML = html
  const shelf = document.getElementById('shelf')
  const wide = matchMedia('(min-width:841px)')
  const place = () => {
    if (wide.matches && shelf) shelf.parentNode.insertBefore(bar, shelf)
    else document.body.appendChild(bar)
  }
  place(); wide.addEventListener('change', place)
  const t = bar.querySelector('.t')
  if (P.get('dong') !== '1') setInterval(() => { t.textContent = read() }, 1000)
})()
