/*! QORVEX · © 2026 CH Industrial Solutions · Ing. Carlos Alberto Hernández Hernández · Todos los derechos reservados. Software propietario: prohibida su copia, modificación o distribución sin autorización por escrito. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   qorvex-usuarios-ui.js — Pantalla común «Usuarios y permisos» (v1.0)
   MISMO archivo en QORVEX Manager, QORVEX Mobile y QORVEX Surtido.
   Secciones: Cuentas y solicitudes · Permisos por usuario · Permisos por rol · Supervisores · Montacarguistas,
   cada una con las pestañas Manager | Mobile | Surtido donde aplica.
   - Todo se guarda en la carpeta raíz QORVEX/usuarios (cuentas, solicitudes y permisos_rol.json),
     así cualquier programa ve y cambia lo mismo.
   - El 👑 Admin master cambia todo. Un Administrador cambia solo en los programas donde es Administrador
     (menos a sí mismo, a otros Administradores y al Admin master); lo demás lo ve en solo lectura.
   - Los permisos por rol solo los cambia el 👑 Admin master.
   Uso: QXUsuariosUI.montar(host, opciones) — ver «opciones» abajo.
   ===================================================================== */
(function () {
  'use strict';
  const PN = { motor: 'Manager', mobile: 'Mobile', surtido: 'Supply' };
  const PROGS = ['motor', 'mobile', 'surtido'];
  const SECS = [['cta', 'Cuentas y solicitudes'], ['ppu', 'Permisos por usuario'], ['rol', 'Permisos por rol'], ['sup', 'Supervisores'], ['mon', 'Montacarguistas']];
  const QP = () => window.QXperm, QA = () => window.QXAuth;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pl = (n, s, p) => `${n} ${n === 1 ? s : p}`;

  /* ---------- Roles por programa ---------- */
  const rolesDe = (p) => (p === 'surtido' ? QP().SUR.ROLES : QP().ROLES);
  const isM = (a) => !!a && a.rol_global === 'admin_master';
  const esMon = (a) => !!a && a.tipo === 'montacarguista';
  const activa = (a) => !!a && a.activo !== false && (a.estado_cuenta || 'activo') === 'activo';
  /** Rol de la cuenta en el programa ('' = sin acceso) */
  function rolDe(a, p) {
    if (isM(a)) return p === 'surtido' ? 'master' : 'admin';
    const x = a && a.permisos && a.permisos[p];
    return x && x.estado === 'aprobado' ? x.rol || (p === 'mobile' ? 'validador' : 'capturista') : '';
  }
  const estadoDe = (a, p) => { const x = a && a.permisos && a.permisos[p]; return isM(a) ? 'aprobado' : x ? x.estado : ''; };
  const esAdmRol = (p, r) => (p === 'surtido' ? r === 'administrador' || r === 'master' : r === 'admin');
  const rolTxt = (p, r) => (r === 'master' ? '👑 Admin master' : !r ? '—' : p === 'surtido' ? QP().SUR.ROLE_N[r] || r : QP().ROLE_N[QP().roleOf(r)] || r);
  const ADM_ROL = { motor: 'admin', mobile: 'admin', surtido: 'administrador' };

  /* ---------- Estado ---------- */
  const st = { sec: 'cta', prog: '', sel: '', q: '', qc: '', accs: [], sols: [], pr: {}, draft: null, rdraft: null, rprog: 'motor', err: '', at: 0 };
  let O = null, HOST = null;
  const raiz = () => (O && O.raiz ? O.raiz() : null);
  const ro = () => !!(O && O.soloLectura && O.soloLectura());
  const toast = (m, t) => (O && O.toast ? O.toast(m, t || 'info') : alert(m));
  function yo() { const u = QA().normUser(O && O.yo ? O.yo() : ''); return st.accs.find((a) => a.usuario === u) || null; }
  /** ¿Quien tiene la sesión administra el programa p? */
  function gestiona(p) {
    const y = yo(); if (!y) return false;
    if (isM(y)) return true;
    if (O.permUsuarios && O.permUsuarios(p)) return true;
    return esAdmRol(p, rolDe(y, p));
  }
  /** '' si quien tiene la sesión puede cambiar a esa cuenta en el programa p; si no, el motivo */
  function porQueNo(a, p) {
    if (ro()) return 'Modo consulta: solo lectura';
    if (isM(a)) return 'El 👑 Admin master siempre tiene todo';
    if (!gestiona(p)) return `Solo el 👑 Admin master o un Administrador de ${PN[p]} hace cambios en ${PN[p]}`;
    const y = yo(); if (isM(y)) return '';
    if (y && a.usuario === y.usuario) return 'No puedes cambiar tus propios permisos';
    if (esAdmRol(p, rolDe(a, p))) return `Solo el 👑 Admin master cambia a un Administrador de ${PN[p]}`;
    return '';
  }
  /* Permisos por rol (central, con lo del programa como respaldo) */
  const permsMM = () => st.pr.mm || (O.permsMM && O.permsMM()) || {};
  const permsSur = () => st.pr.surtido || (O.permsSur && O.permsSur()) || null;
  const roleCan = (p, r, k) => (p === 'surtido' ? QP().SUR.roleCan(permsSur(), r, k) : QP().roleCan(permsMM(), r, k));
  const GRUPOS = { motor: ['motor', 'cfg', 'acc'], mobile: ['mobile', 'cfg', 'acc'] };
  const gruposDe = (p) => (p === 'surtido' ? QP().SUR.GROUPS : GRUPOS[p].map((g) => QP().GROUPS.find((x) => x[0] === g)));
  const clavesDe = (p) => gruposDe(p).flatMap((g) => g[2].map((x) => x[0]));

  /* Contraseñas: 8 caracteres o más, o un PIN de 6 dígitos o más (igual que Surtido) */
  function validaPass(pw) {
    if (/^\d+$/.test(pw)) { if (pw.length < 6) throw new Error('El PIN debe tener 6 dígitos o más.'); return; }
    if (String(pw).length < 8) throw new Error('La contraseña debe tener 8 caracteres o más (o un PIN de 6 dígitos o más).');
  }

  /* ---------- Ventana propia (igual en los tres programas) ---------- */
  function ventana(titulo, cuerpo, botones) {
    return new Promise((res) => {
      const bg = getComputedStyle(document.body).backgroundColor, fg = getComputedStyle(document.body).color;
      const solid = !bg || /rgba\(.*,\s*0\)$|transparent/.test(bg) ? '' : bg;
      const ov = document.createElement('div'); ov.className = 'qxu-ov';
      ov.innerHTML = `<div class="qxu-mod" role="dialog" aria-modal="true" style="${solid ? `background:${solid};` : ''}color:${fg}"><h3>${titulo}</h3><div class="qxu-mb">${cuerpo}</div><div class="qxu-err" aria-live="polite"></div>
        <div class="qxu-mf">${botones.map((b, i) => `<button type="button" class="qxu-b ${b.cls || ''}" data-i="${i}">${b.t}</button>`).join('')}</div></div>`;
      document.body.append(ov);
      const box = ov.querySelector('.qxu-mod'), err = ov.querySelector('.qxu-err');
      const fin = (v) => { ov.remove(); res(v); };
      ov.querySelectorAll('[data-i]').forEach((b) => (b.onclick = async () => {
        const bt = botones[+b.dataset.i]; if (!bt.fn) return fin(bt.v);
        err.textContent = ''; b.disabled = true;
        try { const v = await bt.fn(box); if (v !== false) fin(v); } catch (e) { err.textContent = e.message || String(e); } finally { b.disabled = false; }
      }));
      ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') fin(null); });
      const f = box.querySelector('input,select'); if (f) setTimeout(() => f.focus(), 30);
    });
  }
  const confirmar = (t, html, ok, cls) => ventana(t, html, [{ t: 'Cancelar', v: false }, { t: ok || 'Aceptar', cls: cls || 'pri', v: true }]);

  /* ---------- Carga ---------- */
  async function cargar() {
    const r = raiz(); if (!r || !QA()) { st.err = 'Conecta la carpeta raíz QORVEX para ver los usuarios.'; return; }
    try {
      const [accs, sols, pr] = await Promise.all([QA().listAccounts(r), QA().listarSolicitudes(r).catch(() => []), QA().leerPermisosRol(r).catch(() => ({}))]);
      st.accs = accs; st.sols = sols; st.pr = pr || {}; st.err = ''; st.at = Date.now();
    } catch (e) { st.err = 'No se pudieron leer los usuarios: ' + e.message; }
  }
  const avisa = (que) => { try { if (O.alCambiar) O.alCambiar(que); } catch (e) { console.warn(e); } };
  const por = () => { const y = yo(); return y ? y.usuario : ''; };

  /* ---------- Dibujo ---------- */
  function draw() {
    if (!HOST) return;
    const nSol = st.sols.filter((s) => gestiona(s.programa)).length;
    HOST.innerHTML = `<div class="qxu">
      <div class="qxu-secs" role="tablist">${SECS.map(([k, t]) => `<button type="button" role="tab" class="qxu-b ${st.sec === k ? 'on' : ''}" aria-selected="${st.sec === k}" data-sec="${k}">${t}${k === 'cta' && nSol ? ` <span class="qxu-n">${nSol}</span>` : ''}</button>`).join('')}
        <span class="qxu-sp"></span><button type="button" class="qxu-b" data-act="recargar" title="Volver a leer de OneDrive/QORVEX/usuarios">↻ Actualizar</button></div>
      ${ro() ? '<div class="qxu-note warn">Modo consulta: solo lectura.</div>' : ''}
      ${st.err ? `<div class="qxu-note warn">${esc(st.err)}</div>` : ''}
      <div class="qxu-body">${st.err ? '' : ({ cta: secCta, ppu: secPpu, rol: secRol, sup: secSup, mon: secMon })[st.sec]()}</div></div>`;
    HOST.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = async () => { if (b.dataset.sec === st.sec || !(await sueltaBorrador())) return; st.sec = b.dataset.sec; draw(); }));
    const rec = HOST.querySelector('[data-act=recargar]'); if (rec) rec.onclick = async () => { if (!(await sueltaBorrador())) return; await cargar(); draw(); };
    ({ cta: bindCta, ppu: bindPpu, rol: bindRol, sup: () => {}, mon: bindMon })[st.sec]();
  }
  const tabsProg = (cur, attr, lista) => `<div class="qxu-tabs">${(lista || PROGS).map((p) => `<button type="button" class="qxu-b sm ${cur === p ? 'on' : ''}" ${attr}="${p}">${PN[p]}${gestiona(p) ? '' : ' <span class="qxu-lk" title="Solo lectura">🔒</span>'}</button>`).join('')}</div>`;

  /* ===== Cuentas y solicitudes ===== */
  function celdaRol(a, p) {
    const r = rolDe(a, p), e = estadoDe(a, p);
    if (r) return `<span class="qxu-pill ${esAdmRol(p, r) ? 'adm' : ''}">${esc(rolTxt(p, r))}</span>`;
    return e === 'pendiente' ? '<span class="qxu-pill warn">Pendiente</span>' : '<span class="qxu-mut">—</span>';
  }
  function secCta() {
    const sols = st.sols, gente = st.accs.filter((a) => !esMon(a)), q = st.qc.trim().toLowerCase();
    const algun = PROGS.some(gestiona) && !ro();
    return `${sols.length ? `<div class="qxu-card"><h4>Solicitudes pendientes <span class="qxu-n">${sols.length}</span></h4>
      <table class="qxu-t"><thead><tr><th>Usuario</th><th>Nombre</th><th>Programa</th><th>Tipo</th><th>Puesto</th><th></th></tr></thead><tbody>
      ${sols.map((s) => { const ok = gestiona(s.programa) && !ro(), rs = rolesDe(s.programa).filter(([r]) => !esAdmRol(s.programa, r) || isM(yo()));
        const def = s.programa === 'mobile' ? 'validador' : 'capturista';
        return `<tr><td class="qxu-mono"><b>${esc(s.usuario)}</b></td><td>${esc(s.nombre)}</td><td><b>${esc(PN[s.programa] || s.programa)}</b></td><td>${s.tipo === 'nuevo_usuario' ? 'Cuenta nueva' : 'Acceso adicional'}</td>
          <td><select class="qxu-in" data-solrol="${esc(s.file)}" ${ok ? '' : 'disabled'}>${rs.map(([r, t]) => `<option value="${r}" ${r === def ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
          <td class="qxu-nw">${ok ? `<button type="button" class="qxu-b sm pri" data-solok="${esc(s.file)}" data-p="${esc(s.programa)}">Aprobar</button> <button type="button" class="qxu-b sm dan" data-solno="${esc(s.file)}">Rechazar</button>` : `<span class="qxu-mut">La aprueba el 👑 Admin master o un Administrador de ${esc(PN[s.programa] || s.programa)}</span>`}</td></tr>`; }).join('')}
      </tbody></table></div>` : ''}
      <div class="qxu-card"><div class="qxu-row"><h4>Cuentas QORVEX <span class="qxu-n k">${gente.length}</span></h4><span class="qxu-sp"></span>
        <input class="qxu-in" type="search" id="qxuQc" placeholder="🔍 Buscar número o nombre" value="${esc(st.qc)}" autocomplete="off">
        ${algun ? '<button type="button" class="qxu-b pri" data-act="nuevo">+ Nuevo usuario</button>' : ''}</div>
      <table class="qxu-t"><thead><tr><th>Usuario</th><th>Nombre</th>${PROGS.map((p) => `<th class="c">${PN[p]}</th>`).join('')}<th>Estado</th><th></th></tr></thead><tbody>
      ${gente.filter((a) => !q || `${a.usuario} ${a.nombre || ''}`.toLowerCase().includes(q)).map((a) => `<tr class="${activa(a) ? '' : 'off'}"><td class="qxu-mono"><b>${esc(a.usuario)}</b></td><td>${esc(a.nombre || '')}${isM(a) ? ' <span class="qxu-pill adm">👑 Admin master</span>' : ''}</td>
        ${PROGS.map((p) => `<td class="c">${celdaRol(a, p)}</td>`).join('')}
        <td>${activa(a) ? '<span class="qxu-pill ok">Activa</span>' : '<span class="qxu-pill bad">Suspendida</span>'}</td>
        <td class="qxu-nw"><button type="button" class="qxu-b sm" data-edit="${esc(a.usuario)}">${puedeEditarCuenta(a) ? 'Editar' : 'Ver'}</button></td></tr>`).join('') || '<tr><td colspan="7" class="qxu-mut">Sin cuentas.</td></tr>'}
      </tbody></table>
      <div class="qxu-help">Una sola cuenta por persona para Manager, Mobile y Supply (carpeta <b>QORVEX/usuarios/cuentas</b>). En cada programa tiene su propio puesto. El 👑 Admin master cambia todo; un <b>Administrador</b> cambia solo el puesto y la contraseña en los programas donde es Administrador. Suspender la cuenta (en los tres programas) solo lo hace el 👑 Admin master.</div></div>`;
  }
  const puedeEditarCuenta = (a) => !ro() && (isM(yo()) || PROGS.some((p) => !porQueNo(a, p)) || (yo() && a.usuario === yo().usuario));
  function bindCta() {
    const r = raiz(), H = HOST;
    const qc = H.querySelector('#qxuQc'); if (qc) qc.oninput = () => { st.qc = qc.value; const pos = qc.selectionStart; draw(); const n = HOST.querySelector('#qxuQc'); n.focus(); n.setSelectionRange(pos, pos); };
    H.querySelectorAll('[data-solok]').forEach((b) => (b.onclick = async () => {
      try {
        const f = b.dataset.solok, p = b.dataset.p, rol = H.querySelector(`[data-solrol="${CSS.escape(f)}"]`).value;
        if (!gestiona(p)) throw new Error(`Solo el 👑 Admin master o un Administrador de ${PN[p]}.`);
        if (esAdmRol(p, rol) && !isM(yo())) throw new Error('Solo el 👑 Admin master nombra Administradores.');
        await QA().aprobarSolicitud(r, f, { [p]: rol });
        toast(`Solicitud aprobada: ${PN[p]} como ${rolTxt(p, rol)}.`, 'ok'); await cargar(); draw(); avisa('cuentas');
      } catch (e) { toast(e.message, 'err'); }
    }));
    H.querySelectorAll('[data-solno]').forEach((b) => (b.onclick = async () => {
      if (!(await confirmar('Rechazar solicitud', '<p>¿Rechazar esta solicitud? La persona puede volver a pedirla.</p>', 'Rechazar', 'dan'))) return;
      try { await QA().rechazarSolicitud(r, b.dataset.solno); toast('Solicitud rechazada.', 'info'); await cargar(); draw(); } catch (e) { toast(e.message, 'err'); }
    }));
    H.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => editarCuenta(b.dataset.edit)));
    const nv = H.querySelector('[data-act=nuevo]'); if (nv) nv.onclick = nuevaCuenta;
  }
  /** Selector de puesto de un programa para la ventana de cuenta */
  function selRol(p, actual, habil, pendiente) {
    const mst = isM(yo());
    const ops = rolesDe(p).filter(([r]) => mst || !esAdmRol(p, r) || r === actual);
    if (actual === 'master') ops.push(['master', 'Admin master de Supply (anterior)']);
    return `<label class="qxu-lbl">${PN[p]}${habil ? '' : ' <span class="qxu-lk">🔒</span>'}<select class="qxu-in" data-rp="${p}" ${habil ? '' : 'disabled'}>
      <option value="">${pendiente ? 'Pendiente de aprobar' : 'Sin acceso'}</option>${ops.map(([r, t]) => `<option value="${r}" ${r === actual ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  }
  async function editarCuenta(usuario) {
    const r = raiz(); const a = st.accs.find((x) => x.usuario === usuario); if (!a) return;
    const y = yo(), mst = isM(y), self = y && a.usuario === y.usuario, M = isM(a);
    const hab = Object.fromEntries(PROGS.map((p) => [p, !M && !porQueNo(a, p)]));
    const pwOk = !ro() && (self || (mst && !M) || (!M && PROGS.some((p) => hab[p] && rolDe(a, p))));
    const cuerpo = `<div class="qxu-help" style="margin-top:0"><b class="qxu-mono">${esc(a.usuario)}</b> · ${esc(a.nombre || '')}${M ? ' · 👑 Admin master: acceso total en los tres programas' : ''}</div>
      <label class="qxu-lbl">Nombre<input class="qxu-in" id="qxuNom" maxlength="60" value="${esc(a.nombre || '')}" ${mst || self ? '' : 'disabled'}></label>
      ${M ? '' : `<div class="qxu-grid3">${PROGS.map((p) => selRol(p, rolDe(a, p), hab[p], estadoDe(a, p) === 'pendiente')).join('')}</div>`}
      ${M ? '' : `<label class="qxu-chk"><input type="checkbox" id="qxuAct" ${activa(a) ? 'checked' : ''} ${mst && !ro() ? '' : 'disabled'}> Cuenta activa ${mst ? '' : '<span class="qxu-mut">(solo el 👑 Admin master la suspende)</span>'}</label>`}
      <label class="qxu-lbl">Contraseña nueva <span class="qxu-mut">(vacío = conservar)</span><input class="qxu-in" type="password" id="qxuPw" autocomplete="new-password" ${pwOk ? '' : 'disabled'} placeholder="${pwOk ? '8 caracteres o más, o PIN de 6 dígitos' : M ? 'Solo él mismo la cambia' : 'Sin permiso'}"></label>
      <div class="qxu-help">${PROGS.filter((p) => !M && !hab[p]).map((p) => `${PN[p]}: ${esc(porQueNo(a, p))}.`).join(' ')}</div>`;
    const editable = !ro() && (mst || self || PROGS.some((p) => hab[p]));
    await ventana(`${editable ? 'Editar' : 'Ver'} cuenta`, cuerpo, editable ? [{ t: 'Cancelar', v: null }, { t: 'Guardar', cls: 'pri', fn: async (el) => {
      const acc = await QA().getAccount(r, a.usuario); if (!acc) throw new Error('La cuenta ya no existe.');
      const cambios = [];
      const nom = el.querySelector('#qxuNom').value.trim().replace(/\s+/g, ' ');
      if ((mst || self) && nom && nom !== acc.nombre) { if (nom.length < 3) throw new Error('Escribe el nombre completo.'); acc.nombre = nom; cambios.push('nombre'); }
      if (!isM(acc)) {
        acc.permisos = acc.permisos || {};
        for (const p of PROGS) {
          if (!hab[p]) continue;
          const sel = el.querySelector(`[data-rp="${p}"]`).value, ant = rolDe(acc, p);
          if (sel === ant || (!sel && !ant)) continue;
          if (porQueNo(acc, p)) throw new Error(`${PN[p]}: ${porQueNo(acc, p)}.`);
          if (esAdmRol(p, sel) && !mst) throw new Error('Solo el 👑 Admin master nombra Administradores.');
          acc.permisos[p] = sel ? { estado: 'aprobado', rol: sel } : { estado: 'denegado', rol: '' };
          cambios.push(`${PN[p]}: ${rolTxt(p, ant)} → ${sel ? rolTxt(p, sel) : 'sin acceso'}`);
        }
        const act = el.querySelector('#qxuAct');
        if (act && mst && act.checked !== activa(acc)) { acc.activo = act.checked; acc.estado_cuenta = act.checked ? 'activo' : 'suspendido'; cambios.push(act.checked ? 'activada' : 'suspendida'); }
      }
      const pw = el.querySelector('#qxuPw').value;
      if (pw) { if (!pwOk) throw new Error('No puedes cambiar esta contraseña.'); validaPass(pw); acc.password_hash = await QA().hashPassword(acc.usuario, pw); acc.must = false; cambios.push('contraseña'); }
      if (!cambios.length) return true;
      acc.cambio = { por: por(), fecha: new Date().toISOString(), que: cambios.join(' · ') };
      await QA().saveAccount(r, acc);
      if (pw && self && window.QXSesion) await window.QXSesion.renovar(acc); // la sesión sigue valiendo con la contraseña nueva
      toast(`Cuenta ${acc.usuario} guardada: ${cambios.join(' · ')}.`, 'ok'); await cargar(); draw(); avisa('cuentas'); return true;
    } }] : [{ t: 'Cerrar', v: null }]);
  }
  async function nuevaCuenta() {
    const r = raiz(), mst = isM(yo());
    const cuerpo = `<label class="qxu-lbl">Usuario / No. de empleado<input class="qxu-in" id="qxuNu" maxlength="15" autocomplete="off"></label>
      <label class="qxu-lbl">Nombre completo<input class="qxu-in" id="qxuNn" maxlength="60"></label>
      <label class="qxu-lbl">Contraseña inicial<input class="qxu-in" type="password" id="qxuNp" autocomplete="new-password" placeholder="8 caracteres o más, o PIN de 6 dígitos"></label>
      <div class="qxu-grid3">${PROGS.map((p) => selRol(p, '', gestiona(p), false)).join('')}</div>
      <div class="qxu-help">Si el usuario ya existe en QORVEX, solo se le dan los puestos elegidos y conserva su contraseña.${mst ? '' : ' Solo puedes dar puestos en los programas donde eres Administrador.'}</div>`;
    await ventana('Nuevo usuario QORVEX', cuerpo, [{ t: 'Cancelar', v: null }, { t: 'Crear', cls: 'pri', fn: async (el) => {
      const u = QA().normUser(el.querySelector('#qxuNu').value), n = el.querySelector('#qxuNn').value.trim().replace(/\s+/g, ' '), pw = el.querySelector('#qxuNp').value;
      if (!/^[A-Z0-9_-]{2,15}$/.test(u)) throw new Error('El usuario debe tener de 2 a 15 letras o números (sin espacios ni puntos).');
      if (u === 'ADMIN' || u === 'MAESTRA') throw new Error('Ese usuario está reservado.');
      const roles = {}; PROGS.forEach((p) => { const v = el.querySelector(`[data-rp="${p}"]`).value; if (v && gestiona(p)) roles[p] = v; });
      if (!Object.keys(roles).length) throw new Error('Dale puesto al menos en un programa.');
      if (!mst && Object.entries(roles).some(([p, v]) => esAdmRol(p, v))) throw new Error('Solo el 👑 Admin master nombra Administradores.');
      let acc = await QA().getAccount(r, u); const existia = !!acc;
      if (acc && esMon(acc)) throw new Error(`El número ${u} es de un montacarguista.`);
      if (acc && isM(acc)) throw new Error('Ese usuario es el 👑 Admin master.');
      if (!acc) {
        if (n.length < 3) throw new Error('Escribe el nombre completo.');
        validaPass(pw);
        acc = { usuario: u, nombre: n, password_hash: await QA().hashPassword(u, pw), rol_global: 'usuario', estado_cuenta: 'activo', activo: true, must: false, permisos: {}, creado: new Date().toISOString() };
      }
      for (const [p, v] of Object.entries(roles)) {
        if (existia && porQueNo(acc, p)) throw new Error(`${PN[p]}: ${porQueNo(acc, p)}.`);
        acc.permisos = acc.permisos || {}; acc.permisos[p] = { estado: 'aprobado', rol: v };
      }
      acc.cambio = { por: por(), fecha: new Date().toISOString(), que: 'alta' };
      await QA().saveAccount(r, acc);
      toast(`Usuario ${u} listo: ${Object.entries(roles).map(([p, v]) => `${PN[p]} ${rolTxt(p, v)}`).join(' · ')}.`, 'ok'); await cargar(); draw(); avisa('cuentas'); return true;
    } }]);
  }

  /* ===== Permisos por usuario ===== */
  const conAcceso = () => st.accs.filter((a) => !esMon(a) && activa(a) && (isM(a) || PROGS.some((p) => rolDe(a, p))))
    .sort((a, b) => (isM(a) ? -1 : isM(b) ? 1 : String(a.nombre || a.usuario).localeCompare(String(b.nombre || b.usuario), 'es')));
  function borrador(a, p) {
    if (st.draft && st.draft.usuario === a.usuario && st.draft.prog === p) return st.draft;
    const n = QP().ajNorm(a.ajustes);
    st.draft = { usuario: a.usuario, prog: p, aj: { ...n[p] }, ven: { ...n.vence[p] }, dirty: false };
    return st.draft;
  }
  function pon(d, role, k, v) {
    if (v === roleCan(d.prog, role, k)) { delete d.aj[k]; delete d.ven[k]; } else { d.aj[k] = v; if (!v) delete d.ven[k]; }
    d.dirty = true;
  }
  const efectivo = (d, role, k) => (typeof d.aj[k] === 'boolean' ? d.aj[k] : roleCan(d.prog, role, k));
  function secPpu() {
    const L = conAcceso();
    if (!L.some((a) => a.usuario === st.sel)) { const f = L.find((a) => !isM(a) && PROGS.some((p) => !porQueNo(a, p) && rolDe(a, p))) || L[0]; st.sel = f ? f.usuario : ''; st.draft = null; }
    const a = L.find((x) => x.usuario === st.sel);
    if (a && !st.prog) st.prog = (PROGS.find((p) => rolDe(a, p) && O.programa === p) || PROGS.find((p) => rolDe(a, p)) || O.programa || 'motor');
    const q = st.q.trim().toLowerCase();
    return `<div class="qxu-pu"><div class="qxu-pl"><input class="qxu-in" id="qxuQ" type="search" placeholder="🔍 Buscar número o nombre" value="${esc(st.q)}" autocomplete="off">
      <div class="qxu-list">${L.map((x) => {
        const n = QP().ajNorm(x.ajustes), nAj = PROGS.reduce((s, p) => s + Object.keys(n[p] || {}).length, 0), nV = PROGS.reduce((s, p) => s + Object.keys((n.vence || {})[p] || {}).length, 0);
        const hide = q && !`${x.usuario} ${x.nombre || ''}`.toLowerCase().includes(q);
        return `<button type="button" class="qxu-u ${x.usuario === st.sel ? 'on' : ''}" data-u="${esc(x.usuario)}" ${hide ? 'hidden' : ''}>
          <span class="qxu-un">${esc(x.nombre || x.usuario)}${nAj ? ' <span class="qxu-star" title="Tiene permisos personalizados">★</span>' : ''}${nV ? ' <span title="Tiene permisos temporales">⏳</span>' : ''}</span>
          <span class="qxu-ur"><span class="qxu-mono">${esc(x.usuario)}</span> · ${isM(x) ? '👑 Admin master' : PROGS.filter((p) => rolDe(x, p)).map((p) => `${PN[p]}: ${esc(rolTxt(p, rolDe(x, p)))}`).join(' · ')}</span></button>`;
      }).join('') || '<div class="qxu-mut">No hay usuarios activos.</div>'}</div>
      <div class="qxu-mut" style="margin-top:6px">★ personalizados · ⏳ temporales</div></div>
      <div class="qxu-pf">${a ? ficha(a) : '<div class="qxu-mut">Elige un usuario de la lista.</div>'}</div></div>`;
  }
  function ficha(a) {
    const p = st.prog, M = isM(a), role = rolDe(a, p), hoy = QP().hoy();
    const why = M ? '' : porQueNo(a, p) || (!role ? `No tiene acceso a ${PN[p]}` : '');
    const d = borrador(a, p), dis = why || M ? 'disabled' : '';
    const ex = Object.keys(d.aj).filter((k) => d.aj[k] === true), qu = Object.keys(d.aj).filter((k) => d.aj[k] === false), tmp = ex.filter((k) => d.ven[k]);
    const sum = M ? '👑 Admin master · siempre tiene todos los permisos' : !role ? `Sin acceso a ${PN[p]}`
      : `${rolTxt(p, role)}${esAdmRol(p, role) ? ' · tiene todo' : ''}${ex.length ? ` + ${pl(ex.length, 'extra', 'extras')}${tmp.length ? ` (${pl(tmp.length, 'temporal', 'temporales')})` : ''}` : ''}${qu.length ? ` · ${pl(qu.length, 'quitado', 'quitados')}` : ''}${!ex.length && !qu.length && !esAdmRol(p, role) ? ' · exactamente lo que da su rol' : ''}`;
    const ch = a.ajustes_cambio, pnm = (u) => { const x = st.accs.find((y) => y.usuario === u); return x ? x.nombre || u : u || '—'; };
    const last = ch && ch.fecha ? `Último cambio por ${esc(pnm(ch.por))} · ${new Date(ch.fecha).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}${ch.programa ? ` · ${PN[ch.programa] || ch.programa}` : ''}` : 'Sin cambios personales registrados';
    const otros = rolesDe(p).filter(([r]) => r !== role && !esAdmRol(p, r));
    const admTodo = p === 'surtido' && esAdmRol(p, role); // en Supply el Administrador tiene todo
    return `<div class="qxu-fh"><div><div class="qxu-fn">${esc(a.nombre || a.usuario)} <span class="qxu-mono qxu-mut">${esc(a.usuario)}</span></div><div class="qxu-sum">${esc(sum)}</div><div class="qxu-mut">${last}</div></div>
        <span class="qxu-sp"></span>${tabsProg(p, 'data-pp')}</div>
      ${M ? '<div class="qxu-note">El 👑 Admin master siempre tiene todo en los tres programas; no se le asignan permisos.</div>' : ''}
      ${why ? `<div class="qxu-note warn">${esc(why)}${!role && gestiona(p) && !ro() ? '. El acceso al programa se da en «Cuentas y solicitudes» › Editar.' : ''}</div>` : ''}
      ${admTodo ? '<div class="qxu-note">En Supply el Administrador tiene todos los permisos.</div>' : ''}
      ${!why && !M && !admTodo ? `<div class="qxu-act">
        ${otros.length ? `<select class="qxu-in" id="qxuRol">${otros.map(([r, t]) => `<option value="${r}">${t}</option>`).join('')}</select><button type="button" class="qxu-b sm" data-act="sumar" title="Le da lo que ese rol tiene y su rol no">Sumar permisos del rol</button>` : ''}
        <button type="button" class="qxu-b sm" data-act="copiar">Copiar de otro usuario</button>
        <button type="button" class="qxu-b sm" data-act="reset" ${ex.length || qu.length ? '' : 'disabled'}>Restablecer a su rol</button>
        <span class="qxu-sp"></span>${d.dirty ? '<span class="qxu-pill warn">Sin guardar</span><button type="button" class="qxu-b sm" data-act="descartar">Descartar</button>' : ''}
        <button type="button" class="qxu-b pri" data-act="guardar" ${d.dirty ? '' : 'disabled'}>Guardar</button></div>` : ''}
      ${admTodo ? '' : gruposDe(p).map((G) => `<div class="qxu-g"><div class="qxu-gt">${esc(G[1])}</div>${G[2].map(([k, t, desc]) => {
        const has = !M && typeof d.aj[k] === 'boolean', eff = M ? true : role ? efectivo(d, role, k) : false;
        const tag = M || !role ? '' : !has ? '<span class="qxu-tag">del rol</span>' : d.aj[k] ? '<span class="qxu-tag ex">extra</span>' : '<span class="qxu-tag no">quitado</span>';
        const dt = has && d.aj[k] ? `<label class="qxu-ven">hasta <input class="qxu-in" type="date" data-ven="${k}" min="${hoy}" value="${esc(d.ven[k] || '')}" ${dis}></label><span class="qxu-mut">${d.ven[k] ? (d.ven[k] === hoy ? 'vence hoy' : 'temporal') : 'permanente'}</span>` : '';
        return `<div class="qxu-pr ${has ? (d.aj[k] ? 'is-ex' : 'is-no') : ''}"><label class="qxu-sw" title="${esc(t)}"><input type="checkbox" data-k="${k}" ${eff ? 'checked' : ''} ${dis}><span></span></label>
          <div><b>${esc(t)}</b> ${tag}${desc ? `<div class="qxu-mut">${esc(desc)}</div>` : ''}</div><div class="qxu-dt">${dt}</div></div>`;
      }).join('')}</div>`).join('')}
      <div class="qxu-help">Se guarda en la cuenta de la persona y le aplica en menos de un minuto, sin volver a entrar. Cada programa tiene sus propios permisos. Un permiso <b>extra</b> puede tener fecha «hasta»: vale hasta que termina ese día y al vencer vuelve solo a lo de su rol. Lo que da cada rol se ajusta en «Permisos por rol» (solo el 👑 Admin master).${p !== 'surtido' ? ' Los apartados «Configuración» y «Acciones sensibles» son los mismos permisos en Manager y en Mobile.' : ''}</div>`;
  }
  async function sueltaBorrador() {
    const d = st.draft, r = st.rdraft;
    if (!(d && d.dirty) && !(r && r.dirty)) return true;
    const ok = await confirmar('Cambios sin guardar', `<p>Hay cambios sin guardar en ${d && d.dirty ? `los permisos de <b>${esc((st.accs.find((x) => x.usuario === d.usuario) || {}).nombre || d.usuario)}</b>` : `los <b>permisos por rol</b>`}. ¿Descartarlos?</p>`, 'Descartar cambios', 'dan');
    if (ok) { st.draft = null; st.rdraft = null; }
    return ok;
  }
  async function guardarFicha() {
    const d = st.draft; if (!d || !d.dirty) return true;
    const p = d.prog, r = raiz();
    try {
      const acc = await QA().getAccount(r, d.usuario); if (!acc) throw new Error('No se encontró la cuenta ' + d.usuario);
      const w = porQueNo(acc, p); if (w) throw new Error(w);
      const role = rolDe(acc, p); if (!role) throw new Error(`${d.usuario} ya no tiene acceso a ${PN[p]}`);
      const n = QP().ajNorm(acc.ajustes), aj = {}, ven = {};
      Object.keys(d.aj).forEach((k) => { if (d.aj[k] === roleCan(p, role, k)) return; aj[k] = d.aj[k]; if (d.aj[k] && QP().okDate(d.ven[k])) ven[k] = d.ven[k]; });
      n[p] = aj; n.vence[p] = ven;
      acc.ajustes = n; acc.ajustes_cambio = { por: por(), fecha: new Date().toISOString(), programa: p };
      await QA().saveAccount(r, acc);
      const i = st.accs.findIndex((x) => x.usuario === acc.usuario); if (i >= 0) st.accs[i] = acc;
      st.draft = null;
      toast(`Permisos de ${acc.nombre || acc.usuario} guardados en ${PN[p]}. Le aplican en menos de un minuto.`, 'ok'); avisa('ajustes');
      return true;
    } catch (e) { toast(e.message, 'err'); return false; }
  }
  function bindPpu() {
    const H = HOST, a = st.accs.find((x) => x.usuario === st.sel);
    const q = H.querySelector('#qxuQ'); if (q) q.oninput = () => { st.q = q.value; const t = st.q.trim().toLowerCase(); H.querySelectorAll('[data-u]').forEach((b) => { b.hidden = !!t && !b.textContent.toLowerCase().includes(t); }); };
    H.querySelectorAll('[data-u]').forEach((b) => (b.onclick = async () => { if (b.dataset.u === st.sel || !(await sueltaBorrador())) return; st.sel = b.dataset.u; st.draft = null; st.prog = ''; draw(); }));
    if (!a) return;
    const p = st.prog, role = rolDe(a, p), d = st.draft;
    H.querySelectorAll('[data-pp]').forEach((b) => (b.onclick = async () => { if (b.dataset.pp === st.prog || !(await sueltaBorrador())) return; st.prog = b.dataset.pp; st.draft = null; draw(); }));
    H.querySelectorAll('[data-k]').forEach((i) => (i.onchange = () => { pon(d, role, i.dataset.k, i.checked); draw(); }));
    H.querySelectorAll('[data-ven]').forEach((i) => (i.onchange = () => {
      const k = i.dataset.ven, v = i.value;
      if (v && v < QP().hoy()) { toast('La fecha «hasta» no puede ser anterior a hoy.', 'warn'); i.value = d.ven[k] || ''; return; }
      if (QP().okDate(v)) d.ven[k] = v; else delete d.ven[k];
      d.dirty = true; draw();
    }));
    const on = (n, fn) => { const b = H.querySelector(`[data-act=${n}]`); if (b) b.onclick = fn; };
    on('sumar', () => {
      const R = H.querySelector('#qxuRol').value; let n = 0;
      clavesDe(p).forEach((k) => { if (roleCan(p, R, k) && !roleCan(p, role, k) && !efectivo(d, role, k)) { pon(d, role, k, true); n++; } });
      toast(n ? `Se sumaron ${pl(n, 'permiso', 'permisos')} de ${rolTxt(p, R)}. Revisa y presiona Guardar.` : `Ya tiene todo lo que da ${rolTxt(p, R)}.`, n ? 'info' : 'warn');
      draw();
    });
    on('copiar', async () => {
      const otros = st.accs.filter((x) => x.usuario !== a.usuario && !esMon(x) && activa(x) && (isM(x) || rolDe(x, p)));
      if (!otros.length) return toast(`No hay otro usuario con acceso a ${PN[p]}.`, 'warn');
      const src = await ventana(`Copiar permisos a ${esc(a.nombre || a.usuario)}`, `<p>${esc(a.nombre || a.usuario)} tendrá en <b>${PN[p]}</b> los mismos permisos que el usuario que elijas (incluidas las fechas de los temporales). Su rol no cambia.</p>
        <label class="qxu-lbl">Copiar de<select class="qxu-in" id="qxuSrc">${otros.map((x) => `<option value="${esc(x.usuario)}">${esc(x.nombre || x.usuario)} · ${esc(x.usuario)} · ${esc(rolTxt(p, rolDe(x, p)))}</option>`).join('')}</select></label>`,
        [{ t: 'Cancelar', v: null }, { t: 'Copiar', cls: 'pri', fn: (el) => el.querySelector('#qxuSrc').value }]);
      const o = src && st.accs.find((x) => x.usuario === src); if (!o) return;
      const oR = rolDe(o, p), oN = QP().ajNorm(o.ajustes), oAdm = isM(o) || (p === 'surtido' && esAdmRol(p, oR));
      clavesDe(p).forEach((k) => {
        pon(d, role, k, oAdm ? true : typeof oN[p][k] === 'boolean' ? oN[p][k] : roleCan(p, oR, k));
        if (d.aj[k] === true) { if (oN.vence[p][k]) d.ven[k] = oN.vence[p][k]; else delete d.ven[k]; }
      });
      d.dirty = true; toast(`Permisos copiados de ${o.nombre || o.usuario}. Revisa y presiona Guardar.`, 'info'); draw();
    });
    on('reset', async () => {
      if (!(await confirmar('Restablecer a su rol', `<p>¿Quitar todos los permisos personales de <b>${esc(a.nombre || a.usuario)}</b> en ${PN[p]}? Tendrá exactamente lo que da su rol. Se aplica al presionar Guardar.</p>`, 'Restablecer'))) return;
      d.aj = {}; d.ven = {}; d.dirty = true; draw();
    });
    on('descartar', () => { st.draft = null; draw(); });
    on('guardar', async () => { await guardarFicha(); draw(); });
  }

  /* ===== Permisos por rol ===== */
  function rolBorrador(p) {
    const key = p === 'surtido' ? 'surtido' : 'mm';
    if (st.rdraft && st.rdraft.key === key) return st.rdraft;
    st.rdraft = { key, m: key === 'mm' ? QP().norm(permsMM()) : Object.fromEntries(QP().SUR.ROLES.filter(([r]) => r !== 'administrador').map(([r]) => [r, QP().SUR.rol(permsSur(), r)])), dirty: false };
    return st.rdraft;
  }
  function secRol() {
    const p = st.rprog, mst = isM(yo()) && !ro(), d = rolBorrador(p), dis = mst ? '' : 'disabled';
    const head = `<div class="qxu-row"><h4>Permisos por rol · ${PN[p]}</h4><span class="qxu-sp"></span>${tabsProg(p, 'data-rp2', PROGS)}</div>
      <div class="qxu-note ${mst ? '' : 'warn'}">${mst ? 'Tú, como 👑 Admin master, otorgas o quitas permisos a cada rol.' : 'Solo lectura · los permisos por rol solo los cambia el 👑 Admin master.'} Un permiso no cambia el puesto. Para una sola persona usa «Permisos por usuario».${p !== 'surtido' ? ' Manager y Mobile comparten la tabla de roles: «Configuración» y «Acciones sensibles» aplican en los dos.' : ''}</div>`;
    let tabla;
    if (p === 'surtido') {
      const R = QP().SUR.ROLES.filter(([r]) => r !== 'administrador');
      tabla = `<table class="qxu-t qxu-rt"><thead><tr><th>Permiso</th><th class="c">Admin master</th><th class="c">Administrador</th>${R.map(([, t]) => `<th class="c">${t}</th>`).join('')}</tr></thead><tbody>
        ${QP().SUR.GROUPS.map(([, gt, L]) => `<tr class="qxu-gr"><td colspan="${R.length + 3}">${gt}</td></tr>` + L.map(([k, t]) => `<tr><td>${esc(t)}</td><td class="c">✓</td><td class="c">✓</td>${R.map(([r]) => `<td class="c"><input type="checkbox" data-rk="${r}|${k}" ${d.m[r].includes(k) ? 'checked' : ''} ${dis}></td>`).join('')}</tr>`).join('')).join('')}</tbody></table>`;
    } else {
      const R = QP().ROLES;
      tabla = `<table class="qxu-t qxu-rt"><thead><tr><th>Permiso</th>${R.map(([, t]) => `<th class="c">${t}</th>`).join('')}</tr></thead><tbody>
        ${gruposDe(p).map(([, gt, L]) => `<tr class="qxu-gr"><td colspan="${R.length + 1}">${gt}</td></tr>` + L.map(([k, t, desc]) => `<tr><td><b>${esc(t)}</b><div class="qxu-mut">${esc(desc)}</div></td>${R.map(([r]) => `<td class="c"><input type="checkbox" data-rk="${r}|${k}" ${d.m[r][k] ? 'checked' : ''} ${dis}></td>`).join('')}</tr>`).join('')).join('')}</tbody></table>`;
    }
    const pie = mst ? `<div class="qxu-act" style="margin-top:10px">${d.dirty ? '<span class="qxu-pill warn">Sin guardar</span><button type="button" class="qxu-b sm" data-act="rdesc">Descartar</button>' : ''}<button type="button" class="qxu-b sm" data-act="rfab">Restablecer valores de fábrica</button><span class="qxu-sp"></span><button type="button" class="qxu-b pri" data-act="rsave" ${d.dirty ? '' : 'disabled'}>Guardar permisos por rol</button></div>` : '';
    const upd = st.pr.actualizado ? `<div class="qxu-mut" style="margin-top:6px">Última actualización ${new Date(st.pr.actualizado).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' })}${st.pr.por ? ' por ' + esc(st.pr.por) : ''} · usuarios/permisos_rol.json</div>` : '';
    return `<div class="qxu-card">${head}<div class="qxu-tw">${tabla}</div>${pie}${upd}</div>`;
  }
  function bindRol() {
    const H = HOST;
    H.querySelectorAll('[data-rp2]').forEach((b) => (b.onclick = async () => {
      const np = b.dataset.rp2; if (np === st.rprog) return;
      const mismo = np !== 'surtido' && st.rprog !== 'surtido'; // Manager y Mobile: misma tabla
      if (!mismo && !(await sueltaBorrador())) return;
      if (!mismo) st.rdraft = null; st.rprog = np; draw();
    }));
    const d = st.rdraft;
    H.querySelectorAll('[data-rk]').forEach((i) => (i.onchange = () => {
      const [r, k] = i.dataset.rk.split('|');
      if (d.key === 'mm') d.m[r][k] = i.checked; else d.m[r] = i.checked ? [...new Set([...d.m[r], k])] : d.m[r].filter((x) => x !== k);
      d.dirty = true; draw();
    }));
    const on = (n, fn) => { const b = H.querySelector(`[data-act=${n}]`); if (b) b.onclick = fn; };
    on('rdesc', () => { st.rdraft = null; draw(); });
    on('rfab', async () => {
      if (!(await confirmar('Valores de fábrica', `<p>¿Regresar los permisos de cada rol de <b>${d.key === 'mm' ? 'Manager y Mobile' : 'Supply'}</b> a los valores de fábrica? Se aplica al presionar Guardar.</p>`, 'Restablecer'))) return;
      d.m = d.key === 'mm' ? QP().norm({}) : JSON.parse(JSON.stringify(QP().SUR.DEF)); d.dirty = true; draw();
    });
    on('rsave', async () => {
      try {
        if (!isM(yo())) throw new Error('Solo el 👑 Admin master cambia los permisos por rol.');
        st.pr = await QA().guardarPermisosRol(raiz(), { [d.key]: d.m }, por());
        st.rdraft = null; toast(`Permisos por rol de ${d.key === 'mm' ? 'Manager y Mobile' : 'Supply'} guardados. Aplican en todos los equipos.`, 'ok'); draw(); avisa('roles');
      } catch (e) { toast(e.message, 'err'); }
    });
  }

  /* ===== Supervisores ===== */
  function secSup() {
    const L = st.accs.filter((a) => QA().esSupervisor(a)).sort((a, b) => String(a.nombre || a.usuario).localeCompare(String(b.nombre || b.usuario), 'es'));
    return `<div class="qxu-card"><h4>Supervisores de QORVEX <span class="qxu-n k">${L.length}</span></h4>
      <div class="qxu-note">Una sola lista para los tres programas: el 👑 Admin master y quien tenga puesto <b>Supervisor</b> o <b>Administrador</b> en Manager, Mobile o Supply. Aparecen en Mobile (botón S), en Manager y en Supply (Encargado del turno y Supervisor de cierre). Para agregar o quitar a alguien, cambia su puesto en «Cuentas y solicitudes».</div>
      <table class="qxu-t"><thead><tr><th>Usuario</th><th>Nombre</th>${PROGS.map((p) => `<th class="c">${PN[p]}</th>`).join('')}</tr></thead><tbody>
      ${L.map((a) => `<tr><td class="qxu-mono"><b>${esc(a.usuario)}</b></td><td>${esc(a.nombre || '')}</td>${PROGS.map((p) => `<td class="c">${celdaRol(a, p)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="qxu-mut">Sin supervisores.</td></tr>'}
      </tbody></table></div>`;
  }

  /* ===== Montacarguistas ===== */
  const editaMon = () => !ro() && (O.montas && O.montas.editar ? O.montas.editar() : gestiona('surtido'));
  function secMon() {
    const L = st.accs.filter(esMon).sort((a, b) => (a.activo === false) - (b.activo === false) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
    const e = editaMon() ? '' : 'disabled';
    return `<div class="qxu-card"><h4>Montacarguistas <span class="qxu-n k">${L.filter((a) => a.activo !== false).length} activos</span></h4>
      <table class="qxu-t"><thead><tr><th>Número</th><th>Nombre</th><th>Estado</th><th></th></tr></thead><tbody>
      ${L.map((a) => `<tr class="${a.activo === false ? 'off' : ''}"><td class="qxu-mono"><b>${esc(a.usuario)}</b></td><td>${esc(a.nombre)}</td><td>${a.activo === false ? '<span class="qxu-pill bad">De baja</span>' : '<span class="qxu-pill ok">Activo</span>'}</td>
        <td class="qxu-nw"><button type="button" class="qxu-b sm" data-medit="${esc(a.usuario)}" ${e}>Editar</button> <button type="button" class="qxu-b sm" data-mact="${esc(a.usuario)}" ${e}>${a.activo === false ? 'Reactivar' : 'Dar de baja'}</button></td></tr>`).join('') || '<tr><td colspan="4" class="qxu-mut">Sin montacarguistas.</td></tr>'}
      </tbody></table>
      <div class="qxu-row" style="margin-top:10px"><input class="qxu-in" id="qxuMn" placeholder="Núm. de empleado" maxlength="15" style="width:150px" ${e}><input class="qxu-in" id="qxuMm" placeholder="Nombre del montacarguista" maxlength="60" ${e}><button type="button" class="qxu-b pri" data-act="malta" ${e}>Dar de alta</button></div>
      <div class="qxu-help">Los montacarguistas no tienen contraseña ni acceso al sistema: solo se les asignan tickets en Supply. Se guardan en las cuentas QORVEX con su número de empleado (si lo dejas vacío se usa el siguiente M001, M002…). Dar de baja no borra su historial y se puede reactivar.${e ? ' Los dan de alta el 👑 Admin master, un Administrador de Supply o quien tenga el permiso «Alta y baja de montacarguistas» en Supply.' : ''}</div></div>`;
  }
  function bindMon() {
    const H = HOST, r = raiz();
    const nombreUsado = (n, salvo) => st.accs.find((a) => esMon(a) && a.usuario !== salvo && String(a.nombre).toLowerCase() === n.toLowerCase());
    const alta = H.querySelector('[data-act=malta]'); if (alta) alta.onclick = async () => {
      try {
        if (!editaMon()) throw new Error('Sin permiso para dar de alta montacarguistas.');
        const nom = H.querySelector('#qxuMm').value.trim().replace(/\s+/g, ' '); if (!nom) throw new Error('Escribe el nombre del montacarguista.');
        const ig = nombreUsado(nom); if (ig) throw new Error(ig.activo === false ? 'Ya existe un montacarguista con ese nombre, dado de baja: usa «Reactivar».' : 'Ya existe un montacarguista con ese nombre.');
        const num = QA().normUser(H.querySelector('#qxuMn').value) || await QA().siguienteMonta(r);
        const c = await QA().guardarMontacarguista(r, { numero: num, nombre: nom, activo: true });
        toast(`${c.nombre} dado de alta con el número ${c.usuario}.`, 'ok'); await cargar(); draw(); avisa('montas', { alta: c });
      } catch (e) { toast(e.message, 'err'); }
    };
    H.querySelectorAll('[data-mact]').forEach((b) => (b.onclick = async () => {
      try {
        const a = st.accs.find((x) => x.usuario === b.dataset.mact); if (!a) return;
        const c = await QA().guardarMontacarguista(r, { numero: a.usuario, antes: a.usuario, nombre: a.nombre, activo: a.activo === false });
        toast(`${c.nombre} ${c.activo ? 'reactivado' : 'dado de baja'}.`, 'ok'); await cargar(); draw(); avisa('montas', { estado: c });
      } catch (e) { toast(e.message, 'err'); }
    }));
    H.querySelectorAll('[data-medit]').forEach((b) => (b.onclick = async () => {
      const a = st.accs.find((x) => x.usuario === b.dataset.medit); if (!a) return;
      await ventana('Montacarguista', `<label class="qxu-lbl">Número de empleado<input class="qxu-in" id="qxuEn" maxlength="15" value="${esc(a.usuario)}"></label><label class="qxu-lbl">Nombre<input class="qxu-in" id="qxuEm" maxlength="60" value="${esc(a.nombre)}"></label>
        <div class="qxu-help">Si cambias el nombre, en Supply los tickets abiertos pasan al nombre nuevo; el historial conserva el que tenían.</div>`,
      [{ t: 'Cancelar', v: null }, { t: 'Guardar', cls: 'pri', fn: async (el) => {
        const num = QA().normUser(el.querySelector('#qxuEn').value), nom = el.querySelector('#qxuEm').value.trim().replace(/\s+/g, ' ');
        if (!nom) throw new Error('Escribe el nombre.');
        if (nombreUsado(nom, a.usuario)) throw new Error('Ya hay otro montacarguista con ese nombre.');
        const c = await QA().guardarMontacarguista(r, { numero: num, antes: a.usuario, nombre: nom, activo: a.activo !== false });
        toast('Montacarguista guardado.', 'ok'); await cargar(); draw(); avisa('montas', { cambio: { antes: a.usuario, nombreAntes: a.nombre, despues: c.usuario, nombre: c.nombre } }); return true;
      } }]);
    }));
  }

  /* ---------- API ---------- */
  /** opciones:
   *  programa: 'motor' | 'mobile' | 'surtido' (el programa que lo muestra)
   *  raiz(): carpeta raíz QORVEX · yo(): usuario con sesión · soloLectura(): true en modo consulta
   *  permUsuarios(p): true si el programa le da a esta persona el permiso de usuarios en p (opcional)
   *  permsMM() / permsSur(): permisos por rol del programa si aún no hay usuarios/permisos_rol.json (opcional)
   *  montas: { editar() } (opcional) · toast(msg, tipo) · alCambiar(que, datos) · seccion: sección inicial */
  async function montar(host, opciones) {
    O = opciones || {}; HOST = host;
    if (O.seccion && SECS.some((s) => s[0] === O.seccion)) st.sec = O.seccion;
    if (!st.prog) st.prog = '';
    if (O.programa === 'surtido') st.rprog = 'surtido'; else if (st.rprog === 'surtido' && !st.rdraft) st.rprog = O.programa || 'motor';
    host.innerHTML = '<div class="qxu"><div class="qxu-mut">Cargando usuarios de OneDrive/QORVEX/usuarios…</div></div>';
    await cargar(); if (HOST === host) draw();
  }
  const pendiente = () => (st.draft && st.draft.dirty ? 'permisos de ' + ((st.accs.find((x) => x.usuario === st.draft.usuario) || {}).nombre || st.draft.usuario) : st.rdraft && st.rdraft.dirty ? 'permisos por rol' : '');
  const descartar = () => { st.draft = null; st.rdraft = null; };
  window.QXUsuariosUI = { montar, pendiente, descartar, guardarFicha, sueltaBorrador, recargar: async () => { await cargar(); draw(); } };

  /* =====================================================================
     Pestañas «Configuración de: Manager | Mobile | Surtido» (en CONFIG de cada programa)
     - El 👑 Admin master ve las tres; un Administrador solo las de los programas donde es Administrador.
     - La del programa actual es su configuración; las otras abren ese programa en su Configuración
       (con la sesión compartida no pide contraseña). Si ya está abierto, esa ventana pasa a su Configuración.
     ===================================================================== */
  const CT = { motor: ['Manager', 'QORVEX_MANAGER', 'QORVEX_MOTOR'], mobile: ['Mobile', 'QORVEX_MOBILE', 'QORVEX_MOBILE'], surtido: ['Supply', 'QORVEX_SUPPLY', 'QORVEX_SURTIDO'] };
  const IR = 'qx_ir_cfg';
  /** Programas cuya configuración ve la cuenta */
  const progsConfig = (acc, actual) => PROGS.filter((p) => p === actual || (acc && activa(acc) && (isM(acc) || esAdmRol(p, rolDe(acc, p)))));
  async function tabsConfig(host, o) {
    if (!host || !QA()) return;
    let acc = null; try { acc = o.raiz && o.raiz() ? await QA().getAccount(o.raiz(), o.yo()) : null; } catch (e) { acc = null; }
    const vis = progsConfig(acc, o.programa);
    if (vis.length < 2) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="qxct" role="tablist"><span class="qxct-l">Configuración de</span>${vis.map((p) => `<button type="button" role="tab" class="qxu-b ${p === o.programa ? 'on' : ''}" aria-selected="${p === o.programa}" data-ct="${p}" title="${p === o.programa ? 'Estás en la configuración de QORVEX ' + CT[p][0] : 'Abrir QORVEX ' + CT[p][0] + ' en su Configuración'}">${CT[p][0]}${p === o.programa ? '' : ' <span aria-hidden="true">↗</span>'}</button>`).join('')}</div>`;
    host.querySelectorAll('[data-ct]').forEach((b) => (b.onclick = () => { if (b.dataset.ct !== o.programa) abrirConfig(b.dataset.ct, o.toast); }));
  }
  /** Abre el programa p en su Configuración (o, si ya está abierto, le pide que pase a ella) */
  function abrirConfig(p, avisar) {
    if (window.QorvexNative && QorvexNative.openApp) {
      QorvexNative.openApp(p);
      return;
    }
    const say = (m, t) => (avisar ? avisar(m, t) : alert(m));
    const K = 'qx_win_' + p, me = 'ct' + Math.random().toString(36).slice(2);
    let vivo = false;
    const on = (e) => { if (e.key !== K || !e.newValue) return; try { const m = JSON.parse(e.newValue); if (m && m.t === 'pong' && m.to === me) vivo = true; } catch (x) { /* nada */ } };
    window.addEventListener('storage', on);
    try {
      localStorage.setItem(IR, JSON.stringify({ app: p, t: Date.now() }));
      localStorage.setItem(K, JSON.stringify({ t: 'ping', from: me, n: Date.now() + Math.random() })); // una-ventana.js de la otra app contesta si está abierta
    } catch (e) { /* sin almacenamiento */ }
    setTimeout(() => {
      window.removeEventListener('storage', on);
      if (vivo) return say(`QORVEX ${CT[p][0]} ya estaba abierto: pasó a su Configuración (búscalo en la barra de tareas).`, 'info');
      if (location.protocol !== 'file:') return say(`Abre QORVEX ${CT[p][0]} desde su acceso directo y entra a CONFIG.`, 'warn');
      const url = new URL(`../${CT[p][1]}/index.html`, location.href).href;
      const w = window.open(url, CT[p][2] + '_' + Date.now().toString(36), 'popup=yes,width=' + Math.min(screen.availWidth, 1600) + ',height=' + Math.min(screen.availHeight - 40, 950));
      if (w) { try { w.focus(); } catch (e) { /* nada */ } } else say('El navegador bloqueó la ventana nueva. Permite las ventanas emergentes de QORVEX o ábrelo desde su acceso directo.', 'warn');
    }, 700);
  }
  /** En cada programa: cuando otro pide «abre tu Configuración», va a ella en cuanto haya sesión (hasta 2 minutos).
      o: { programa, listo(): true con sesión y pantalla lista, ir(): abre su Configuración } */
  function escucharConfig(o) {
    const toma = () => {
      let r = null; try { r = JSON.parse(localStorage.getItem(IR) || 'null'); } catch (e) { r = null; }
      if (!r || r.app !== o.programa || Date.now() - (+r.t || 0) > 120000) return true; // nada que hacer
      if (!o.listo()) return false;
      try { localStorage.removeItem(IR); } catch (e) { /* nada */ }
      try { o.ir(); } catch (e) { console.warn('abrir Configuración', e); }
      try { window.focus(); } catch (e) { /* nada */ }
      return true;
    };
    const espera = () => { const t0 = Date.now(), iv = setInterval(() => { if (toma() || Date.now() - t0 > 120000) clearInterval(iv); }, 1000); };
    window.addEventListener('storage', (e) => { if (e.key === IR && e.newValue && !toma()) espera(); });
    if (!toma()) espera();
  }
  window.QXConfigTabs = { montar: tabsConfig, abrir: abrirConfig, escuchar: escucharConfig, programas: progsConfig };

  /* ---------- Estilos (propios: se ven igual en los tres programas, tema claro u oscuro) ---------- */
  if (!document.getElementById('qxuCss')) {
    const css = document.createElement('style'); css.id = 'qxuCss';
    css.textContent = `.qxu{font-size:14px;line-height:1.4}.qxu *{box-sizing:border-box}
    .qxu-secs,.qxu-tabs,.qxu-row,.qxu-act{display:flex;gap:6px;flex-wrap:wrap;align-items:center}.qxu-secs{padding:4px;border:1px solid rgba(127,127,127,.28);border-radius:12px;margin-bottom:12px}
    .qxu-sp{flex:1}.qxu-b{font:inherit;font-weight:600;color:inherit;background:rgba(127,127,127,.1);border:1px solid rgba(127,127,127,.32);border-radius:9px;padding:7px 12px;cursor:pointer;white-space:nowrap}
    .qxu-b:hover:not(:disabled){border-color:#079CFB}.qxu-b:disabled{opacity:.45;cursor:not-allowed}.qxu-b.sm{padding:4px 9px;font-size:12.5px}
    .qxu-b.on,.qxu-b.pri{background:linear-gradient(135deg,#0060DE,#079CFB);color:#fff;border-color:transparent}.qxu-b.on{box-shadow:0 4px 12px rgba(0,96,222,.3)}
    .qxu-b.dan{background:rgba(239,68,68,.14);border-color:rgba(239,68,68,.5)}
    .qxu-n{display:inline-block;min-width:20px;padding:0 6px;border-radius:99px;background:#F59E0B;color:#111;font-size:11.5px;font-weight:800;text-align:center}.qxu-n.k{background:rgba(127,127,127,.25);color:inherit}
    .qxu-card{border:1px solid rgba(127,127,127,.28);border-radius:12px;padding:12px 14px;margin-bottom:12px}.qxu-card h4{margin:0 0 8px;font-size:15px}
    .qxu-t{width:100%;border-collapse:collapse;font-size:13px}.qxu-t th,.qxu-t td{padding:6px 8px;border-bottom:1px solid rgba(127,127,127,.18);text-align:left;vertical-align:middle}
    .qxu-t th{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;opacity:.75}.qxu-t .c{text-align:center}.qxu-t tr.off td{opacity:.55}
    .qxu-tw{overflow:auto;max-height:64vh}.qxu-rt td.c{width:110px}.qxu-rt input{width:18px;height:18px;cursor:pointer}.qxu-rt input:disabled{cursor:not-allowed}
    .qxu-gr td{font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:11.5px;opacity:.85;padding-top:12px}
    .qxu-mono{font-family:ui-monospace,Consolas,monospace}.qxu-mut{opacity:.68;font-size:12px}.qxu-nw{white-space:nowrap}
    .qxu-pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:11.5px;font-weight:700;background:rgba(127,127,127,.18)}
    .qxu-pill.adm{background:rgba(7,156,251,.2);color:#079CFB}.qxu-pill.ok{background:rgba(34,197,94,.18);color:#22C55E}.qxu-pill.bad{background:rgba(239,68,68,.16);color:#EF4444}.qxu-pill.warn{background:rgba(245,158,11,.2);color:#D97706}
    .qxu-note{padding:8px 12px;border-radius:10px;background:rgba(7,156,251,.1);border:1px solid rgba(7,156,251,.3);margin:0 0 10px;font-size:13px}.qxu-note.warn{background:rgba(245,158,11,.12);border-color:rgba(245,158,11,.45)}
    .qxu-help{font-size:12.5px;opacity:.75;margin-top:8px}.qxu-lk{font-size:11px}
    .qxu-in{font:inherit;color:inherit;background:rgba(127,127,127,.08);border:1px solid rgba(127,127,127,.35);border-radius:8px;padding:6px 9px;min-width:0}.qxu-in:focus{outline:2px solid #079CFB;outline-offset:0}
    .qxu-in option{color:#111;background:#fff}.qxu-in:disabled{opacity:.55}
    .qxu-lbl{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;margin:8px 0}.qxu-chk{display:flex;gap:8px;align-items:center;margin:10px 0;font-size:13px}
    .qxu-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}@media(max-width:640px){.qxu-grid3{grid-template-columns:1fr}}
    .qxu-pu{display:grid;grid-template-columns:minmax(220px,290px) 1fr;gap:16px;align-items:start}@media(max-width:900px){.qxu-pu{grid-template-columns:1fr}}
    .qxu-pl>.qxu-in{width:100%;margin-bottom:8px}.qxu-list{display:flex;flex-direction:column;gap:4px;max-height:62vh;overflow:auto}
    .qxu-u{display:flex;flex-direction:column;align-items:flex-start;gap:2px;text-align:left;font:inherit;color:inherit;background:transparent;border:1px solid rgba(127,127,127,.28);border-radius:10px;padding:8px 10px;cursor:pointer}
    .qxu-u[hidden]{display:none}.qxu-u:hover{border-color:#079CFB}.qxu-u.on{background:linear-gradient(135deg,rgba(0,96,222,.22),rgba(7,156,251,.12));border-color:#079CFB;box-shadow:inset 3px 0 0 #079CFB}
    .qxu-un{font-weight:700}.qxu-ur{font-size:11.5px;opacity:.75}.qxu-star{color:#F59E0B}.qxu-pf{min-width:0}
    .qxu-fh{display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap;padding-bottom:10px;border-bottom:1px solid rgba(127,127,127,.25);margin-bottom:10px}
    .qxu-fn{font-size:18px;font-weight:800}.qxu-sum{font-weight:700;color:#079CFB;margin:2px 0}.qxu-act{margin-bottom:12px}
    .qxu-g{margin-bottom:12px}.qxu-gt{font-weight:800;letter-spacing:.06em;text-transform:uppercase;font-size:12px;opacity:.85;margin:6px 0}
    .qxu-pr{display:grid;grid-template-columns:auto 1fr auto;gap:12px;align-items:center;padding:7px 10px;border-radius:10px;border:1px solid transparent}.qxu-pr:nth-child(odd){background:rgba(127,127,127,.06)}
    .qxu-pr.is-ex{border-color:rgba(34,197,94,.55)}.qxu-pr.is-no{border-color:rgba(239,68,68,.55)}.qxu-dt{display:flex;gap:8px;align-items:center;white-space:nowrap}.qxu-ven{display:flex;gap:6px;align-items:center;font-size:12px}
    .qxu-tag{display:inline-block;font-size:10.5px;font-weight:700;padding:1px 7px;border-radius:99px;background:rgba(127,127,127,.18);margin-left:4px}.qxu-tag.ex{background:rgba(34,197,94,.2);color:#22C55E}.qxu-tag.no{background:rgba(239,68,68,.18);color:#EF4444}
    .qxu-sw{position:relative;display:inline-block;width:42px;height:24px;flex:none}.qxu-sw input{position:absolute;opacity:0;width:100%;height:100%;margin:0;cursor:pointer;z-index:1}
    .qxu-sw span{position:absolute;inset:0;border-radius:99px;background:rgba(127,127,127,.35);transition:background .15s}
    .qxu-sw span::after{content:"";position:absolute;top:3px;left:3px;width:18px;height:18px;border-radius:50%;background:#fff;transition:transform .15s;box-shadow:0 1px 3px rgba(0,0,0,.3)}
    .qxu-sw input:checked+span{background:linear-gradient(135deg,#0060DE,#079CFB)}.qxu-sw input:checked+span::after{transform:translateX(18px)}.qxu-sw input:disabled{cursor:not-allowed}.qxu-sw input:disabled+span{opacity:.5}
    .qxu-ov{position:fixed;inset:0;z-index:99990;background:rgba(2,8,23,.6);display:grid;place-items:center;padding:16px}
    .qxu-mod{width:min(640px,100%);max-height:92vh;overflow:auto;background:#0f172a;color:#e5e7eb;border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:18px 20px;box-shadow:0 20px 60px rgba(0,0,0,.5);font-size:14px}
    .qxct{display:flex;gap:6px;flex-wrap:wrap;align-items:center;padding:4px 6px;border:1px solid rgba(127,127,127,.28);border-radius:12px;width:fit-content;max-width:100%;margin:0 0 12px;font-size:14px}
    .qxct-l{font-size:11.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;opacity:.7;padding:0 6px}
    .qxu-mod h3{margin:0 0 10px;font-size:17px}.qxu-mod .qxu-in{width:100%}.qxu-mf{display:flex;gap:8px;justify-content:flex-end;margin-top:14px}.qxu-err{color:#EF4444;font-size:13px;font-weight:600;min-height:1em;margin-top:6px}`;
    document.head.append(css);
  }
})();
