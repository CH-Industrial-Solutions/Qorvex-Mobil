/*! QORVEX Suite Web v3.3.0 · © 2026 CH Industrial Solutions · Ing. Carlos Alberto Hernández Hernández */
/* UI compartida para modo navegador (Edge / Chrome / GitHub Pages).
 * IMPORTANTE: NO define window.QorvexNative ni window.QorvexEngine para que las 3 apps
 * operen 100% con la API nativa de carpetas del navegador (showDirectoryPicker).
 */
(function () {
  'use strict';

  var FOLDER_SVG =
    '<svg class="qx-f-ico" viewBox="0 0 64 52" aria-hidden="true">' +
    '<defs><linearGradient id="qxFldGWeb" x1="0%" y1="100%" x2="100%" y2="0%">' +
    '<stop offset="0%" stop-color="#051E34"/><stop offset="52%" stop-color="#026183"/><stop offset="100%" stop-color="#00B8D4"/>' +
    '</linearGradient></defs>' +
    '<path fill="url(#qxFldGWeb)" fill-rule="evenodd" d="' +
    'M8 2H22C24.5 2 26.8 3.2 28.3 5.2L32.8 11H56C60.4 11 64 14.6 64 19V42C64 46.4 60.4 50 56 50H8C3.6 50 0 46.4 0 42V10C0 5.6 3.6 2 8 2Z ' +
    'M8.5 6.5C7.1 6.5 6 7.6 6 9V11H26.4L23.5 7.4C22.9 6.8 22.1 6.5 21.3 6.5H8.5Z"/></svg>';

  var activeTipTarget = null;

  function escHtml(t) {
    return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function ensureStyles() {
    if (document.getElementById('qxWebConnCss')) return;
    var s = document.createElement('style');
    s.id = 'qxWebConnCss';
    s.textContent =
      '.qx-conn-badge{position:absolute;top:14px;right:14px;z-index:6;display:inline-flex;align-items:center;gap:6px;height:34px;padding:0 10px;border-radius:10px;' +
      'background:rgba(15,23,42,.58);border:1px solid rgba(34,197,94,.38);backdrop-filter:blur(6px);cursor:default;flex:none;transition:background .15s,border-color .15s}' +
      'html[data-theme="light"] .qx-conn-badge{background:rgba(255,255,255,.88);border-color:rgba(22,163,74,.38)}' +
      '.qx-conn-badge.off{background:rgba(127,29,29,.68);border-color:rgba(248,113,113,.52)}' +
      'html[data-theme="light"] .qx-conn-badge.off{background:rgba(254,226,226,.94);border-color:rgba(220,38,38,.45)}' +
      '.qx-path-chip{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 10px;border-radius:10px;' +
      'border:1px solid rgba(34,197,94,.34);background:rgba(34,197,94,.10);cursor:default;flex:none;transition:background .15s,border-color .15s}' +
      'html[data-theme="light"] .qx-path-chip{background:rgba(22,163,74,.08);border-color:rgba(22,163,74,.34)}' +
      '.qx-path-chip.off{border-color:rgba(239,68,68,.48);background:rgba(239,68,68,.14)}' +
      'html[data-theme="light"] .qx-path-chip.off{background:rgba(220,38,38,.10);border-color:rgba(220,38,38,.42)}' +
      '.qx-path-chip:hover,.qx-conn-badge:hover{border-color:rgba(56,189,248,.65)}' +
      '.qx-f-ico{width:21px;height:17px;display:block;flex:none}' +
      '.qx-dot{width:8px;height:8px;border-radius:50%;flex:0 0 8px;display:inline-block;background:#22C55E;box-shadow:0 0 0 3px rgba(34,197,94,.22)}' +
      '.qx-dot.off{background:#EF4444;box-shadow:0 0 0 3px rgba(239,68,68,.24)}' +
      '.qx-btn-off{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;padding:0;flex:none;border:0;border-radius:10px;' +
      'background:#DC2626;color:#fff;cursor:pointer;box-shadow:0 2px 8px rgba(220,38,38,.30);transition:background .15s,transform .1s}' +
      '.qx-btn-off svg{width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round}' +
      '.qx-btn-off:hover{background:#B91C1C}' +
      '.qx-btn-off:active{transform:scale(.95)}' +
      '.qx-btn-off:focus-visible{outline:2px solid #FCA5A5;outline-offset:2px}' +
      '#qxPathTip{position:fixed;z-index:2147483600;pointer-events:none;padding:8px 12px;border-radius:10px;' +
      'background:#0B162C;color:#E7EEF9;border:1px solid rgba(56,189,248,.38);box-shadow:0 12px 30px rgba(0,0,0,.44);' +
      'font:600 12.5px/1.35 "Segoe UI",system-ui,sans-serif;max-width:min(460px,90vw);word-break:break-all;' +
      'opacity:0;transform:translateY(-3px);transition:opacity .12s ease,transform .12s ease;visibility:hidden}' +
      '#qxPathTip.show{opacity:1;transform:none;visibility:visible}' +
      '#qxPathTip .qt-h{display:flex;align-items:center;gap:7px;font-size:11.5px;letter-spacing:.02em;color:#86EFAC;margin-bottom:3px}' +
      '#qxPathTip .qt-p{font-family:Consolas,"Cascadia Mono",monospace;font-size:12px;font-weight:500;color:#F1F5F9}' +
      'html[data-theme="light"] #qxPathTip{background:#FFFFFF;color:#0F172A;border-color:rgba(14,165,233,.40);box-shadow:0 12px 28px rgba(15,23,42,.18)}' +
      'html[data-theme="light"] #qxPathTip .qt-h{color:#15803D}' +
      'html[data-theme="light"] #qxPathTip .qt-p{color:#1E293B}';
    (document.head || document.documentElement).appendChild(s);
  }

  function cleanPathLabel(raw) {
    var s = String(raw || '').replace(/^\s+|\s+$/g, '');
    s = s.replace(/^(Datos en|Carpeta conectada|Carpeta)\s*:\s*/i, '');
    return s;
  }

  function enhanceChip(el) {
    if (!el || el.getAttribute('data-qx-web-ok') === '1') return;
    var path = cleanPathLabel(el.getAttribute('data-qx-path') || el.getAttribute('title') || el.textContent || '');
    path = path.replace(/^📁\s*/, '').trim();
    if (path) {
      el.setAttribute('data-qx-path', path);
      el.removeAttribute('title');
      el.setAttribute('aria-label', 'Carpeta conectada: ' + path);
    }
    el.setAttribute('tabindex', '0');
    el.setAttribute('data-qx-web-ok', '1');
    el.innerHTML = '<span class="qx-dot"></span>' + FOLDER_SVG;
  }

  function enhanceAll(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var chips = scope.querySelectorAll('.qx-path-chip, .qx-conn-badge');
    for (var i = 0; i < chips.length; i++) enhanceChip(chips[i]);
  }

  function showPathTip(target) {
    var path = target && target.getAttribute ? target.getAttribute('data-qx-path') : '';
    if (!path) return;
    ensureStyles();
    var tip = document.getElementById('qxPathTip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'qxPathTip';
      tip.setAttribute('role', 'tooltip');
      (document.body || document.documentElement).appendChild(tip);
    }
    activeTipTarget = target;
    tip.innerHTML =
      '<div class="qt-h"><span class="qx-dot"></span><span>Carpeta conectada (Web)</span></div>' +
      '<div class="qt-p">' + escHtml(path) + '</div>';
    tip.classList.add('show');
    var rect = target.getBoundingClientRect();
    var tw = tip.offsetWidth || 240;
    var th = tip.offsetHeight || 52;
    var left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(window.innerWidth - tw - 8, left));
    var top = rect.bottom + 8;
    if (top + th > window.innerHeight - 8) top = Math.max(8, rect.top - th - 8);
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
  }

  function hidePathTip() {
    activeTipTarget = null;
    var tip = document.getElementById('qxPathTip');
    if (tip) tip.classList.remove('show');
  }

  function initTooltip() {
    if (window._qxWebTipInit) return;
    window._qxWebTipInit = true;
    document.addEventListener('mouseover', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-qx-path]') : null;
      if (t) showPathTip(t);
    });
    document.addEventListener('mouseout', function (e) {
      if (!activeTipTarget) return;
      var rel = e.relatedTarget && e.relatedTarget.closest ? e.relatedTarget.closest('[data-qx-path]') : null;
      if (rel !== activeTipTarget) hidePathTip();
    });
    document.addEventListener('focusin', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-qx-path]') : null;
      if (t) showPathTip(t);
    });
    document.addEventListener('focusout', hidePathTip);
    window.addEventListener('scroll', hidePathTip, true);
    document.addEventListener('mousedown', hidePathTip, true);
  }

  function initSiblingLinks() { /* GitHub Pages: conservar URLs absolutas en abrir-otra-app.js */ }

  function boot() {
    ensureStyles();
    initTooltip();
    initSiblingLinks();
    enhanceAll(document);
    if (typeof MutationObserver === 'function' && document.documentElement) {
      var obs = new MutationObserver(function (muts) {
        for (var i = 0; i < muts.length; i++) {
          var added = muts[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var n = added[j];
            if (n.nodeType !== 1) continue;
            if (n.matches && n.matches('.qx-path-chip, .qx-conn-badge')) enhanceChip(n);
            if (n.querySelectorAll) enhanceAll(n);
          }
        }
      });
      obs.observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  if (document.head) ensureStyles();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
