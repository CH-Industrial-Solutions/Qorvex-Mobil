/*! QORVEX · © 2026 CH Industrial Solutions · Ing. Carlos Alberto Hernández Hernández · Todos los derechos reservados. Software propietario: prohibida su copia, modificación o distribución sin autorización por escrito. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   asn-mobile.js — Validación por Tareas ASN en QORVEX Mobile
   Flujo de 2 escaneos:
     1. Contenedor proveedor (verifica que pertenezca a la tarea y no se repita)
     2. ID Planta (relación 1 a 1 única en la tarea)
   Al dar Submit se migran los jobs válidos a Validation\Validacion_ASN-<EMP>_<AAAA-MM>.txt
   y los excedidos (Switch Ch > 1 / Switch Gde > 5) quedan como incidencias pendientes.
   Un solo validador toma la tarea a la vez (latido cada 60 s, expira a los 5 min).
   ===================================================================== */
(function () {
  'use strict';

  const ST = { tasks: [], filter: '', activeId: '', beatTimer: null, lastProv: '', loading: false };
  const workDir = () => (window.QX && (QX.dir || null)) || null;
  const canDup = () => (typeof qxCan === 'function' ? qxCan('a_asn_dup') : false);

  function stopBeat() {
    if (ST.beatTimer) { clearInterval(ST.beatTimer); ST.beatTimer = null; }
  }

  function startBeat(taskId) {
    stopBeat();
    ST.beatTimer = setInterval(async () => {
      const d = workDir();
      if (!d || !ME || ST.activeId !== taskId) { stopBeat(); return; }
      try {
        const res = await QXAsn.heartbeatClaim(d, taskId, ME);
        if (res && res.lost) {
          stopBeat();
          ST.activeId = '';
          toast('Otro supervisor liberó o tomó esta tarea.', 'warn', 6000);
          if (CAP && CAP.asnMode) render();
        }
      } catch (e) { console.warn('ASN heartbeat', e); }
    }, 60000);
  }

  async function releaseActive() {
    const tid = ST.activeId;
    stopBeat();
    ST.activeId = '';
    if (!tid) return;
    const d = workDir();
    if (!d || !ME) return;
    try { await QXAsn.releaseClaim(d, tid, ME); } catch (e) { console.warn('ASN release', e); }
  }

  async function loadTasks() {
    const d = workDir();
    if (!d || !window.QXAsn) { ST.tasks = []; return; }
    ST.loading = true;
    try { ST.tasks = await QXAsn.loadAll(d); }
    catch (e) { console.warn('QXAsnMob loadTasks', e); toast(`Error leyendo tareas ASN: ${e.message}`, 'err'); }
    finally { ST.loading = false; }
  }

  function nextIdFn() {
    let max = (S.seq && S.seq.r) || 0;
    (S.recs || []).forEach((r) => { const n = Number(r.fid != null ? r.fid : r.id); if (n > max && n < 9e12) max = n; });
    return () => { max += 1; return max; };
  }

  async function render() {
    const m = $('#main');
    if (!m) return;
    if (!workDir()) {
      m.innerHTML = `<div class="qx-hub-bar"><button class="btn sm" id="asnBack">← Validación manual</button><strong>Tareas ASN</strong></div>
        <div class="panel"><div class="banner warn">Conecta primero la carpeta compartida (chip Base) para ver y validar Tareas ASN.</div></div>`;
      $('#asnBack').onclick = exitMode;
      return;
    }
    if (ST.activeId) {
      await loadTasks();
      const task = ST.tasks.find((t) => t.id === ST.activeId);
      if (task && ['APROBADA', 'EN_PROGRESO', 'PENDIENTE_INCIDENCIAS'].includes(task.status)) {
        return renderScan(task);
      }
      await releaseActive();
    }
    m.innerHTML = '<div class="empty">Cargando tareas ASN aprobadas…</div>';
    await loadTasks();
    renderList();
  }

  async function exitMode() {
    await releaseActive();
    CAP = null;
    capSave();
    renderCapStart();
  }

  function renderList() {
    const m = $('#main');
    const available = ST.tasks.filter((t) => ['APROBADA', 'EN_PROGRESO', 'PENDIENTE_INCIDENCIAS'].includes(t.status));
    const filtered = available.filter((t) => !ST.filter || t.comp === ST.filter);
    const dev = QXfiles && QXfiles.device ? QXfiles.device().id : '';

    m.innerHTML = `
      <div class="qx-hub-bar">
        <button class="btn sm" id="asnBack">← Validación manual</button>
        <strong style="font-size:16px">Tareas ASN aprobadas</strong>
        <span class="spacer"></span>
        <button class="btn sm" id="asnRef">↻ Actualizar</button>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button class="btn sm ${!ST.filter ? 'primary' : ''}" data-af="">Todas (${fmtN(available.length)})</button>
        <button class="btn sm ${ST.filter === 'Switch Ch' ? 'primary' : ''}" data-af="Switch Ch">Switch Ch (${fmtN(available.filter((t) => t.comp === 'Switch Ch').length)})</button>
        <button class="btn sm ${ST.filter === 'Switch Gde' ? 'primary' : ''}" data-af="Switch Gde">Switch Gde (${fmtN(available.filter((t) => t.comp === 'Switch Gde').length)})</button>
      </div>
      ${filtered.length ? `<div class="comp-grid">${filtered.map((t) => {
        const mine = t.claimActive && t.claim.emp === ME.emp && t.claim.dev === dev;
        const lockedOther = t.claimActive && !mine;
        const stBadge = lockedOther
          ? `<span class="badge b-warn">🔒 En proceso: ${esc(t.claim.name || t.claim.emp)}</span>`
          : t.status === 'PENDIENTE_INCIDENCIAS'
            ? `<span class="badge b-err">⚠ Pendiente de incidencias (${fmtN(t.openIncidents.length)})</span>`
            : `<span class="badge b-ok">Disponible</span>`;
        return `<button class="comp-tile" style="text-align:left;${lockedOther ? 'opacity:.65;' : ''}" data-at="${esc(t.id)}" ${lockedOther ? 'data-locked="1"' : ''}>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;width:100%">
            <b>ASN ${esc(t.asn)}</b>
            <span class="badge b-info">${esc(t.comp)}</span>
          </div>
          <small style="margin-top:6px">Placas: <b>${esc(t.placas)}</b> · Restan: <b>${fmtN(t.pendingConts.length)} / ${fmtN(t.totalCont)}</b> contenedores</small>
          <small>Jobs migrados: ${fmtN(t.validJobsMigrated)} / ${fmtN(t.totalJobs)}</small>
          ${t.aprobacion ? `<small class="muted">Aprobó ${esc(t.aprobacion.name || t.aprobacion.emp)}: «${esc(t.aprobacion.comentario)}»</small>` : ''}
          <div style="margin-top:8px">${stBadge}</div>
        </button>`;
      }).join('')}</div>` : `<div class="panel"><div class="empty">No hay tareas ASN aprobadas${ST.filter ? ` de ${esc(ST.filter)}` : ''}. Pide a un Supervisor o Administrador que cargue y apruebe la tarea en QORVEX Manager.</div></div>`}`;

    $('#asnBack').onclick = exitMode;
    $('#asnRef').onclick = () => render();
    $$('[data-af]', m).forEach((b) => (b.onclick = () => { ST.filter = b.dataset.af; renderList(); }));
    $$('[data-at]', m).forEach((b) => (b.onclick = async () => {
      const task = ST.tasks.find((t) => t.id === b.dataset.at);
      if (!task) return;
      const cl = await QXAsn.claimTask(workDir(), task.id, ME);
      if (!cl.ok) { beep('err'); toast(cl.error, 'warn', 6000); return render(); }
      ST.activeId = task.id;
      ST.lastProv = '';
      startBeat(task.id);
      beep('ok');
      await render();
    }));
  }

  function renderScan(task) {
    const m = $('#main');
    const done = task.doneCount, tot = task.totalCont, rem = task.pendingConts.length;
    const pct = tot ? Math.round((done / tot) * 100) : 0;

    m.innerHTML = `
      <div class="qx-hub-bar">
        <button class="btn sm" id="asnExit">← Salir de la tarea</button>
        <strong style="font-size:15px">ASN ${esc(task.asn)} · ${esc(task.comp)}</strong>
        <span class="spacer"></span>
        ${task.openIncidents.length ? `<button class="btn sm warn" id="asnInc">⚠ Incidencias (${fmtN(task.openIncidents.length)})</button>` : ''}
        <button class="btn sm" id="asnSync">↻</button>
      </div>
      <div class="panel">
        <div class="grid g2" style="margin-bottom:12px">
          <div class="kpi blue"><div class="k">Contenedores restantes</div><div class="v">${fmtN(rem)} / ${fmtN(tot)}</div><div class="s">Avance ${pct}% · Placas: <b>${esc(task.placas)}</b></div></div>
          <div class="kpi"><div class="k">Jobs migrados</div><div class="v">${fmtN(task.validJobsMigrated)}</div><div class="s">Total embarque: ${fmtN(task.totalJobs)} · Máx. ${QXAsn.maxFor(task.comp)} / job</div></div>
        </div>
        ${rem === 0 && task.openIncidents.length > 0 ? `<div class="banner warn">Ya se escanearon todos los contenedores, pero quedan <b>${fmtN(task.openIncidents.length)}</b> incidencia(s) de duplicados por confirmar antes de completar la tarea.</div>` : ''}
        ${rem > 0 ? `
        <div class="grid g2">
          <div class="field"><label for="asnProv">1 · Contenedor proveedor</label>
            <input class="input big scan" id="asnProv" placeholder="Escanea el contenedor retornable" autocomplete="off" ${scanAttrs()}>
            <div class="msg" id="asnProvMsg"></div></div>
          <div class="field"><label for="asnPlanta">2 · ID Planta (destino)</label>
            <input class="input big scan" id="asnPlanta" placeholder="Escanea el ID de planta" autocomplete="off" ${scanAttrs()}>
            <div class="msg" id="asnPlantaMsg"></div></div>
        </div>
        <div id="asnInfo" class="banner info" style="margin-top:10px" hidden></div>
        <div class="cap-actions" style="margin-top:12px">
          <button class="btn ok xl" id="asnSubmit">${ICON.check} SUBMIT MIGRACIÓN</button>
        </div>` : ''}
      </div>
      <div class="panel">
        <div class="sec-head"><h2>Contenedores de esta tarea</h2><span class="muted">${fmtN(done)} validados · ${fmtN(rem)} pendientes</span></div>
        <div class="table-wrap" style="max-height:260px"><table class="t"><thead><tr><th>Cont. Proveedor</th><th>Jobs</th><th>Estado</th><th>ID Planta</th></tr></thead><tbody>
          ${(task.contenedores || []).map((c) => {
            const mv = task.migratedByProv.get(QXAsn.normCont(c.prov));
            return `<tr><td class="mono"><b>${esc(c.prov)}</b></td><td>${c.jobs.length}</td>
              <td>${mv ? '<span class="badge b-ok">Validado</span>' : '<span class="badge b-mute">Pendiente</span>'}</td>
              <td class="mono">${mv ? esc(mv.planta) : '—'}</td></tr>`;
          }).join('')}
        </tbody></table></div>
      </div>`;

    $('#asnExit').onclick = async () => { await releaseActive(); await render(); };
    $('#asnSync').onclick = () => render();
    if ($('#asnInc')) $('#asnInc').onclick = () => openIncModal(task);

    if (rem === 0) return;

    const pIn = $('#asnProv'), idIn = $('#asnPlanta'), info = $('#asnInfo');
    const checkProv = (sound) => {
      const v = QXAsn.normCont(pIn.value); pIn.value = v;
      if (!v) { $('#asnProvMsg').textContent = ''; info.hidden = true; return null; }
      const entry = (task.contenedores || []).find((c) => QXAsn.normCont(c.prov) === v);
      if (!entry) {
        $('#asnProvMsg').textContent = `No pertenece al ASN ${task.asn}`;
        info.hidden = true; if (sound) beep('err'); return null;
      }
      if (task.migratedByProv.has(v)) {
        $('#asnProvMsg').textContent = 'Ya fue validado en este embarque';
        info.hidden = true; if (sound) beep('err'); return null;
      }
      $('#asnProvMsg').textContent = '';
      const exMap = QXAsn.countExistingByJob(S.recs || [], task.comp);
      const max = QXAsn.maxFor(task.comp);
      let exc = 0; const tmp = new Map(exMap);
      entry.jobs.forEach((j) => { const c = tmp.get(j) || 0; if (c < max) tmp.set(j, c + 1); else exc++; });
      info.hidden = false;
      info.innerHTML = `<b>${esc(v)}</b> trae <b>${entry.jobs.length}</b> job(s)${exc ? ` · <span style="color:#FBBF5A">${exc} excede(n) el tope (${max}) y quedará(n) como incidencia</span>` : ' · listos para migrar'}. Ahora escanea el <b>ID Planta</b>.`;
      return entry;
    };

    wireScan(pIn, () => {
      const ok = checkProv(true);
      if (!ok) { pIn.select(); return; }
      beep('ok'); idIn.focus();
    });
    wireScan(idIn, () => {
      const v = QXAsn.normCont(idIn.value); idIn.value = v;
      if (!v) return;
      if (task.usedPlanta.has(v)) {
        $('#asnPlantaMsg').textContent = 'ID Planta ya usado en esta tarea (1 a 1)';
        beep('err'); idIn.select(); return;
      }
      $('#asnPlantaMsg').textContent = '';
      beep('ok'); $('#asnSubmit').focus();
    });

    $('#asnSubmit').onclick = async () => {
      const btn = $('#asnSubmit');
      const entry = checkProv(true);
      if (!entry) { pIn.focus(); return; }
      const planta = QXAsn.normCont(idIn.value); idIn.value = planta;
      if (!planta) { beep('err'); $('#asnPlantaMsg').textContent = 'Escanea el ID Planta'; idIn.focus(); return; }
      const lo = typeof labelOpErr === 'function' ? labelOpErr(planta) : '';
      if (lo) { beep('err'); $('#asnPlantaMsg').textContent = lo; idIn.select(); return; }
      if (task.usedPlanta.has(planta)) { beep('err'); $('#asnPlantaMsg').textContent = 'ID Planta ya usado en esta tarea (1 a 1)'; idIn.select(); return; }

      btn.disabled = true;
      try {
        const exMap = QXAsn.countExistingByJob(S.recs || [], task.comp);
        const res = await QXAsn.migrateContainer(workDir(), {
          task,
          prov: entry.prov,
          planta,
          user: ME,
          sup: window.supTxt ? supTxt() : '',
          shift: typeof shiftOf === 'function' ? shiftOf(Date.now()) : '',
          existingMap: exMap,
          nextIdFn: nextIdFn(),
          lote: (S.seq && S.seq.b ? S.seq.b : 0) + 1,
        });
        if (window.QXsync) { try { await QXsync({ ask: false, refresh: false }); } catch (_) {} }
        beep('save');
        const msg = `${entry.prov} → ${planta}: ${res.migrated} job(s) validados${res.incidents ? ` · ${res.incidents} incidencia(s) pendiente(s)` : ''}`;
        if (typeof showFlash === 'function') showFlash(msg);
        else toast(msg, 'ok', 6000);

        await loadTasks();
        const upd = ST.tasks.find((t) => t.id === task.id);
        if (upd && upd.status === 'COMPLETADA') {
          await releaseActive();
          toast(`🎉 Tarea ASN ${upd.asn} (${upd.comp}) COMPLETADA`, 'ok', 7000);
          return renderList();
        }
        if (upd) return renderScan(upd);
        return renderList();
      } catch (e) {
        beep('err'); toast(e.message, 'err', 7000);
      } finally {
        btn.disabled = false;
      }
    };

    pIn.focus();
  }

  function openIncModal(task) {
    const allow = canDup();
    modal({
      title: `Incidencias de duplicados · ASN ${esc(task.asn)}`,
      wide: true,
      body: `<div class="table-wrap"><table class="t"><thead><tr><th>Cont. Prov.</th><th>ID Planta</th><th>Job</th><th>Detalle</th><th>Acción</th></tr></thead><tbody>
        ${task.openIncidents.map((i) => `<tr>
          <td class="mono">${esc(i.prov)}</td><td class="mono">${esc(i.planta)}</td><td class="mono"><b>${esc(i.job)}</b></td>
          <td class="small">${esc(i.reason)}</td>
          <td style="white-space:nowrap">${allow ? `<button class="btn sm primary" data-miok="${esc(i.id)}">✓ Duplicado</button> <button class="btn sm danger" data-mino="${esc(i.id)}">✕ Descartar</button>` : '<span class="muted small">Requiere permiso</span>'}</td>
        </tr>`).join('')}
      </tbody></table></div>
      ${allow ? '' : '<div class="banner info" style="margin-top:8px">Tu rol puede ver las incidencias; un Capturista, Supervisor o Administrador debe confirmarlas.</div>'}`,
      buttons: [{ t: 'Cerrar' }],
      onOpen: (el, close) => {
        if (!allow) return;
        const handle = async (iid, action) => {
          const inc = task.openIncidents.find((x) => x.id === iid);
          if (!inc) return;
          const mot = await promptText(`${action === 'autorizar' ? 'Autorizar duplicado' : 'Descartar'} · Job ${inc.job}`, 'Motivo obligatorio:');
          if (!mot) return;
          try {
            await QXAsn.resolveIncident(workDir(), {
              task, inc, action, motivo: mot, user: ME,
              sup: window.supTxt ? supTxt() : '',
              shift: typeof shiftOf === 'function' ? shiftOf(Date.now()) : '',
              nextIdFn: nextIdFn(),
            });
            if (window.QXsync) { try { await QXsync({ ask: false, refresh: false }); } catch (_) {} }
            toast(action === 'autorizar' ? 'Duplicado autorizado' : 'Incidencia descartada', 'ok');
            close();
            await render();
          } catch (e) { toast(e.message, 'err'); }
        };
        $$('[data-miok]', el).forEach((b) => (b.onclick = () => handle(b.dataset.miok, 'autorizar')));
        $$('[data-mino]', el).forEach((b) => (b.onclick = () => handle(b.dataset.mino, 'descartar')));
      },
    });
  }

  function promptText(title, label) {
    return new Promise((resolve) => {
      modal({
        title,
        body: `<label style="display:block">${esc(label)}<input class="input" id="prMot" maxlength="200" style="width:100%;margin-top:6px"></label>`,
        buttons: [
          { t: 'Cancelar', fn: () => { resolve(''); } },
          { t: 'Confirmar', cls: 'primary', fn: (el) => {
            const v = ($('#prMot', el).value || '').trim();
            if (!v) { toast('El motivo es obligatorio', 'warn'); return false; }
            resolve(v);
          } },
        ],
        onOpen: (el) => { const i = $('#prMot', el); if (i) i.focus(); },
      });
    });
  }

  window.addEventListener('pagehide', () => { if (ST.activeId) releaseActive(); });

  window.QXAsnMob = { render, releaseActive };
})();
