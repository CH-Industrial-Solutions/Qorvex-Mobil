/*! QORVEX MOBILE · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   mover.js — V 14.1
   1. CAMBIO DE CONTENEDOR (pestaña MOVER): pasa jobs de un contenedor/rack a otro
      (Validación o Secuencia). Se guarda en Movimientos_<equipo>_<aaaa-mm>.txt (solo se agregan
      líneas, con código de verificación). El Manager muestra el contenedor nuevo y el historial.
   2. ESTÁNDAR DE EMPAQUE (aviso en Validación): con el Std pack del componente
      (QORVEX › CONFIG › Etiquetas) avisa si el contenedor viene completo de una CIA o mezclado.
      Solo avisa: no detiene ni cambia la captura.
   ===================================================================== */
(function () {
  'use strict';
  const LABEL = /^[A-Z]{1,4}\d{3,4}$/;
  const nj = (v) => (window.QXnormJob ? QXnormJob(v) : String(v || '').trim().toUpperCase());
  const same = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase();
  const moves = () => (window.QX && QX.moves) || [];

  /** Contenedor actual de una captura (aplica los cambios de contenedor en orden) */
  function curCont(type, comp, job, cont) {
    let c = String(cont || '').toUpperCase();
    moves().forEach((m) => { if (m.type === type && same(m.comp, comp) && nj(m.job) === nj(job) && m.from === c) c = m.to; });
    return c;
  }
  /** Jobs que hoy están en un contenedor (capturas de esta tableta y de las demás, con los cambios aplicados) */
  function jobsIn(type, comp, cont) {
    const C = String(cont || '').toUpperCase(), seen = new Map();
    [...(S.recs || []), ...((window.QX && QX.others) || [])].forEach((r) => {
      if (r.del || (r.type || 'validacion') !== type || !same(r.comp, comp)) return;
      if (curCont(type, comp, r.job, r.cont) === C) seen.set(nj(r.job), r.job);
    });
    return [...seen.values()];
  }
  const ciaInfo = (job) => (window.QXayuda ? QXayuda.ciaOf(job) : null);
  const ciaLbl = (ci) => (!ci ? 'sin Plan' : ci.nf ? 'sin Plan' : ci.n || ci.c);
  const ciaChip = (job) => { const ci = ciaInfo(job); return ci && !ci.nf ? `<span class="mv-cia" style="background:${esc(ci.k)}">${esc(ci.n ? `${ci.n} · ${ci.c}` : ci.c)}</span>` : '<span class="mv-cia nf">sin Plan</span>'; };

  /* ---------- Pantalla MOVER ---------- */
  const st = { type: 'validacion', comp: COMPS[0], from: '', to: '', pick: new Set() };
  window.renderMove = function renderMove() {
    const m = $('#main'); if (!m) return;
    const list = st.from ? jobsIn(st.type, st.comp, st.from) : [];
    const groups = {}; list.forEach((j) => { const l = ciaLbl(ciaInfo(j)); (groups[l] = groups[l] || []).push(j); });
    const gk = Object.keys(groups);
    m.innerHTML = `
      <div class="page-title"><h1>Cambio de contenedor</h1><div class="sub">Pasa jobs de un contenedor o rack a otro. El destino debe llevar etiqueta QORVEX (imprímela antes en ETIQUETAS). Queda registrado quién y cuándo.</div></div>
      <div class="panel mv">
        <div class="mv-row">
          <div class="field"><label>Tipo de captura</label><div class="mv-seg" role="group"><button type="button" data-ty="validacion" class="${st.type === 'validacion' ? 'on' : ''}">Validación</button><button type="button" data-ty="secuencia" class="${st.type === 'secuencia' ? 'on' : ''}">Secuencia</button></div></div>
          <div class="field"><label for="mvComp">Componente</label><select class="input" id="mvComp">${COMPS.map((c) => `<option ${c === st.comp ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></div>
        </div>
        <div class="mv-row">
          <div class="field"><label for="mvFrom">1 · Contenedor origen</label><input class="input big scan" id="mvFrom" value="${esc(st.from)}" placeholder="Escanea la etiqueta origen" ${scanAttrs()}><div class="msg"></div></div>
          <div class="mv-arrow" aria-hidden="true">→</div>
          <div class="field"><label for="mvTo">2 · Contenedor destino</label><input class="input big scan" id="mvTo" value="${esc(st.to)}" placeholder="Escanea la etiqueta nueva" ${scanAttrs()}><div class="msg"></div></div>
        </div>
        ${st.from ? `<div class="mv-sum">${list.length ? `<b>${list.length}</b> job(s) en <b>${esc(st.from)}</b> · ${gk.map((g) => `${esc(g)}: <b>${groups[g].length}</b>`).join(' · ')}` : `No hay jobs de <b>${esc(st.comp)}</b> en <b>${esc(st.from)}</b> (${st.type === 'secuencia' ? 'Secuencia' : 'Validación'}).`}
          ${gk.length > 1 ? `<span class="mv-gsel">${gk.map((g) => `<button type="button" class="btn sm" data-g="${esc(g)}">Marcar los ${groups[g].length} de ${esc(g)}</button>`).join('')}</span>` : ''}</div>` : ''}
        <div class="field"><label for="mvJob">3 · Escanea cada job que se mueve (o tócalo en la lista)</label><input class="input scan" id="mvJob" placeholder="Escanear job" ${scanAttrs()} ${st.from && st.to ? '' : 'disabled'}><div class="msg"></div></div>
        <div class="mv-list">${list.map((j) => `<button type="button" class="mv-job ${st.pick.has(nj(j)) ? 'on' : ''}" data-j="${esc(j)}"><span class="mv-ck">${st.pick.has(nj(j)) ? '✓' : ''}</span><b>${esc(j)}</b>${ciaChip(j)}</button>`).join('')}</div>
        <div class="mv-foot"><button type="button" class="btn" id="mvClr">Limpiar</button><span class="spacer"></span><span class="muted" id="mvN">${st.pick.size} job(s) a mover</span>
          <button type="button" class="btn primary" id="mvGo" ${st.pick.size && st.to ? '' : 'disabled'}>Guardar cambio de contenedor</button></div>
      </div>
      ${histHTML()}`;
    $$('.mv-seg [data-ty]', m).forEach((b) => (b.onclick = () => { st.type = b.dataset.ty; st.pick.clear(); renderMove(); }));
    $('#mvComp', m).onchange = (e) => { st.comp = e.target.value; st.pick.clear(); renderMove(); };
    const fr = $('#mvFrom', m), to = $('#mvTo', m), jb = $('#mvJob', m);
    wireScan(fr, (i) => {
      const v = norm(i.value); if (!v) return;
      if (!LABEL.test(v)) { beep('err'); setMsg(i, `«${esc(v)}» no tiene formato de etiqueta QORVEX (ej. VAAA0001)`); i.select(); return; }
      { const lo = window.QXlabelOpErr && QXlabelOpErr(v, st.type); if (lo) { beep('err'); setMsg(i, lo); i.select(); return; } } // V 14.9
      st.from = v; st.pick.clear(); if (st.to === v) st.to = ''; beep('ok'); renderMove(); setTimeout(() => $('#mvTo') && $('#mvTo').focus(), 30);
    });
    wireScan(to, (i) => {
      const v = norm(i.value); if (!v) return;
      if (!LABEL.test(v)) { beep('err'); setMsg(i, `«${esc(v)}» no tiene formato de etiqueta QORVEX (ej. VAAA0001)`); i.select(); return; }
      { const lo = window.QXlabelOpErr && QXlabelOpErr(v, st.type); if (lo) { beep('err'); setMsg(i, lo); i.select(); return; } } // V 14.9
      if (v === st.from) { beep('err'); setMsg(i, 'El destino no puede ser el mismo contenedor origen'); i.select(); return; }
      st.to = v; beep('ok'); renderMove(); setTimeout(() => $('#mvJob') && $('#mvJob').focus(), 30);
    });
    wireScan(jb, (i) => {
      const v0 = norm(i.value); if (!v0) return;
      const v = (window.QXjobPC && QXjobPC(st.comp, v0)) || v0; // V 14.8: código de la PC de BCM / Llaves
      const hit = list.find((j) => nj(j) === nj(v));
      if (!hit) { beep('err'); setMsg(i, `El job ${esc(v)} no está en ${esc(st.from)} (${esc(st.comp)} · ${st.type === 'secuencia' ? 'Secuencia' : 'Validación'})`); i.select(); return; }
      if (LABEL.test(v)) { beep('err'); setMsg(i, 'Escaneaste una ETIQUETA en el campo del job'); i.select(); return; }
      st.pick.add(nj(hit)); beep('ok'); renderMove(); setTimeout(() => $('#mvJob') && $('#mvJob').focus(), 30);
    });
    $$('.mv-job', m).forEach((b) => (b.onclick = () => { const k = nj(b.dataset.j); if (st.pick.has(k)) st.pick.delete(k); else st.pick.add(k); renderMove(); }));
    $$('[data-g]', m).forEach((b) => (b.onclick = () => { (groups[b.dataset.g] || []).forEach((j) => st.pick.add(nj(j))); renderMove(); }));
    $('#mvClr', m).onclick = () => { st.from = ''; st.to = ''; st.pick.clear(); renderMove(); };
    $('#mvGo', m).onclick = save;
    if (!st.from) fr.focus(); else if (!st.to) to.focus(); else jb.focus();
  };

  async function save() {
    const jobs = jobsIn(st.type, st.comp, st.from).filter((j) => st.pick.has(nj(j)));
    if (!jobs.length || !st.to) return;
    const ok = await confirmBox('Cambio de contenedor', `<p>Pasar <b>${jobs.length}</b> job(s) de <b>${esc(st.comp)}</b> de <b>${esc(st.from)}</b> a <b>${esc(st.to)}</b> (${st.type === 'secuencia' ? 'Secuencia' : 'Validación'}).</p><p class="muted" style="font-size:13px">${jobs.map(esc).join(', ')}</p>`, 'Guardar cambio');
    if (!ok) return;
    try {
      const f = await QX.saveMoves(jobs.map((job) => ({ type: st.type, comp: st.comp, job, from: st.from, to: st.to })));
      beep('ok'); toast(`${jobs.length} job(s) pasaron a ${st.to} · ${f}`, 'ok', 5000);
      st.pick.clear(); st.from = ''; st.to = ''; renderMove();
    } catch (e) { beep('err'); toast(`No se guardó el cambio: ${e.message}`, 'err', 8000); }
  }
  function histHTML() {
    const L = moves().slice(-12).reverse();
    if (!L.length) return '';
    return `<div class="panel"><div class="sec-head"><h2>Últimos cambios de contenedor</h2></div><div class="tw"><table class="t"><thead><tr><th>Fecha</th><th>Tipo</th><th>Componente</th><th>Job</th><th>Origen</th><th>Destino</th><th>Quién</th></tr></thead><tbody>
      ${L.map((x) => `<tr><td>${esc(x.fecha)} ${esc(String(x.hora).slice(0, 5))}</td><td>${x.type === 'secuencia' ? 'Secuencia' : 'Validación'}</td><td>${esc(x.comp)}</td><td><b>${esc(x.job)}</b></td><td>${esc(x.from)}</td><td><b>${esc(x.to)}</b></td><td>${esc(x.emp)} · ${esc(x.dev)}</td></tr>`).join('')}</tbody></table></div></div>`;
  }

  /* ---------- Estándar de empaque (aviso en Validación) ---------- */
  function stdPack(comp) {
    const L = (window.QX && QX.cfg && QX.cfg.labels && QX.cfg.labels.comps) || [];
    const c = L.find((x) => String(x.n || '').trim().toLowerCase() === String(comp || '').trim().toLowerCase());
    return c ? (parseInt(c.sp, 10) || 0) : 0;
  }
  function spUpdate() {
    const box = document.getElementById('spBox'), head = document.querySelector('#main .jobs-head');
    if (typeof CAP === 'undefined' || !CAP || CAP.type !== 'validacion' || !head) { if (box) box.remove(); return; }
    const sp = stdPack(CAP.comp), cont = norm((document.getElementById('cont') || {}).value || '');
    const form = [...document.querySelectorAll('#main input.job')].map((i) => norm(i.value)).filter(Boolean);
    const saved = cont ? jobsIn('validacion', CAP.comp, cont) : [];
    const all = [...new Map([...saved, ...form].map((j) => [nj(j), j])).values()];
    let html = '';
    if (sp && all.length) {
      const g = {}; let nf = 0;
      all.forEach((j) => { const ci = ciaInfo(j); if (!ci || ci.nf) { nf++; return; } const l = ciaLbl(ci); g[l] = (g[l] || 0) + 1; });
      const ks = Object.keys(g).sort((a, b) => g[b] - g[a]), sinPlan = nf ? ` · ${nf} sin Plan` : '';
      if (ks.length === 1) html = `<div class="sp-box ${all.length >= sp ? 'ok' : 'info'}">${all.length}/${sp} · todo <b>${esc(ks[0])}</b>${sinPlan}${all.length >= sp ? ' → contenedor completo de una CIA: <b>no se separa, confirmar</b>' : ''}</div>`;
      else if (ks.length > 1) { const minor = ks.slice(1); html = `<div class="sp-box warn">${all.length}/${sp} · Mezclado: ${ks.map((k) => `${g[k]} <b>${esc(k)}</b>`).join(' · ')}${sinPlan} → separar ${minor.map((k) => `las ${g[k]} de <b>${esc(k)}</b>`).join(' y ')} (pestaña <b>MOVER</b>)</div>`; }
    }
    if (!html) { if (box) box.remove(); return; }
    if (box) { if (box.innerHTML !== html) box.innerHTML = html; return; }
    const d = document.createElement('div'); d.id = 'spBox'; d.innerHTML = html; head.after(d);
  }
  let T = null;
  const later = () => { clearTimeout(T); T = setTimeout(spUpdate, 300); };
  document.addEventListener('input', (e) => { if (e.target && e.target.matches && e.target.matches('#main input.job, #cont')) later(); }, true);
  document.addEventListener('focusout', (e) => { if (e.target && e.target.matches && e.target.matches('#main input.job, #cont')) later(); }, true);
  new MutationObserver((ml) => { if (ml.some((x) => x.target.id === 'main')) later(); }).observe(document.documentElement, { childList: true, subtree: true });

  const css = document.createElement('style');
  css.textContent = `.mv-row{display:flex;gap:16px;align-items:flex-end;flex-wrap:wrap}.mv-row .field{flex:1;min-width:220px}
  .mv-arrow{font-size:28px;font-weight:700;color:var(--v-acc,#1D4ED8);padding-bottom:18px}
  .mv-seg{display:inline-flex;padding:3px;border-radius:10px;background:var(--v-elev,#EEF3FA);border:1px solid var(--v-line,#DCE4F0)}
  .mv-seg button{min-height:42px;padding:0 18px;border:0;border-radius:8px;background:transparent;color:var(--v-tx2,#475569);font-weight:700;font-size:15px;cursor:pointer}
  .mv-seg button.on{background:var(--v-btn,#1D4ED8);color:var(--v-btn-ink,#fff)}
  .mv-sum{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:4px 0 12px;padding:10px 14px;border-radius:10px;background:var(--v-elev,#EEF3FA);font-size:14.5px}
  .mv-gsel{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto}
  .mv-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px;margin:6px 0 14px}
  .mv-job{display:flex;align-items:center;gap:8px;min-height:48px;padding:8px 12px;border-radius:10px;border:1px solid var(--v-line2,#CBD5E1);background:var(--v-panel,#fff);color:var(--v-tx,#0F172A);cursor:pointer;font:600 15px var(--v-mono,monospace);text-align:left}
  .mv-job.on{border:2px solid var(--v-acc,#1D4ED8);background:var(--v-acc-soft,#EFF6FF)}
  .mv-ck{width:20px;height:20px;border-radius:5px;border:1.5px solid var(--v-line2,#CBD5E1);display:grid;place-items:center;font-size:13px;color:var(--v-acc,#1D4ED8);flex:none}
  .mv-cia{margin-left:auto;padding:2px 8px;border-radius:99px;color:#fff;font:700 11.5px "Segoe UI",sans-serif}.mv-cia.nf{background:var(--v-warn-bg,#FFFBEB);color:var(--v-warn,#B45309)}
  .mv-foot{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.mv-foot .btn.primary{min-height:52px;padding:0 24px;font-size:16px}
  .sp-box{margin:2px 0 12px;padding:10px 14px;border-radius:10px;font-size:14.5px;border:1px solid transparent}
  .sp-box.ok{background:var(--v-ok-bg,#ECFDF5);color:var(--v-ok,#047857);border-color:var(--v-ok,#047857)}
  .sp-box.warn{background:var(--v-warn-bg,#FFFBEB);color:var(--v-warn,#B45309);border-color:var(--v-warn,#B45309)}
  .sp-box.info{background:var(--v-elev,#EEF3FA);color:var(--v-tx2,#475569)}`;
  document.head.append(css);
  window.QXmove = { curCont, jobsIn, stdPack, spUpdate };
})();
