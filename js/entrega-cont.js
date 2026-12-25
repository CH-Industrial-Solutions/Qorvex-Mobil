/*! QORVEX MOBILE · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   entrega-cont.js — V 14.6 · ENTREGA POR CONTENEDOR
   Se escanean varias etiquetas; cada una se valida al momento:
     activa = tiene jobs vigentes (Validación, Secuencia o Devolución, de
     cualquier componente, con los cambios de contenedor aplicados) y no
     está entregada (ni en Entregas.xlsx ni en QORVEX).
   Al guardar: Delivery\EntregaCont_<usuario>_<aaaa-mm>.txt (ver entcont.js).
   QORVEX Manager la muestra como ENTREGADO igual que Entregas.xlsx.
   ===================================================================== */
(function () {
  'use strict';
  const st = { list: [], com: '', last: '' };
  let IDX = null, SIG = '';
  const nj = (v) => (window.QXnormJob ? QXnormJob(v) : String(v || '').trim().toUpperCase());

  /** Qué hay hoy en cada contenedor (todas las capturas de la carpeta + lo de esta tableta sin enviar) */
  function idx() {
    const recs = S.recs || [], sig = `${recs.length}|${(window.QX && QX.last) || 0}|${((window.QX && QX.moves) || []).length}`;
    if (IDX && sig === SIG) return IDX;
    const items = [];
    recs.forEach((r) => {
      if (r.del) return;
      const t = r.type || 'validacion'; if (t === 'entrega') return;
      const cont = (t === 'validacion' || t === 'secuencia') && window.QXmove ? QXmove.curCont(t, r.comp, r.job, r.cont) : r.cont;
      items.push({ cont, comp: r.comp, job: nj(r.job) });
    });
    IDX = QXentc.index(items); SIG = sig;
    return IDX;
  }
  const xl = (id) => ((window.QX && QX.entxMap) || new Map()).get(id) || null;

  window.renderEntCont = function renderEntCont() {
    const m = $('#main'); if (!m) return;
    const tot = st.list.reduce((a, r) => a + r.jobs, 0);
    m.innerHTML = `
      <div class="qx-hub-bar"><button type="button" class="btn sm" id="ecBack">← Entregas</button><strong style="font-size:16px">Entrega por contenedor</strong></div>
      <div class="page-title"><h1>Entrega por contenedor</h1><div class="sub">Escanea las etiquetas que se entregan. Solo se aceptan etiquetas <b>activas</b>: con jobs capturados (de cualquier componente) y sin entregar. Queda registrado quién y cuándo.</div></div>
      <div class="panel ec">
        <div class="field"><label for="ecIn">1 · Escanea cada etiqueta de contenedor</label><input class="input big scan" id="ecIn" placeholder="Escanear etiqueta" ${scanAttrs()}><div class="msg"></div></div>
        ${st.last ? `<div class="ec-last">✓ ${esc(st.last)}</div>` : ''}
        <div class="tw ec-tw"><table class="t"><thead><tr><th style="width:44px">#</th><th>Contenedor</th><th>Componentes y jobs</th><th style="text-align:right">Jobs</th><th style="width:60px"></th></tr></thead><tbody>
          ${st.list.length ? st.list.map((r, i) => `<tr><td>${i + 1}</td><td><b class="mono">${esc(r.cont)}</b></td><td>${esc(r.detail)}</td><td style="text-align:right"><b>${r.jobs}</b></td><td><button type="button" class="btn sm" data-rm="${i}" aria-label="Quitar ${esc(r.cont)}">×</button></td></tr>`).join('')
            : '<tr><td colspan="5" class="muted" style="text-align:center;padding:16px">Aún no hay contenedores en esta entrega</td></tr>'}
        </tbody></table></div>
        <div class="field"><label for="ecCom">2 · Comentario (opcional)</label><input class="input" id="ecCom" maxlength="120" value="${esc(st.com)}" placeholder="Línea, quién recibe…"></div>
        <div class="mv-foot"><button type="button" class="btn" id="ecClr" ${st.list.length ? '' : 'disabled'}>Limpiar</button><span class="spacer"></span><span class="muted" id="ecN">${st.list.length} contenedor(es) · ${tot} job(s)</span>
          <button type="button" class="btn primary" id="ecGo" ${st.list.length ? '' : 'disabled'}>Guardar entrega</button></div>
      </div>
      ${histHTML()}`;
    const inp = $('#ecIn', m);
    wireScan(inp, (i) => {
      const v = norm(i.value); if (!v) return;
      let r;
      if (st.list.some((x) => x.cont === v)) r = { err: `${v} ya está en esta entrega` };
      else r = QXentc.check(v, idx(), xl);
      if (r.err) { beep('err'); setMsg(i, r.err); i.select(); return; }
      st.list.push(r); st.last = `${r.cont} · ${r.detail}`; beep('ok'); renderEntCont();
    });
    $('#ecCom', m).oninput = (e) => { st.com = e.target.value; };
    $$('[data-rm]', m).forEach((b) => (b.onclick = () => { st.list.splice(+b.dataset.rm, 1); st.last = ''; renderEntCont(); }));
    $('#ecClr', m).onclick = () => { st.list = []; st.last = ''; renderEntCont(); };
    $('#ecBack', m).onclick = () => { window.SCAN_VIEW = 'ents'; showTab('cap'); }; // V 14.9.12: regresa al submenú de Entregas
    $('#ecGo', m).onclick = save;
    $$('[data-cx]', m).forEach((b) => (b.onclick = () => cancelAsk(HIST[+b.dataset.cx])));
    setTimeout(() => inp.focus(), 30);
  };

  async function save() {
    if (!st.list.length) return;
    const tot = st.list.reduce((a, r) => a + r.jobs, 0);
    const ok = await confirmBox('Entrega por contenedor', `<p>Entregar <b>${st.list.length}</b> contenedor(es) con <b>${tot}</b> job(s).</p><p class="muted" style="font-size:13px">${st.list.map((r) => esc(r.cont)).join(', ')}</p>${st.com ? `<p>Comentario: <b>${esc(st.com)}</b></p>` : ''}`, 'Guardar entrega', false);
    if (!ok) return;
    try {
      if (!window.QX || !QX.dir) throw new Error('Conecta la carpeta Data Base para guardar la entrega.');
      const o = { mode: 'readwrite' };
      if ((await QX.dir.queryPermission(o)) !== 'granted' && (await QX.dir.requestPermission(o)) !== 'granted') throw new Error('Sin permiso de escritura en la carpeta.');
      // vuelve a revisar justo antes de guardar: otro equipo pudo entregar alguno
      await QXentc.read(QX.dir);
      const late = st.list.filter((r) => QXentc.check(r.cont, idx(), xl).err);
      if (late.length) { beep('err'); toast(`Ya se entregaron en otro equipo: ${late.map((r) => r.cont).join(', ')}. Se quitaron de la lista.`, 'warn', 8000); st.list = st.list.filter((r) => !late.includes(r)); renderEntCont(); return; }
      const now = Date.now();
      const f = await QXentc.save(QX.dir, ME.emp, st.list, { turno: shiftOf(now), emp: ME.emp, name: ME.name, sup: typeof supTxt === 'function' ? supTxt() : '', dev: QXfiles.device().label, src: 'Mobile', com: st.com });
      if (QX.entUnion) QX.entUnion();
      beep('save'); toast(`Entrega registrada: ${st.list.length} contenedor(es) · ${f}`, 'ok', 6000);
      st.list = []; st.com = ''; st.last = ''; renderEntCont();
    } catch (e) { beep('err'); toast(`No se guardó la entrega: ${e.message || e}`, 'err', 8000); }
  }

  /* ---------- V 14.6: cancelar una entrega (con motivo) ---------- */
  let HIST = [];
  const isSupMe = () => !!ME && (typeof qxCan === 'function' ? qxCan('a_entregar') : ((window.QXperm && QXperm.isSupRole(ME.role)) || (typeof isAdmin === 'function' && isAdmin()))); // V 14.9: permiso «Entregar contenedores»
  const estado = (x) => (x.canc ? `<span class="ec-st cx" title="${esc(x.canc.com)}">Cancelada · ${esc(x.canc.fecha)} ${esc(String(x.canc.hora).slice(0, 5))} · ${esc(x.canc.name || x.canc.emp)}</span><div class="ec-why">${esc(x.canc.com)}</div>`
    : QXentc.get(x.cont) === x ? '<span class="ec-st ok">Entregada</span>' : '<span class="ec-st">Se volvió a entregar</span>');
  function histHTML() {
    HIST = ((window.QXentc && QXentc.list) || []).slice(-15).reverse();
    if (!HIST.length) return '';
    return `<div class="panel"><div class="sec-head"><h2>Últimas entregas por contenedor</h2><span class="muted" style="font-size:13px">Puedes cancelar tus entregas del día; un supervisor, cualquiera</span></div><div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Contenedor</th><th>Componentes</th><th style="text-align:right">Jobs</th><th>Quién</th><th>Origen</th><th>Comentario</th><th>Estado</th><th></th></tr></thead><tbody>
      ${HIST.map((x, i) => `<tr><td>${esc(x.fecha)} ${esc(String(x.hora).slice(0, 5))}</td><td><b class="mono">${esc(x.cont)}</b></td><td>${esc(x.comps)}</td><td style="text-align:right">${x.jobs}</td><td>${esc(x.emp)} · ${esc(x.name)}</td><td>${esc(x.src)}${x.dev ? ` · ${esc(x.dev)}` : ''}</td><td>${esc(x.com)}</td><td>${estado(x)}</td>
        <td>${QXentc.canCancel(x, ME && ME.emp, isSupMe()).ok ? `<button type="button" class="btn sm danger" data-cx="${i}">Cancelar</button>` : ''}</td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function cancelAsk(d) {
    const can = QXentc.canCancel(d, ME.emp, isSupMe());
    if (!can.ok) { beep('err'); return toast(can.err, 'err', 6000); }
    modal({ title: `Cancelar entrega · ${esc(d.cont)}`, cls: 'danger', body: `<p>Entregada el <b>${esc(d.fecha)} ${esc(String(d.hora).slice(0, 5))}</b> por <b>${esc(d.name || d.emp)}</b> · ${esc(d.comps)} · ${d.jobs} job(s).</p>
        <p class="muted" style="font-size:13px">Al cancelarla, el contenedor vuelve a estar <b>activo</b> (sin entregar) en Mobile y en QORVEX. Queda registrado quién, cuándo y por qué.</p>
        <div class="field"><label for="cxWhy">Motivo de la cancelación (obligatorio)</label><input class="input" id="cxWhy" maxlength="120" placeholder="Ej. se escaneó por error, no salió a línea"><div class="msg"></div></div>`,
      onOpen: (bg) => setTimeout(() => $('#cxWhy', bg).focus(), 30),
      buttons: [{ t: 'Volver' }, { t: 'Cancelar entrega', cls: 'danger-solid', fn: async (bg) => {
        const inp = $('#cxWhy', bg), why = inp.value.trim();
        if (!why) { beep('err'); setMsg(inp, 'Escribe el motivo'); inp.focus(); return false; }
        try {
          if (!window.QX || !QX.dir) throw new Error('Conecta la carpeta Data Base para cancelar la entrega.');
          const o = { mode: 'readwrite' };
          if ((await QX.dir.queryPermission(o)) !== 'granted' && (await QX.dir.requestPermission(o)) !== 'granted') throw new Error('Sin permiso de escritura en la carpeta.');
          const f = await QXentc.cancel(QX.dir, ME.emp, d, { turno: shiftOf(Date.now()), emp: ME.emp, name: ME.name, sup: typeof supTxt === 'function' ? supTxt() : '', dev: QXfiles.device().label, src: 'Mobile', motivo: why });
          if (QX.entUnion) QX.entUnion(); IDX = null;
          beep('save'); toast(`Entrega de ${d.cont} cancelada · ${f}`, 'ok', 6000);
        } catch (e) { beep('err'); toast(`No se canceló: ${e.message || e}`, 'err', 8000); }
        renderEntCont();
      } }] });
  }

  const css = document.createElement('style');
  css.textContent = `.ec .field{max-width:720px}.ec-tw{margin:4px 0 14px}
  .ec-last{margin:2px 0 12px;padding:9px 14px;border-radius:10px;font-weight:700;font-size:14.5px;background:var(--v-ok-bg,#ECFDF5);color:var(--v-ok,#047857);border:1px solid var(--v-ok,#047857)}
  html[data-theme="dark"] .ec-last{background:rgba(47,191,113,.14);color:#5BE09A;border-color:rgba(91,224,154,.55)}
  .ec-st{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12.5px;font-weight:700;background:var(--v-elev,#EEF3FA);color:var(--v-tx2,#475569);white-space:nowrap}
  .ec-st.ok{background:#E3F5EC;color:#146C43}.ec-st.cx{background:#FDECEC;color:#B42318}.ec-why{font-size:12px;margin-top:3px;color:var(--v-tx2,#475569)}
  html[data-theme="dark"] .ec-st{background:rgba(255,255,255,.08);color:#C9D6EA}html[data-theme="dark"] .ec-st.ok{background:rgba(47,191,113,.16);color:#5BE09A}html[data-theme="dark"] .ec-st.cx{background:rgba(229,72,77,.18);color:#FF9A9E}html[data-theme="dark"] .ec-why{color:#A9B8CF!important}`;
  document.head.append(css);
})();
