/*! QORVEX MOBILE · Material Foleado (Urgente a Operación) compartido con Manager */
(function () {
  const NAME = 'Material_Foleado.txt';
  const HEAD = ['Folio', 'Fecha', 'Hora', 'Job', 'Componente', 'Entrega', 'Recibe', 'Capturo'];
  const COMPS = ['Switch Gde', 'Switch Ch', 'Cluster', 'Llaves', 'BCM', 'Arnés'];
  const ST = { rows: [], fecha: '', q: '' };

  const pad = (n) => String(n).padStart(2, '0');
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const isoToDisp = (iso) => { if (!iso || !iso.includes('-')) return iso || ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function parseTxt(txt) {
    const lines = String(txt || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    if (!lines.length) return [];
    const head = lines[0].split('\t').map((h) => h.trim().toLowerCase());
    const idx = (k) => head.indexOf(k);
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split('\t');
      const folio = (c[idx('folio')] || '').trim();
      if (!folio) continue;
      out.push({
        folio,
        fecha: c[idx('fecha')] || '',
        hora: c[idx('hora')] || '',
        job: (c[idx('job')] || '').trim().toUpperCase(),
        comp: c[idx('componente')] || '',
        entrega: c[idx('entrega')] || '',
        recibe: c[idx('recibe')] || '',
        capturo: c[idx('capturo')] || '',
      });
    }
    return out;
  }

  async function load() {
    ST.rows = [];
    if (!window.QX || !QX.dir) return;
    try {
      // V 14.5: Foleado\Foleado_<usuario>_aaaa-mm.txt (uno por usuario) + el Material_Foleado.txt anterior
      const QF = window.QXfiles, rows = [];
      for (const [, list] of QF.byOwner(await QF.listKind(QX.dir, 'Foleado'))) {
        const G = await QF.readGroup(list); // sin líneas repetidas ni cortadas
        G.items.forEach(({ head, row }) => rows.push(...parseTxt([head.join('\t'), row.join('\t')].join('\n'))));
      }
      ST.rows = rows;
    } catch (e) { console.warn('Foleado', e); }
  }

  function nextFolio() {
    let max = 0;
    ST.rows.forEach((r) => { const m = String(r.folio || '').match(/(\d+)$/); if (m) max = Math.max(max, Number(m[1])); });
    return `FOL-${String(max + 1).padStart(4, '0')}`;
  }

  async function appendRows(batch) {
    if (!window.QX || !QX.dir) return toast('Conecta primero la carpeta de trabajo', 'warn');
    const lines = batch.map((r) => [r.folio, r.fecha, r.hora, r.job, r.comp, r.entrega, r.recibe, r.capturo].map((x) => String(x ?? '').replace(/[\t\r\n]/g, ' ')).join('\t'));
    const owner = (typeof ME !== 'undefined' && ME && ME.emp) || 'TABLETA';
    await QXfiles.appendKind(QX.dir, 'Foleado', owner, HEAD, lines); // V 14.5: Foleado\Foleado_<usuario>_aaaa-mm.txt (con verificación)
    try { await QXfiles.jAdd(lines.map((line) => ({ kind: 'Foleado', owner: QXfiles.safeId(owner), line }))); } catch (e) {}
    await load();
  }

  function printByDate(fechaDisp) {
    const rows = ST.rows.filter((r) => !fechaDisp || r.fecha === fechaDisp);
    if (!rows.length) return toast('No hay registros de material foleado para esa fecha', 'warn');
    const w = window.open('', '_blank', 'width=1100,height=760');
    if (!w) return toast('Permite las ventanas emergentes para imprimir', 'warn');
    w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
      <title>MATERIAL URGENTE A OPERACION</title>
      <style>
        @page { size: letter landscape; margin: 10mm; }
        body { font-family: Arial, sans-serif; color: #111; margin: 0; }
        .hdr { display:flex; justify-content:space-between; align-items:flex-end; border-bottom: 2px solid #0b1f3a; padding-bottom: 6px; margin-bottom: 10px; }
        h1 { font-size: 18px; margin: 0; letter-spacing: .04em; color: #0b1f3a; }
        .meta { font-size: 12px; font-weight: bold; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #333; padding: 6px 8px; text-align: left; }
        th { background: #0b1f3a; color: #fff; font-size: 11px; text-transform: uppercase; }
        td.sig { height: 34px; width: 170px; }
        .mono { font-family: Consolas, monospace; font-weight: bold; }
      </style></head><body>
      <div class="hdr">
        <div><h1>MATERIAL URGENTE A OPERACION</h1><div style="font-size:11px;color:#444">QORVEX · Registro de Material Foleado</div></div>
        <div class="meta">Fecha: ${escH(fechaDisp || 'Todas')} · Total: ${rows.length} registro(s)</div>
      </div>
      <table>
        <thead><tr><th>Folio</th><th>Job</th><th>Componentes</th><th>Persona entrega</th><th>Persona recibe</th><th>Firma entrega</th><th>Firma recibe</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td class="mono">${escH(r.folio)}</td><td class="mono">${escH(r.job)}</td><td>${escH(r.comp)}</td><td>${escH(r.entrega)}</td><td>${escH(r.recibe)}</td><td class="sig"></td><td class="sig"></td></tr>`).join('')}</tbody>
      </table>
      <script>window.onload=function(){window.print();};</script>
      </body></html>`);
    w.document.close();
  }

  /* V 14.4: una hoja = un folio con varios jobs. Plantilla en blanco o hoja nueva (se guarda al imprimir) */
  const H = () => window.QXFolHoja;
  const DR = { items: [], folio: '', recibe: '', entrega: '' }; // hoja en captura
  const nowHora = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const openWin = () => window.open('', '_blank', 'width=1100,height=800');
  const normJob = (v) => String(v ?? '').trim().toUpperCase().replace(/^0+(?=\d)/, '');

  function printBlank() {
    const w = openWin(); if (!w) return toast('Permite las ventanas emergentes para imprimir', 'warn');
    const folio = H().nextFolio(ST.rows);
    H().print({ folio, blank: true }, w);
    toast(`Plantilla con folio ${folio}. Al capturarla, escribe ese folio en el campo Folio.`, 'info', 7000);
  }
  function reprint(folio) {
    const rs = ST.rows.filter((r) => r.folio === folio); if (!rs.length) return;
    const w = openWin(); if (!w) return toast('Permite las ventanas emergentes para imprimir', 'warn');
    H().print({ folio, fecha: rs[0].fecha, hora: rs[0].hora, entrega: rs[0].entrega, recibe: rs[0].recibe, items: H().itemsOf(rs, folio), by: rs[0].capturo }, w);
  }

  async function render(m, reload = true) {
    if (reload) await load();
    if (!ST.fecha) ST.fecha = todayIso();
    const userName = (window.ME && ME.name) || (typeof ME !== 'undefined' && ME && ME.name) || '';
    if (!DR.entrega) DR.entrega = userName;
    const fDisp = isoToDisp(ST.fecha);
    const q = (ST.q || '').trim().toUpperCase();
    const view = ST.rows.filter((r) => {
      if (ST.fecha && r.fecha !== fDisp) return false;
      if (q && ![r.folio, r.job, r.comp, r.entrega, r.recibe].some((v) => String(v || '').toUpperCase().includes(q))) return false;
      return true;
    }).slice().reverse();
    const nf = H().nextFolio(ST.rows);

    m.innerHTML = `
      <div class="qx-hub-bar">
        <button class="btn sm" id="mfBack">← Menú</button>
        <strong style="font-size:16px">Material Foleado · Urgente a Operación</strong>
        <span class="spacer"></span>
        <button class="btn sm" id="mfBlank" title="Hoja en blanco con el siguiente folio (${escH(nf)}) para llenado manual">📄 Plantilla en blanco</button>
        <button class="btn sm" id="mfPrint">🖨 Listado del día (${escH(fDisp || 'Todas')})</button>
      </div>
      <div class="panel">
        <h2>Nueva hoja de foleado</h2>
        <div class="muted" style="font-size:12.5px;margin:-4px 0 10px">Un folio con varios jobs · se guarda al imprimir · para capturar una plantilla llenada a mano escribe su folio</div>
        <div class="grid g4" style="margin-bottom:10px">
          <div class="field"><label>Folio</label><input class="input mono" id="mfFol" value="${escH(DR.folio)}" placeholder="${escH(nf)}"></div>
          <div class="field"><label>Fecha</label><input class="input" type="date" id="mfDate" value="${escH(ST.fecha)}"></div>
          <div class="field"><label>Persona entrega</label><input class="input" id="mfEnt" value="${escH(DR.entrega)}"></div>
          <div class="field"><label>Persona recibe (opcional)</label><input class="input" id="mfRec" value="${escH(DR.recibe)}" placeholder="Vacío = se llena a mano"></div>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px">
          <div class="field" style="max-width:200px;margin:0"><label>Job</label><input class="input scan" id="mfJob" placeholder="Ej. 205205"></div>
          ${H().COMPS.map((c) => `<label class="check" style="font-size:14px"><input type="checkbox" name="mfc" value="${c}"> ${c}</label>`).join('')}
          <button class="btn" id="mfAddJob">＋ Agregar job</button>
        </div>
        <div class="table-wrap"><table class="t"><thead><tr><th>#</th><th>Job</th><th>Componentes</th><th></th></tr></thead><tbody>
          ${DR.items.map((it, i) => `<tr><td>${i + 1}</td><td class="mono">${escH(it.job)}</td><td>${it.comps.map(escH).join(' · ')}</td><td><button class="btn sm danger" data-mfdel="${i}">✕</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Agrega uno o varios jobs (Enter o escaneo en Job también agrega).</td></tr>'}
        </tbody></table></div>
        <div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px">
          ${DR.items.length ? '<button class="btn" id="mfClear">Vaciar hoja</button><button class="btn" id="mfSave">Guardar sin imprimir</button>' : ''}
          <button class="btn primary" id="mfSavePrint" ${DR.items.length ? '' : 'disabled'}>🖨 Guardar e imprimir para firmas</button>
        </div>
      </div>
      <div class="panel">
        <div class="toolbar">
          <div class="field search"><label>Buscar</label><input class="input" id="mfQ" placeholder="Folio, Job, persona…" value="${escH(ST.q)}"></div>
          <div class="field"><label>Fecha</label><input class="input" type="date" id="mfFDate" value="${escH(ST.fecha)}"></div>
          <button class="btn sm" id="mfAll">Todas las fechas</button>
        </div>
        <div class="table-wrap"><table class="t">
          <thead><tr><th>Folio</th><th>Fecha</th><th>Hora</th><th>Job</th><th>Componente</th><th>Entrega</th><th>Recibe</th><th></th></tr></thead>
          <tbody>${view.length ? view.map((r, i) => `<tr><td class="mono">${escH(r.folio)}</td><td>${escH(r.fecha)}</td><td>${escH(r.hora)}</td><td class="mono">${escH(r.job)}</td><td><b>${escH(r.comp)}</b></td><td>${escH(r.entrega)}</td><td>${r.recibe ? escH(r.recibe) : '<span class="muted">a mano</span>'}</td>
            <td>${i === 0 || view[i - 1].folio !== r.folio ? `<button class="btn sm" data-mfrep="${escH(r.folio)}" title="Reimprimir">🖨</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="8" class="muted">Sin registros para el filtro actual.</td></tr>'}</tbody>
        </table></div>
      </div>`;

    $('#mfBack', m).onclick = () => { window.SCAN_VIEW = 'menu'; showTab('cap'); };
    $('#mfPrint', m).onclick = () => printByDate(ST.fecha ? isoToDisp(ST.fecha) : '');
    $('#mfBlank', m).onclick = printBlank;
    m.querySelectorAll('[data-mfrep]').forEach((b) => (b.onclick = () => reprint(b.dataset.mfrep)));
    $('#mfQ', m).oninput = (e) => { ST.q = e.target.value; render(m, false); };
    $('#mfFDate', m).onchange = (e) => { ST.fecha = e.target.value; render(m, false); };
    $('#mfAll', m).onclick = () => { ST.fecha = ''; render(m, false); };

    const keep = () => { DR.folio = $('#mfFol', m).value.trim(); DR.entrega = $('#mfEnt', m).value.trim(); DR.recibe = $('#mfRec', m).value.trim(); };
    ['#mfFol', '#mfEnt', '#mfRec'].forEach((s) => ($(s, m).oninput = keep));
    $('#mfDate', m).onchange = (e) => { ST.fecha = e.target.value || todayIso(); };
    const addJob = () => {
      const job = (() => { const v = ($('#mfJob', m).value || '').trim().toUpperCase(); return (window.QXjobPC && QXjobPC('', v)) || v; })(); // V 14.8: código de la PC de BCM / Llaves
      const comps = [...m.querySelectorAll('input[name="mfc"]:checked')].map((x) => x.value);
      if (!job) return toast('Captura el Job', 'warn');
      if (!comps.length) return toast('Selecciona al menos un componente', 'warn');
      const it = DR.items.find((x) => normJob(x.job) === normJob(job));
      if (it) comps.forEach((c) => { if (!it.comps.includes(c)) it.comps.push(c); }); else DR.items.push({ job, comps });
      keep(); render(m, false).then(() => $('#mfJob', m).focus());
    };
    $('#mfAddJob', m).onclick = addJob;
    $('#mfJob', m).onkeydown = (e) => { if (e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); addJob(); } };
    m.querySelectorAll('[data-mfdel]').forEach((b) => (b.onclick = () => { keep(); DR.items.splice(+b.dataset.mfdel, 1); render(m, false); }));
    if ($('#mfClear', m)) $('#mfClear', m).onclick = () => { DR.items = []; DR.folio = ''; DR.recibe = ''; render(m, false); };

    const commit = async (doPrint) => {
      keep();
      if (!DR.items.length) return toast('Agrega al menos un job a la hoja', 'warn');
      if (!DR.entrega) return toast('Captura la persona que entrega', 'warn');
      if (!window.QX || !QX.dir) return toast('Conecta primero la carpeta de trabajo', 'warn');
      const w = doPrint ? openWin() : null; // se abre ya (al tocar) para que el navegador no la bloquee
      if (doPrint && !w) return toast('Permite las ventanas emergentes para imprimir', 'warn');
      try {
        await load(); // folios que otra tableta o el Manager acaban de guardar
        const folio = H().normFolio(DR.folio) || H().nextFolio(ST.rows);
        const used = ST.rows.filter((r) => r.folio === folio);
        if (used.length && !(await confirmBox('Folio ya usado', `<div>El folio <b>${escH(folio)}</b> ya tiene ${used.length} registro(s) (jobs ${[...new Set(used.map((r) => r.job))].map(escH).join(', ')}).</div><div>¿Agregar estos jobs al mismo folio?</div>`, 'Agregar al folio', false))) { if (w) w.close(); return; }
        const fecha = isoToDisp($('#mfDate', m).value || todayIso()), hora = nowHora(), capturo = userName || 'Mobile';
        const batch = DR.items.flatMap((it) => it.comps.map((comp) => ({ folio, fecha, hora, job: it.job, comp, entrega: DR.entrega, recibe: DR.recibe, capturo })));
        await appendRows(batch);
        if (w) H().print({ folio, fecha, hora, entrega: DR.entrega, recibe: DR.recibe, items: H().itemsOf(ST.rows, folio), by: capturo }, w);
        toast(`${folio} guardado · ${DR.items.length} job(s)`, 'ok');
        DR.items = []; DR.folio = ''; DR.recibe = '';
        render(m, false);
      } catch (e) { if (w) w.close(); toast(`No se pudo guardar: ${e.message || e}`, 'err', 6000); }
    };
    if ($('#mfSave', m)) $('#mfSave', m).onclick = () => commit(false);
    $('#mfSavePrint', m).onclick = () => commit(true);
  }

  window.QXFoleadoMobile = { render, load };
})();
