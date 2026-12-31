/*! QORVEX · © 2026 CH Industrial Solutions · Ing. Carlos Alberto Hernández Hernández · Todos los derechos reservados. Software propietario: prohibida su copia, modificación o distribución sin autorización por escrito. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   asn-tareas.js — Motor compartido de Validación por Tareas ASN
   Mismo archivo en QORVEX Manager y QORVEX Mobile.

   Almacenamiento 100% en OneDrive (multiusuario sin bloqueos):
     QORVEX Manager\TareasASN\
       TAREA_<ID>.json                  definición inmutable de la tarea
       ops_<EMP>_<AAAA-MM>.ndjson       eventos append-only (APROBAR, RECHAZAR, MIGRAR,
                                        INC_AUTORIZAR, INC_DESCARTAR, CERRAR_PARCIAL, CANCELAR)
       en_proceso\CLAIM_<ID>.json       toma de tarea por un validador (latido 5 min)
     QORVEX Manager\Validation\
       Validacion_ASN-<EMP>_<AAAA-MM>.txt  filas migradas (18 col. estándar + ASN + Verif)

   Reglas:
     - Solo Switch Ch (máx. 1 por job) y Switch Gde (máx. 5 por job).
     - Tareas independientes por componente; el mismo ASN SÍ puede existir
       en Switch Ch y en Switch Gde a la vez (solo se bloquea duplicar ASN+Componente).
     - Un contenedor proveedor NO puede repetirse dentro de la misma tarea,
       pero SÍ puede reutilizarse en futuros embarques/ASN (es retornable).
     - Mapeo 1 a 1 en Mobile: Contenedor proveedor → ID Planta único en la tarea.
     - Jobs que exceden 1/5 al dar Submit se separan como incidencias pendientes;
       el resto de jobs válidos del contenedor sí se migran de inmediato.
   ===================================================================== */
