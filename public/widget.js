/* Adds a "Privacy choices" button that opens your consent page, and tells your page when choices are saved:
   window.addEventListener('dpdp:consent', e => console.log(e.detail.receipt)) */
(function () {
  var s = document.currentScript, org = s.getAttribute('data-org'), base = new URL(s.src).origin
  var b = document.createElement('button'), win = null
  b.type = 'button'
  b.textContent = s.getAttribute('data-label') || 'Privacy choices'
  b.style.cssText = 'font:600 15px system-ui,sans-serif;background:#065f46;color:#fff;border:0;border-radius:8px;padding:11px 16px;min-height:44px;cursor:pointer'
  b.onclick = function () { win = window.open(base + '/p/' + encodeURIComponent(org), 'dpdp_consent', 'width=760,height=820') }
  s.parentNode.insertBefore(b, s)
  window.addEventListener('message', function (e) {
    if (e.origin === base && e.source === win && e.data && e.data.type === 'consent.updated') window.dispatchEvent(new CustomEvent('dpdp:consent', { detail: { receipt: e.data.receipt } }))
  })
})()
