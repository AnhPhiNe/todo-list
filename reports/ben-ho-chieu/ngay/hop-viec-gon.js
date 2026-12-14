/* Hộp việc, bản gọn: rút chữ ở dòng tóm tắt và lời dẫn của mặt số. Chạy sau khi trang vẽ xong. */
(() => {
  const Q = 'Mình đang rảnh bao lâu?'
  const short = (t) => {
    const g = /(\d+) giờ(?: (\d+) phút)?/.exec(t), p = /(\d+) phút/.exec(t)
    return g ? g[1] + 'g' + (g[2] ? String(g[2]).padStart(2, '0') : '') : p ? p[1] + 'p' : ''
  }
  const fixSum = (el) => {
    const t = el.textContent
    if (!/việc/.test(t) || el.dataset.gon === t) return
    const n = /(\d+) việc/.exec(t), later = /(\d+) để sau/.exec(t), d = short(t.replace(/^\d+ việc/, ''))
    if (!n || !d) return
    const out = n[1] + ' việc · ~' + d + (later ? ' · ' + later[1] + ' để sau' : '')
    el.textContent = out; el.dataset.gon = out
  }
  const fixCap = (el) => {
    if (el.textContent.trim() !== Q) return
    el.innerHTML = '<svg class=gonClock viewBox="0 0 24 24" role=img aria-label="' + Q + '" width=20 height=20 fill=none stroke=currentColor stroke-width=1.8 stroke-linecap=round stroke-linejoin=round><title>' + Q + '</title><path d="M12 7v5l3 2M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0"/></svg>'
    el.title = Q; el.setAttribute('aria-label', Q)
  }
  const run = () => {
    const s = document.getElementById('boxSum'), d = document.getElementById('dial')
    if (s) fixSum(s)
    const c = d && d.querySelector('.dialCap'); if (c) fixCap(c)
  }
  const start = () => {
    run()
    const mo = new MutationObserver(() => { mo.disconnect(); run(); watch() })
    const watch = () => ['boxSum', 'dial'].forEach((id) => { const e = document.getElementById(id); if (e) mo.observe(e, { childList: true, subtree: true, characterData: true }) })
    watch()
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start()
})()