(function (G) {
  'use strict';

  const DIR = 'TareasASN';
  const CLAIM_DIR = 'en_proceso';
  const COMPS = ['Switch Ch', 'Switch Gde'];
  const CLAIM_STALE_MS = 5 * 60 * 1000;
  const HEAD_BASE = ['Fecha', 'Hora', 'Turno', 'Tipo', 'Job', 'Contenedor', 'Componente', 'Placas', 'Lote', 'No. Empleado', 'Nombre', 'Supervisor', 'Editado', 'ID', 'Movimiento', 'Registrado', 'Duplicado', 'Motivo'];
  const HEAD_ASN = [...HEAD_BASE, 'ASN'];

  const pad = (n) => String(n).padStart(2, '0');
  const ymOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const fFecha = (ts) => { const d = new Date(ts); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
  const fHora = (ts) => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const fDT = (ts) => `${fFecha(ts)} ${fHora(ts)}`;
  const isNF = (e) => !!(e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError'));
  const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  const safeId = (v) => (G.QXfiles && G.QXfiles.safeId ? G.QXfiles.safeId(v) : String(v ?? '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '')) || 'SIN-ID';
  const normText = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

  function normCompSw(v) {
    const s = normText(v);
    if (s === 'swgde' || s === 'switchgde' || s === 'switchgrande' || s.includes('gde') || s.includes('grande')) return 'Switch Gde';
    if (s === 'swch' || s === 'switchch' || s === 'switchchico' || s.includes('swch') || s.includes('chico')) return 'Switch Ch';
    return String(v ?? '').trim();
  }
  const maxFor = (comp) => (normCompSw(comp) === 'Switch Gde' ? 5 : 1);

  function normJob(v) {
    const raw = String(v ?? '').trim();
    if (!raw) return '';
    // Números puros o flotantes de Excel (e.g. 123456.0)
    const f = raw.replace(/\.0+$/, '');
    if (/^\d+$/.test(f)) return f.slice(-6).padStart(6, '0');
    const digits = f.replace(/\D/g, '');
    if (digits && digits.length <= 12 && /^[A-Za-z]{0,3}\d+$/.test(f)) return digits.slice(-6).padStart(6, '0');
    return f.toUpperCase();
  }
  const normCont = (v) => String(v ?? '').replace(/\.0+$/, '').trim().toUpperCase();
  const normAsn = (v) => String(v ?? '').trim().toUpperCase();
  const uid = (pre) => `${pre}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`.toUpperCase();

  function devInfo() {
    if (G.QXfiles && G.QXfiles.device) return G.QXfiles.device();
    return { id: 'EQ-LOCAL', label: 'EQ-LOCAL' };
  }

  async function sub(dir, name, create) {
    try { return await dir.getDirectoryHandle(name, { create: !!create }); }
    catch (e) { if (isNF(e) && !create) return null; throw e; }
  }
  const rootAsnDir = (workDir, create) => sub(workDir, DIR, create);
  const claimsDir = async (workDir, create) => { const d = await rootAsnDir(workDir, create); return d ? sub(d, CLAIM_DIR, create) : null; };

  async function writeJson(dirH, name, obj) {
    const text = JSON.stringify(obj, null, 2);
    const fh = await dirH.getFileHandle(name, { create: true });
    let w = null;
    try { w = await fh.createWritable({ keepExistingData: false }); await w.write(text); await w.close(); }
    catch (e) { if (w) { try { await w.abort(); } catch (_) {} } throw e; }
  }

  async function readJsonOpt(dirH, name) {
    try {
      const fh = await dirH.getFileHandle(name);
      const f = await fh.getFile();
      const txt = (await f.text()).replace(/^\uFEFF/, '');
      return txt.trim() ? JSON.parse(txt) : null;
    } catch (e) {
      if (isNF(e)) return null;
      console.warn('QXAsn readJsonOpt', name, e);
      return null;
    }
  }

  async function appendOp(workDir, emp, ev) {
    const d = await rootAsnDir(workDir, true);
    const owner = safeId(emp);
    const fname = `ops_${owner}_${ymOf(ev && ev.ts ? new Date(ev.ts) : new Date())}.ndjson`;
    const line = JSON.stringify(ev);
    if (G.QorvexEngine && G.QorvexEngine.fsAppend && d._nativePath) {
      const sep = d._nativePath.endsWith('\\') ? '' : '\\';
      const res = await G.QorvexEngine.fsAppend(`${d._nativePath}${sep}${fname}`, '', line);
      if (!res || !res.ok) throw new Error((res && res.error) || `No se pudo escribir evento ASN en ${fname}`);
      return fname;
    }
    const fh = await d.getFileHandle(fname, { create: true });
    const f = await fh.getFile();
    let pre = '';
    if (f.size > 0) {
      const last = new Uint8Array(await f.slice(f.size - 1).arrayBuffer())[0];
      if (last !== 10) pre = '\r\n';
    }
    let w = null;
    try {
      w = await fh.createWritable({ keepExistingData: true });
      await w.seek(f.size);
      await w.write(pre + line + '\r\n');
      await w.close();
    } catch (e) { if (w) { try { await w.abort(); } catch (_) {} } throw e; }
    return fname;
  }

  /* ---------- Lectura Excel del proveedor (Col A = Contenedor, Col B = Job) ---------- */
  async function parseExcel(fileOrHandle) {
    let rows = null;
    const isFile = typeof File !== 'undefined' && fileOrHandle instanceof File;
    const fileObj = isFile ? fileOrHandle : (fileOrHandle && fileOrHandle.getFile ? await fileOrHandle.getFile() : fileOrHandle);
    const name = (fileObj && fileObj.name) || (fileOrHandle && fileOrHandle.name) || 'archivo.xlsx';

    if (G.QorvexEngine && G.QorvexEngine.readXlsx) {
      try {
        const res = await G.QorvexEngine.readXlsx(fileOrHandle && fileOrHandle._nativePath ? fileOrHandle : fileObj);
        if (res && res.ok && res.data && Array.isArray(res.sheets) && res.sheets.length) {
          rows = res.data[res.sheets[0]] || [];
        }
      } catch (e) { console.warn('QXAsn readXlsx fallback SheetJS:', e); }
    }
    if (!rows) {
      if (typeof G.XLSX === 'undefined') throw new Error('No hay lector de Excel disponible.');
      const buf = new Uint8Array(await fileObj.arrayBuffer());
      const wb = G.XLSX.read(buf, { type: 'array', cellDates: false });
      const ws = wb.Sheets[wb.SheetNames[0]];
      rows = ws ? G.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }) : [];
    }

    const cleanRows = rows.filter((r) => Array.isArray(r) && (String(r[0] ?? '').trim() !== '' || String(r[1] ?? '').trim() !== ''));
    if (!cleanRows.length) throw new Error('El archivo Excel está vacío.');

    // Detectar fila de encabezado automáticamente en la fila 1
    let startIdx = 0;
    const r0a = normText(cleanRows[0][0]);
    const r0b = String(cleanRows[0][1] ?? '').trim();
    const r0bNorm = normText(r0b);
    const looksHeader =
      /job|orden|id|numero|num|pieza|item/.test(r0bNorm) ||
      /cont|caja|rack|bin|tote|tarima|prov|container/.test(r0a) ||
      (r0b !== '' && !/\d/.test(r0b));
    if (looksHeader) startIdx = 1;

    const byProv = new Map();
    let skipped = 0;
    let totalJobs = 0;
    for (let i = startIdx; i < cleanRows.length; i++) {
      const prov = normCont(cleanRows[i][0]);
      const job = normJob(cleanRows[i][1]);
      if (!prov || !job) { skipped++; continue; }
      if (!byProv.has(prov)) byProv.set(prov, []);
      byProv.get(prov).push(job);
      totalJobs++;
    }
    const contenedores = [...byProv.entries()].map(([prov, jobs]) => ({ prov, jobs }));
    if (!contenedores.length) throw new Error('No se encontraron pares válidos de Contenedor (Col A) y Job (Col B).');
    return { name, contenedores, totalCont: contenedores.length, totalJobs, skipped };
  }

  /* ---------- Conteo y alertas contra Validación actual ---------- */
  function countExistingByJob(existingRecs, comp) {
    const target = normCompSw(comp);
    const map = new Map();
    (existingRecs || []).forEach((r) => {
      if (!r || r.del) return;
      const t = normText(r.tipo || r.type || 'validacion');
      if (t && !t.startsWith('valid')) return;
      if (normCompSw(r.comp) !== target) return;
      const j = normJob(r.job);
      if (!j) return;
      map.set(j, (map.get(j) || 0) + 1);
    });
    return map;
  }

  function computeAlerts(contenedores, comp, existingMap) {
    const max = maxFor(comp);
    const inFile = new Map();
    const provsOf = new Map();
    (contenedores || []).forEach((c) => {
      (c.jobs || []).forEach((j0) => {
        const j = normJob(j0);
        if (!j) return;
        inFile.set(j, (inFile.get(j) || 0) + 1);
        if (!provsOf.has(j)) provsOf.set(j, new Set());
        provsOf.get(j).add(c.prov);
      });
    });
    const alerts = [];
    for (const [job, fileCount] of inFile.entries()) {
      const existing = (existingMap && existingMap.get(job)) || 0;
      const total = existing + fileCount;
      if (total > max) {
        alerts.push({
          job,
          existing,
          fileCount,
          total,
          max,
          provs: [...(provsOf.get(job) || [])],
          motivo: existing >= max
            ? `Ya existe ${existing} vez/veces en Validación (máx. ${max})`
            : `Entre Validación (${existing}) y Excel (${fileCount}) suman ${total} (máx. ${max})`,
        });
      }
    }
    alerts.sort((a, b) => a.job.localeCompare(b.job));
    return alerts;
  }

  /* ---------- Carga y reconstrucción de estado (sin bloqueos) ---------- */
  async function loadAll(workDir) {
    if (!workDir) return [];
    const d = await rootAsnDir(workDir, false);
    if (!d) return [];

    const defs = [];
    const evs = [];
    const seenEv = new Set();

    for await (const [fname, h] of d.entries()) {
      if (h.kind !== 'file') continue;
      if (/^TAREA_.*\.json$/i.test(fname)) {
        const obj = await readJsonOpt(d, fname);
        if (obj && obj.id) defs.push(obj);
      } else if (/^ops_.*\.ndjson$/i.test(fname)) {
        try {
          const f = await h.getFile();
          const txt = (await f.text()).replace(/^\uFEFF/, '');
          txt.split(/\r?\n/).forEach((line) => {
            if (!line.trim()) return;
            try {
              const ev = JSON.parse(line);
              if (ev && ev.ev_id && !seenEv.has(ev.ev_id)) {
                seenEv.add(ev.ev_id);
                evs.push(ev);
              }
            } catch (_) { /* línea truncada ignorada */ }
          });
        } catch (e) { console.warn('QXAsn ops', fname, e); }
      }
    }

    evs.sort((a, b) => (+a.ts || 0) - (+b.ts || 0) || String(a.ev_id).localeCompare(String(b.ev_id)));

    const claims = new Map();
    const cd = await claimsDir(workDir, false);
    if (cd) {
      for await (const [fname, h] of cd.entries()) {
        if (h.kind === 'file' && /^CLAIM_.*\.json$/i.test(fname)) {
          const cl = await readJsonOpt(cd, fname);
          if (cl && cl.taskId) claims.set(cl.taskId, cl);
        }
      }
    }

    const byId = new Map();
    const now = Date.now();
    defs.forEach((def) => {
      const claim = claims.get(def.id) || null;
      const claimActive = !!(claim && !claim.released && (now - (+claim.beat || 0) < CLAIM_STALE_MS));
      byId.set(def.id, {
        ...def,
        status: 'PENDIENTE_APROBACION',
        aprobacion: null,
        rechazo: null,
        cancelacion: null,
        cierreParcial: null,
        migratedByProv: new Map(),
        usedPlanta: new Set(),
        pendingConts: [],
        incidents: [],
        openIncidents: [],
        history: [],
        claim,
        claimActive,
        validJobsMigrated: 0,
        dupJobsAuthorized: 0,
      });
    });

    evs.forEach((ev) => {
      const t = byId.get(ev.taskId);
      if (!t) return;
      t.history.push(ev);
      if (ev.op === 'APROBAR') {
        t.aprobacion = ev;
        if (t.status === 'PENDIENTE_APROBACION' || t.status === 'RECHAZADA') t.status = 'APROBADA';
      } else if (ev.op === 'RECHAZAR') {
        t.rechazo = ev;
        t.status = 'RECHAZADA';
      } else if (ev.op === 'CANCELAR') {
        t.cancelacion = ev;
        t.status = 'CANCELADA';
      } else if (ev.op === 'MIGRAR') {
        const prov = normCont(ev.prov);
        const planta = normCont(ev.planta);
        t.migratedByProv.set(prov, ev);
        if (planta) t.usedPlanta.add(planta);
        t.validJobsMigrated += Array.isArray(ev.validJobs) ? ev.validJobs.length : 0;
        if (Array.isArray(ev.incidentJobs)) {
          ev.incidentJobs.forEach((inc) => {
            t.incidents.push({
              ...inc,
              taskId: t.id,
              asn: t.asn,
              comp: t.comp,
              placas: t.placas,
              prov,
              planta,
              reportedBy: ev.name || ev.emp,
              reportedEmp: ev.emp,
              reportedAt: ev.ts,
              status: 'PENDIENTE',
              resolution: null,
            });
          });
        }
      } else if (ev.op === 'INC_AUTORIZAR') {
        const inc = t.incidents.find((x) => x.id === ev.incId);
        if (inc) {
          inc.status = 'AUTORIZADO';
          inc.resolution = ev;
          t.dupJobsAuthorized++;
        }
      } else if (ev.op === 'INC_DESCARTAR') {
        const inc = t.incidents.find((x) => x.id === ev.incId);
        if (inc) {
          inc.status = 'DESCARTADO';
          inc.resolution = ev;
        }
      } else if (ev.op === 'CERRAR_PARCIAL') {
        t.cierreParcial = ev;
      }
    });

    const out = [...byId.values()];
    out.forEach((t) => {
      t.pendingConts = (t.contenedores || []).filter((c) => !t.migratedByProv.has(normCont(c.prov)));
      t.openIncidents = t.incidents.filter((i) => i.status === 'PENDIENTE');
      t.doneCount = t.migratedByProv.size;
      if (t.status !== 'RECHAZADA' && t.status !== 'CANCELADA') {
        if (t.cierreParcial) {
          t.status = 'CERRADA_PARCIAL';
        } else if (t.aprobacion) {
          if (t.pendingConts.length === 0 && t.openIncidents.length === 0) t.status = 'COMPLETADA';
          else if (t.pendingConts.length === 0 && t.openIncidents.length > 0) t.status = 'PENDIENTE_INCIDENCIAS';
          else if (t.doneCount > 0 || t.claimActive) t.status = 'EN_PROGRESO';
          else t.status = 'APROBADA';
        }
      }
    });

    out.sort((a, b) => (+b.creadoEn || 0) - (+a.creadoEn || 0));
    return out;
  }

  /* ---------- Creación y flujo de aprobación ---------- */
  async function createTask(workDir, spec, autoApprove) {
    const asn = normAsn(spec.asn);
    const comp = normCompSw(spec.comp);
    const placas = normCont(spec.placas);
    if (!asn) throw new Error('Captura el número de ASN.');
    if (!COMPS.includes(comp)) throw new Error('El componente debe ser Switch Ch o Switch Gde.');
    if (!placas) throw new Error('Captura las placas.');
    if (!Array.isArray(spec.contenedores) || !spec.contenedores.length) throw new Error('El Excel no contiene contenedores válidos.');

    const existing = await loadAll(workDir);
    const dup = existing.find((t) => normAsn(t.asn) === asn && normCompSw(t.comp) === comp && t.status !== 'RECHAZADA' && t.status !== 'CANCELADA');
    if (dup) throw new Error(`Ya existe una tarea para el ASN "${asn}" y ${comp} (estado: ${dup.status}).`);

    const now = Date.now();
    const id = `ASN_${safeId(asn)}_${comp === 'Switch Gde' ? 'SWG' : 'SWC'}_${now.toString(36).toUpperCase()}`;
    const def = {
      id,
      asn,
      comp,
      placas,
      archivo: String(spec.archivo || '').trim(),
      nota: String(spec.nota || '').trim(),
      creadoPor: { emp: String((spec.user && spec.user.emp) || '').toUpperCase(), name: (spec.user && spec.user.name) || '' },
      creadoEn: now,
      contenedores: spec.contenedores.map((c) => ({ prov: normCont(c.prov), jobs: c.jobs.map(normJob) })),
      totalCont: spec.contenedores.length,
      totalJobs: spec.contenedores.reduce((a, c) => a + c.jobs.length, 0),
      alertasCarga: spec.alertasCarga || [],
    };
    const d = await rootAsnDir(workDir, true);
    await writeJson(d, `TAREA_${id}.json`, def);

    if (autoApprove && autoApprove.comentario) {
      await appendOp(workDir, def.creadoPor.emp, {
        ev_id: uid('EV'),
        ts: now + 1,
        op: 'APROBAR',
        taskId: id,
        emp: def.creadoPor.emp,
        name: def.creadoPor.name,
        comentario: String(autoApprove.comentario).trim(),
      });
    }
    return def;
  }

  /* ---------- Toma / bloqueo por validador (latido 5 min) ---------- */
  async function claimTask(workDir, taskId, user) {
    const cd = await claimsDir(workDir, true);
    const fname = `CLAIM_${taskId}.json`;
    const dev = devInfo();
    const cur = await readJsonOpt(cd, fname);
    const now = Date.now();
    const emp = String((user && user.emp) || '').toUpperCase();
    const sameHolder = cur && cur.emp === emp && cur.dev === dev.id;
    if (cur && !cur.released && !sameHolder && (now - (+cur.beat || 0) < CLAIM_STALE_MS)) {
      return { ok: false, holder: cur, error: `Esta tarea está en proceso por ${cur.name || cur.emp} (${cur.label || cur.devLabel || cur.dev}).` };
    }
    const next = {
      taskId,
      emp,
      name: (user && user.name) || emp,
      dev: dev.id,
      devLabel: dev.label,
      since: sameHolder ? (cur.since || now) : now,
      beat: now,
      released: false,
    };
    await writeJson(cd, fname, next);
    return { ok: true, claim: next };
  }

  async function heartbeatClaim(workDir, taskId, user) {
    const cd = await claimsDir(workDir, true);
    const fname = `CLAIM_${taskId}.json`;
    const cur = await readJsonOpt(cd, fname);
    const dev = devInfo();
    const emp = String((user && user.emp) || '').toUpperCase();
    if (!cur || cur.released || cur.emp !== emp || cur.dev !== dev.id) return { ok: false, lost: true };
    cur.beat = Date.now();
    await writeJson(cd, fname, cur);
    return { ok: true, claim: cur };
  }

  async function releaseClaim(workDir, taskId, user, forcedBy) {
    const cd = await claimsDir(workDir, false);
    if (!cd) return { ok: true };
    const fname = `CLAIM_${taskId}.json`;
    const cur = await readJsonOpt(cd, fname);
    if (!cur) return { ok: true };
    const dev = devInfo();
    const emp = String((user && user.emp) || '').toUpperCase();
    if (!forcedBy && cur.emp !== emp && cur.dev !== dev.id) return { ok: false };
    cur.released = true;
    cur.releasedAt = Date.now();
    if (forcedBy) cur.releasedBy = forcedBy;
    await writeJson(cd, fname, cur);
    return { ok: true };
  }

  /* ---------- Migración de un contenedor proveedor → ID Planta ---------- */
  async function writeValLines(workDir, emp, lines) {
    if (!lines.length) return '';
    if (!G.QXfiles || !G.QXfiles.appendKind) throw new Error('QXfiles no disponible.');
    const owner = `ASN-${safeId(emp)}`;
    return G.QXfiles.appendKind(workDir, 'Validacion', owner, HEAD_ASN, lines);
  }

  async function migrateContainer(workDir, opt) {
    const { task, prov: prov0, planta: planta0, user, sup, shift, existingMap, nextIdFn, lote } = opt;
    const prov = normCont(prov0);
    const planta = normCont(planta0);
    if (!prov) throw new Error('Escanea el contenedor proveedor.');
    if (!planta) throw new Error('Escanea el ID Planta.');

    const entry = (task.contenedores || []).find((c) => normCont(c.prov) === prov);
    if (!entry) throw new Error(`El contenedor "${prov}" no pertenece a la tarea ASN ${task.asn}.`);
    if (task.migratedByProv.has(prov)) throw new Error(`El contenedor "${prov}" ya fue validado en este embarque (ASN ${task.asn}).`);
    if (task.usedPlanta.has(planta)) throw new Error(`El ID Planta "${planta}" ya fue asignado a otro contenedor en esta tarea (relación 1 a 1).`);

    const max = maxFor(task.comp);
    const counts = new Map(existingMap || []);
    const validJobs = [];
    const incidentJobs = [];
    const ts = Date.now();

    (entry.jobs || []).forEach((j0) => {
      const job = normJob(j0);
      if (!job) return;
      const cur = counts.get(job) || 0;
      if (cur < max) {
        counts.set(job, cur + 1);
        validJobs.push(job);
      } else {
        incidentJobs.push({
          id: uid('INC'),
          job,
          prevCount: cur,
          max,
          reason: `Excede el máximo de ${max} para ${task.comp} (conteo actual: ${cur})`,
        });
      }
    });

    const emp = String((user && user.emp) || '').toUpperCase();
    const name = (user && user.name) || emp;
    const fecha = fFecha(ts), hora = fHora(ts), reg = `${fecha} ${hora}`;
    const motivoBase = `ASN ${task.asn} · Prov ${prov}`;
    const loteN = Number(lote) || Math.floor(ts / 1000) % 1000000;

    const lines = validJobs.map((job) => {
      const id = nextIdFn ? nextIdFn() : Math.floor(ts % 1e9) + Math.floor(Math.random() * 1000);
      return [
        fecha, hora, shift || '', 'Validación', job, planta, task.comp, task.placas,
        loteN, emp, name, sup || '', 'No', id, 'Alta', reg, 'No', motivoBase, task.asn,
      ].map(clean).join('\t');
    });

    let valFile = '';
    if (lines.length) {
      valFile = await writeValLines(workDir, emp, lines);
    }

    const ev = {
      ev_id: uid('EV'),
      ts,
      op: 'MIGRAR',
      taskId: task.id,
      emp,
      name,
      sup: sup || '',
      prov,
      planta,
      validJobs,
      incidentJobs,
      lote: loteN,
      valFile,
    };
    await appendOp(workDir, emp, ev);
    return { ev, valFile, migrated: validJobs.length, incidents: incidentJobs.length };
  }

  /* ---------- Resolución de incidencias (duplicados) ---------- */
  async function resolveIncident(workDir, opt) {
    const { task, inc, action, motivo, user, sup, shift, nextIdFn } = opt;
    const mot = String(motivo || '').trim();
    if (!mot) throw new Error('El motivo es obligatorio.');
    const emp = String((user && user.emp) || '').toUpperCase();
    const name = (user && user.name) || emp;
    const ts = Date.now();

    if (action === 'autorizar') {
      const fecha = fFecha(ts), hora = fHora(ts), reg = `${fecha} ${hora}`;
      const id = nextIdFn ? nextIdFn() : Math.floor(ts % 1e9) + Math.floor(Math.random() * 1000);
      const line = [
        fecha, hora, shift || '', 'Validación', inc.job, inc.planta, task.comp, task.placas,
        '', emp, name, sup || '', 'No', id, 'Alta', reg, 'Sí', `ASN ${task.asn} · Prov ${inc.prov} · ${mot}`, task.asn,
      ].map(clean).join('\t');
      await writeValLines(workDir, emp, [line]);
      await appendOp(workDir, emp, {
        ev_id: uid('EV'),
        ts,
        op: 'INC_AUTORIZAR',
        taskId: task.id,
        incId: inc.id,
        emp,
        name,
        motivo: mot,
        prov: inc.prov,
        planta: inc.planta,
        job: inc.job,
      });
      return { ok: true, action: 'autorizar' };
    }
    await appendOp(workDir, emp, {
      ev_id: uid('EV'),
      ts,
      op: 'INC_DESCARTAR',
      taskId: task.id,
      incId: inc.id,
      emp,
      name,
      motivo: mot,
    });
    return { ok: true, action: 'descartar' };
  }

  const STATUS_LBL = {
    PENDIENTE_APROBACION: 'Por aprobar',
    RECHAZADA: 'Rechazada',
    CANCELADA: 'Cancelada',
    APROBADA: 'Aprobada · Disponible',
    EN_PROGRESO: 'En proceso',
    PENDIENTE_INCIDENCIAS: 'Pendiente de incidencias',
    COMPLETADA: 'Completada',
    CERRADA_PARCIAL: 'Cerrada parcial',
  };

  G.QXAsn = {
    DIR, CLAIM_DIR, COMPS, CLAIM_STALE_MS, HEAD_ASN, STATUS_LBL,
    maxFor, normCompSw, normJob, normCont, normAsn, fDT, uid,
    parseExcel, countExistingByJob, computeAlerts,
    loadAll, createTask, appendOp,
    claimTask, heartbeatClaim, releaseClaim,
    migrateContainer, resolveIncident,
  };
})(window);
