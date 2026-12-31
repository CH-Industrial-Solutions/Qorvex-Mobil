/*! QORVEX MOBILE · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/*! QORVEX · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   QORVEX MOBILE · V 13.05 — Seguridad
   - Carpeta nueva: el primer registro es el Admin master (Data Base\Seguridad).
   - Config_QORVEX.json modificado fuera de QORVEX: se avisa (no bloquea).
   - Sesión compartida con Manager y Surtido (sin cierre por inactividad desde V 14.9.24).
   ===================================================================== */
(function () {
  'use strict';
  const SEC = window.QXsec;
  const TAMPER = 'Config_QORVEX.json fue modificado fuera de QORVEX. Un Supervisor / Admin debe revisar usuarios y roles en QORVEX (PC) → CONFIG y guardar para volver a sellarla.';
  const cfgQ = () => (window.QX && QX.cfg) || null;
  const needsFirst = () => !!(window.QX && QX.dir) && !QX.master && !((cfgQ() && cfgQ().users) || []).some((u) => u.role === 'admin' && u.status !== 'pendiente' && u.active !== false && u.pw);

  /* ---------- Inicio de sesión: aviso de alteración y configuración inicial ---------- */
  const _renderLogin = renderLogin;
  window.renderLogin = renderLogin = function (prefill = '') {
    _renderLogin(prefill);
    const fi = $('#fIn'), fu = $('#fUp'); if (!fi) return;
    const help = fi.querySelector('p.muted.small');
    if (help) help.textContent = '¿Olvidaste tu contraseña? Pide a un Supervisor / Admin que te asigne una nueva.';
    if (window.QX && QX.sealBad) fi.querySelector('p.muted').insertAdjacentHTML('afterend', `<div class="lg-note">⚠ ${TAMPER}</div>`);
    else if (needsFirst()) {
      // V 14.9.22 (Mobile): la configuración local no tiene Admin master, pero manda lo que hay en las cuentas QORVEX compartidas
      // (usuarios/cuentas): si ya existe alguna (creada en Manager, Mobile o Surtido), no es carpeta nueva.
      const root = window.QX && (QX.rootDir || QX.dir);
      const marca = () => {
        if (!fi.isConnected) return;
        fi.querySelector('p.muted').insertAdjacentHTML('afterend', '<div class="lg-note">Carpeta nueva: el primero en registrarse será el <b>Admin master</b> (Supervisor / Admin).</div>');
        if (fu) { fu.querySelector('h2').textContent = 'Configuración inicial'; fu.querySelector('p.muted').innerHTML = 'Carpeta nueva: esta cuenta será el <b>Admin master</b> (primer Supervisor / Admin).'; }
      };
      if (window.QXAuth && root) QXAuth.needsFirst(root).then((v) => { if (v) marca(); }).catch(() => {});
      else marca();
    }
  };
  /* Sin usuarios en la tableta: el mismo inicio de sesión (con registro del primer Supervisor / Admin) */
  window.renderSetup = renderSetup = function () { renderLogin(); };

  /* Política estricta: cada programa pide usuario y contraseña al abrir, y cierra la sesión por inactividad o suspensión (QXBloqueo). */

  const css = document.createElement('style');
  css.textContent = `.lg-key{display:block;text-align:center;font-size:13px;font-weight:700;margin-top:2px;text-decoration:none;color:#1E88FF}
    .lg-note{background:rgba(34,211,238,.12);border:1px solid rgba(34,211,238,.35);border-radius:10px;padding:8px 10px;font-size:13px}`;
  document.head.append(css);
})();
