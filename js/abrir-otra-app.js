/*! QORVEX · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* Abrir la otra app de QORVEX en su propia ventana (nativa .exe si corre dentro de QORVEX C++ WebView2). */
document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[data-qxapp]');if(!a)return;e.preventDefault();
var appKey=String(a.getAttribute('data-qxapp')||'').toLowerCase();
if(window.QorvexNative&&window.QorvexNative.openApp){window.QorvexNative.openApp(appKey);return;}
var url=location.protocol==='file:'?new URL(a.getAttribute('data-local'),location.href).href:a.href;
var w=window.open(url,a.getAttribute('data-qxapp'),'popup=yes,width='+Math.min(screen.availWidth,1600)+',height='+Math.min(screen.availHeight-40,950));
if(w){try{w.focus();}catch(_){}}else{window.open(url,'_blank');}});
