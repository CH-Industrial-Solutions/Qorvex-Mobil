/*! QORVEX MOBILE · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* Modo BLACK / WHITE: solo cambia colores, se recuerda en este equipo (V 14.5: botón único sol / luna) */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-tsw]'); if (!b) return;
  var th = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  document.documentElement.dataset.theme = th;
  try { localStorage.setItem('qorvex_theme', th); } catch (x) {}
  // V 14.5: un solo botón (sol / luna): el texto de ayuda dice a qué modo cambia
  document.querySelectorAll('[data-tsw]').forEach(function (x) { x.title = th === 'light' ? 'Modo Black' : 'Modo White'; x.setAttribute('aria-label', th === 'light' ? 'Cambiar a modo Black' : 'Cambiar a modo White'); });
});
