/* Adds your consent page to your website. Two ways:
   a button (default), or the whole form inside your page with data-mode="inline".
   Your page is told when choices are saved:
   window.addEventListener('dpdp:consent', e => console.log(e.detail.receipt)) */
(function () {
  var s = document.currentScript, base = new URL(s.src).origin, inline = s.getAttribute('data-mode') === 'inline'
  var url = base + '/p/' + encodeURIComponent(s.getAttribute('data-org')) + (s.getAttribute('data-lang') ? '?lang=' + encodeURIComponent(s.getAttribute('data-lang')) : '')
  var win = null, frame = null, label = s.getAttribute('data-label')
  function open(e) { if (e) e.preventDefault(); win = window.open(url, 'dpdp_consent', 'width=760,height=820') }
  if (inline) {
    frame = document.createElement('iframe')
    frame.src = url; frame.title = label || 'Privacy choices'
    frame.style.cssText = 'width:100%;height:700px;border:0;display:block'
    var a = document.createElement('a') // for browsers that block sign-in inside another website
    a.href = url; a.textContent = s.getAttribute('data-fallback') || 'Problem with this form? Open it in a new window'
    a.style.cssText = 'font:14px system-ui,sans-serif'; a.onclick = open
    s.parentNode.insertBefore(frame, s); s.parentNode.insertBefore(a, s)
  } else {
    var b = document.createElement('button')
    b.type = 'button'; b.textContent = label || 'Privacy choices'; b.onclick = open
    b.style.cssText = 'font:600 15px system-ui,sans-serif;background:#5a1e5c;color:#fff;border:0;border-radius:8px;padding:11px 16px;min-height:44px;cursor:pointer'
    s.parentNode.insertBefore(b, s)
  }
  window.addEventListener('message', function (e) {
    if (e.origin !== base || !e.data || !(e.source === win || (frame && e.source === frame.contentWindow))) return
    if (e.data.type === 'consent.updated') window.dispatchEvent(new CustomEvent('dpdp:consent', { detail: { receipt: e.data.receipt } }))
    if (e.data.type === 'consent.height' && frame) frame.style.height = Math.min(Math.max(Number(e.data.height) || 0, 300), 20000) + 'px'
  })
})()
