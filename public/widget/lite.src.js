/* Vigent Web Widget — light launcher (W-1). Embed with:
   <script src="https://your-domain/widget/lite.js" data-agent-id="AGENT_ID" async></script>
   Draws only the chat button (a few KB) from the last settings this browser
   saw; the full chat (loader.js) loads when the visitor reaches for the
   button, taps it, or when the owner's auto-greet bubble is due. */
;(function () {
  'use strict'
  var script = document.currentScript
  if (!script || window.__vigentWidgetLoaded || window.__vigentLite) return
  var agentId = script.getAttribute('data-agent-id')
  if (!agentId) return
  window.__vigentLite = true
  var base = script.getAttribute('data-base-url') || new URL(script.src).origin
  var cfg = {}
  try {
    cfg = JSON.parse(localStorage.getItem('vgt:cfg:' + agentId) || '{}') || {}
  } catch (e) {
    cfg = {}
  }

  var ICON = {
    chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
    spin: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
  }
  function hexRgb(hex) {
    var h = String(hex || '#0F0F10').replace('#', '')
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0]
  }
  var accent = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(cfg.primaryColor || '') ? cfg.primaryColor : '#0F0F10'
  var c = hexRgb(accent)
  var onAccent = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.6 ? '#000' : '#fff'
  var deep = 'rgb(' + c.map(function (v) { return Math.round(v * 0.78) }).join(',') + ')'
  var left = cfg.position === 'left'
  var offsetRaw = Number(script.getAttribute('data-mobile-bottom-offset'))
  var offset = isFinite(offsetRaw) ? Math.min(320, Math.max(0, offsetRaw)) : 0

  var host = document.createElement('vigent-lite-launcher')
  host.style.cssText = 'all:initial!important;position:fixed!important;z-index:2147483000!important;bottom:max(16px,env(safe-area-inset-bottom))!important;' +
    (left ? 'left:max(20px,env(safe-area-inset-left))!important;' : 'right:max(20px,env(safe-area-inset-right))!important;')
  var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host
  root.innerHTML =
    '<style>' +
    'button{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:8px;height:58px;padding:0 7px;border-radius:30px;cursor:pointer;' +
    'background:linear-gradient(135deg,' + accent + ' 0%,' + deep + ' 100%);color:' + onAccent + ';' +
    'box-shadow:0 1px 2px rgba(17,17,17,.16),0 10px 24px -10px rgba(' + c.join(',') + ',.55),inset 0 1px 0 rgba(255,255,255,.14);' +
    'transition:transform .18s cubic-bezier(.2,.8,.2,1);font:600 13px/1 system-ui,-apple-system,Segoe UI,Tahoma,sans-serif;-webkit-tap-highlight-color:transparent;}' +
    'button:hover{transform:translateY(-2px) scale(1.03)}button:active{transform:scale(.95)}' +
    'button:focus-visible{outline:2px solid ' + accent + ';outline-offset:3px}' +
    'span.i{width:44px;height:44px;display:flex;align-items:center;justify-content:center}' +
    'svg{width:25px;height:25px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}' +
    '.busy svg{animation:s .9s linear infinite}@keyframes s{to{transform:rotate(360deg)}}' +
    'span.l{padding-inline-end:12px;white-space:nowrap}' +
    '@media (prefers-reduced-motion:reduce){button{transition:none}.busy svg{animation:none}}' +
    (offset ? '@media (max-width:640px){:host{bottom:calc(' + offset + 'px + max(16px,env(safe-area-inset-bottom)))!important}}' : '') +
    '</style>' +
    '<button type="button" aria-label="' + (cfg.language === 'en' ? 'Open chat' : 'باز کردن گفتگو') + '"><span class="i"><svg viewBox="0 0 24 24">' + ICON.chat + '</svg></span>' +
    (cfg.launcherLabel ? '<span class="l"></span>' : '') + '</button>'
  var button = root.querySelector('button')
  var label = root.querySelector('span.l')
  if (label) label.textContent = String(cfg.launcherLabel).slice(0, 40)

  var requested = false
  function loadCore(open) {
    if (open) {
      button.classList.add('busy')
      button.querySelector('svg').innerHTML = ICON.spin
    }
    if (requested) {
      if (open) requested.setAttribute('data-vigent-open', '1')
      return
    }
    var core = document.createElement('script')
    core.src = base + '/widget/loader.js'
    core.async = true
    core.setAttribute('data-agent-id', agentId)
    core.setAttribute('data-base-url', base)
    var bottom = script.getAttribute('data-mobile-bottom-offset')
    if (bottom) core.setAttribute('data-mobile-bottom-offset', bottom)
    if (open) core.setAttribute('data-vigent-open', '1')
    core.onerror = function () {
      button.classList.remove('busy')
      button.querySelector('svg').innerHTML = ICON.chat
      requested = false
    }
    requested = core
    document.head.appendChild(core)
  }
  // Reaching for the button already fetches the chat, so the tap feels instant.
  button.addEventListener('pointerenter', function () { loadCore(false) }, { once: true })
  button.addEventListener('touchstart', function () { loadCore(false) }, { once: true, passive: true })
  button.addEventListener('focus', function () { loadCore(false) }, { once: true })
  button.addEventListener('click', function () { loadCore(true) })
  // The owner's auto-greet bubble belongs to the full chat.
  if (cfg.autoGreet) setTimeout(function () { loadCore(false) }, Math.max(1500, Number(cfg.autoGreetDelayMs) || 4000) - 800)

  function mount() {
    if (!window.__vigentWidgetLoaded && document.body) document.body.appendChild(host)
  }
  if (document.body) mount()
  else document.addEventListener('DOMContentLoaded', mount)
})()
