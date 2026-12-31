/*! QORVEX MOBILE · © 2026 CH Industrial Solutions · Todos los derechos reservados. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   QORVEX MOBILE · CAPTURAS EN TXT (carpeta compartida "Data Base")
   - V 14.5: cada USUARIO tiene sus archivos (uno por mes y por tipo), en la
     carpeta de su tipo; no importa en qué tableta o PC capture:
       Validation\Validacion_25164_2026-12.txt · Sequence\Secuencia_25164_2026-12.txt
       Returns\Devolucion_… · Delivery\Entrega_… · Moves\Movimientos_…
     Los de antes (Validacion_TAB1_…, en la raíz) se siguen leyendo; las
     ediciones de esos registros se agregan al archivo de donde vienen.
     Texto separado por tabulador (UTF-8), primera línea = encabezados.
   - Un usuario, un equipo: Ajustes\Sesiones\<No. empleado>.json (ver QXses).
   - Copia local de todo lo escrito (IndexedDB, 45 días): si un TXT se dañó o
     OneDrive lo regresó a una versión vieja, las líneas que faltan se reenvían.
   - Nunca se reescribe un archivo: cada movimiento AGREGA una línea al final
     con su ID y Movimiento (Alta / Edición / Baja). Al leer, el último
     movimiento de cada ID es el que vale.
   - Lee Config_QORVEX.json (lo escribe QORVEX Manager): turnos, metas, días
     laborables, festivos, supervisores y usuarios.
   - Si no se puede escribir (sin permiso, sin red), lo capturado queda en
     "pendientes" en la tableta y se reintenta; nunca se pierde.
   ===================================================================== */
(function () {
  const HEAD = ['Fecha', 'Hora', 'Turno', 'Tipo', 'Job', 'Contenedor', 'Componente', 'Placas', 'Lote', 'No. Empleado', 'Nombre', 'Supervisor', 'Editado', 'ID', 'Movimiento', 'Registrado', 'Duplicado', 'Motivo'];
  const SIGF = ['Fecha', 'Hora', 'Turno', 'Job', 'Contenedor', 'Componente', 'Placas', 'Lote', 'No. Empleado', 'Nombre', 'Supervisor', 'Editado'];
  const ROLES = { validacion: { t: 'Validación', pre: 'Validacion' }, secuencia: { t: 'Secuencia', pre: 'Secuencia' }, devolucion: { t: 'Devolución', pre: 'Devolucion' }, entrega: { t: 'Entrega', pre: 'Entrega' } };
  const KX = { snap: 'vm_tsnap', last: 'vm_xlast', xpend: 'vm_tpend', cfg: 'vm_qcfg' };
  const CFG_FILE = 'Config_QORVEX.json';
  const supported = () => typeof window.showDirectoryPicker === 'function';
  const nh = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const X = { dir: null, state: 'off', msg: '', last: null, busy: false, again: false, cache: [], counts: {}, sigs: {}, files: { validacion: [], secuencia: [], devolucion: [], entrega: [] }, cfg: null, others: [], ent: new Set(), entx: new Set(), entxMap: new Map(), entAt: 0, plan: null, planAt: '' };
  window.QX = X;
  const jget = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const jset = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };

  /* ---------- IndexedDB (recordar la carpeta) ---------- */
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open('qorvex-mobile', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function kv(k, v) {
    let db; try { db = await idb(); } catch (e) { QXcarpeta.warnStore(e); throw e; } // V 13.07: aviso visible
    const val = v && v._qxNativeDir ? { __qxNativeDir: true, path: v._nativePath } : v;
    const raw = await new Promise((res, rej) => {
      const t = db.transaction('kv', v === undefined ? 'readonly' : 'readwrite'), s = t.objectStore('kv');
      const q = v === undefined ? s.get(k) : s.put(val, k);
      q.onsuccess = () => res(v === undefined ? q.result : true); q.onerror = () => rej(q.error);
    });
    if (v === undefined && raw && raw.__qxNativeDir && raw.path && window.QorvexNative && QorvexNative.dirHandle) {
      return QorvexNative.dirHandle(raw.path);
    }
    return raw;
  }

  /* ---------- Formato de línea ---------- */
  const clean = (v) => String(v ?? '').replace(/[\t\r\n]+/g, ' ').trim();
  const toLine = (a) => a.map(clean).join('\t');
  const monthTag = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const QF = window.QXfiles;
  const meId = () => (typeof ME !== 'undefined' && ME ? QF.safeId(ME.emp) : '');
  const devLabel = () => QF.device().label;
  /** Dueño (archivo) de un registro: el de donde se leyó, o quien lo capturó */
  const ownOf = (r) => r.own || QF.safeId(r.emp) || meId() || 'SIN-USUARIO';
  const fileOf = (k, d) => `${QF.FOLDER[ROLES[k].pre]}\\${QF.fileName(ROLES[k].pre, meId() || 'USUARIO', d || new Date())}`;
  const typeOf = (r) => (ROLES[r.type] ? r.type : 'validacion');
  const rowObj = (r) => { const o = recRow(r, false); o['ID'] = r.id; o['Tipo'] = ROLES[typeOf(r)].t; o['Motivo'] = r.motivo || ''; return o; };
  const lineOf = (r, mov) => { const o = rowObj(r); o['Movimiento'] = mov; o['Registrado'] = fDT(Date.now()); return toLine(HEAD.map((h) => o[h] ?? '')); };
  const sig = (r) => { const o = rowObj(r); return JSON.stringify(SIGF.map((h) => String(o[h] ?? ''))); };
  const keyOf = (r) => { const o = rowObj(r); return [o['Fecha'], o['Hora'], o['Job'], o['Contenedor'], o['Componente'], o['No. Empleado']].map((v) => String(v ?? '').trim().toUpperCase()).join('|'); };
  /** Locales que aún NO están en el TXT, contando repetidos (Switch: el mismo job puede ir hasta 5 veces en la misma caja) */
  function notIn(local, fileRecs) {
    const cnt = new Map(); fileRecs.forEach((r) => { const k = keyOf(r); cnt.set(k, (cnt.get(k) || 0) + 1); });
    return local.filter((r) => { const k = keyOf(r), n = cnt.get(k) || 0; if (n > 0) { cnt.set(k, n - 1); return false; } return true; });
  }
  function tsOf(f, h) {
    const m = String(f ?? '').match(/(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})/); if (!m) return Date.now();
    const [a, b, c] = m.slice(1).map(Number), d = a > 31 ? new Date(a, b - 1, c) : new Date(c < 100 ? 2000 + c : c, b - 1, a);
    const t = String(h ?? '').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/); if (t) d.setHours(+t[1], +t[2], +(t[3] || 0), 0);
    return d.getTime();
  }
  function recOf(o, type) {
    const g = (h) => String(o[nh(h)] ?? '').trim(), ed = g('Editado'), mE = ed.match(/\((\d+)\)/);
    return { id: Number(g('ID')), ts: tsOf(g('Fecha'), g('Hora')), emp: g('No. Empleado').toUpperCase(), name: g('Nombre'), comp: g('Componente') === 'Harness' ? 'Arnés' : g('Componente'),
      plates: g('Placas').toUpperCase(), cont: g('Contenedor').toUpperCase(), job: g('Job').toUpperCase(), lote: Number(g('Lote')) || 0, ses: '', type, shift: g('Turno') || undefined, sup: g('Supervisor'),
      ed: /^s[ií]/i.test(ed) ? (mE ? +mE[1] : 1) : 0, del: null, src: 'txt', motivo: g('Motivo'), asn: g('ASN') };
  }

  /* ---------- Pendientes: capturas nuevas, ediciones y bajas ---------- */
  const MAXCH = 300;
  const EXP_DAYS = 7;
  function pending() {
    const snap = jget(KX.snap, { folder: '', ids: {} });
    const ops = { validacion: [], secuencia: [], devolucion: [], entrega: [] }, seen = new Set();
    // V 14.5: un registro del TXT se identifica por tipo + dueño (archivo) + ID dentro de ese archivo
    const fkey = (t, r) => `${t}|${r.own || devName() || ''}|${r.fid != null ? r.fid : r.id}`;
    (S.recs || []).forEach((r) => {
      if (r.src === 'txt') {
        const o = X.sigs[r.id]; if (!o) return;
        if (r.del) { ops[o.t].push({ op: 'del', id: r.id, r }); seen.add(fkey(o.t, r)); }
        else if (sig(r) !== o.s) { ops[o.t].push({ op: 'edit', id: r.id, r }); seen.add(fkey(o.t, r)); }
        return;
      }
      if (r.del || r.exp || snap.ids[`${typeOf(r)}|${ownOf(r)}|${r.id}`]) return;
      ops[typeOf(r)].push({ op: 'add', id: r.id, r });
    });
    // ediciones guardadas aparte (las de versiones anteriores no traen dueño: eran del TXT de este equipo)
    jget(KX.xpend, []).filter((p) => p && p.r && typeOf(p.r) === p.t).forEach((p) => { const k = fkey(p.t, p.r); if (!seen.has(k)) { ops[p.t].push({ op: p.op, id: p.r.id, r: p.r }); seen.add(k); } });
    return ops;
  }
  const pendN = () => { const p = pending(); return p.validacion.length + p.secuencia.length + p.devolucion.length + p.entrega.length; };

  /* ---------- Archivos (V 14.5: por usuario, en Validation / Sequence / Returns / Delivery) ---------- */
  const FCACHE = new Map(); // archivo → { lm, sz, P } : no se vuelve a leer lo que no cambió
  async function readParsed(f) {
    const file = await f.handle.getFile(), ck = `${f.inRoot ? '' : QF.FOLDER[f.kind] + '/'}${f.name}`;
    let e = FCACHE.get(ck);
    if (!e || e.lm !== file.lastModified || e.sz !== file.size) { e = { lm: file.lastModified, sz: file.size, P: QF.parse(await file.text()) }; FCACHE.set(ck, e); }
    return e.P;
  }
  const regTs = (v) => (/\d{1,4}[\/\-.]\d{1,2}[\/\-.]\d{1,4}/.test(String(v || '')) ? tsOf(v, v) : 0); // «Registrado» → marca de tiempo (0 si no trae)
  /** Lee todos los TXT de un tipo (todos los usuarios y los de versiones anteriores) y aplica los movimientos por dueño */
  async function readType(k) {
    const pre = ROLES[k].pre, groups = QF.byOwner(await QF.listKind(X.dir, pre));
    const recs = [], raw = new Map(), mine = [], files = []; let lines = 0, bad = 0;
    for (const [own, list] of groups) {
      const fold = new Map(), seen = new Set(), R = { ids: new Set(), last: new Map(), keys: new Set() };
      for (const f of list) {
        let P; try { P = await readParsed(f); } catch (e) { if (QF.isNF(e)) continue; throw e; }
        bad += P.bad; files.push(f.name); if (own === meId()) mine.push(`${f.inRoot ? '' : QF.FOLDER[pre] + '\\'}${f.name}`);
        const head = P.head.map(nh), iId = head.indexOf('id'), iMov = head.indexOf('movimiento'), iReg = head.indexOf('registrado');
        P.rows.forEach((c) => {
          const key = QF.rowKey(c, P.nData); if (seen.has(key)) return; seen.add(key); // copia en conflicto: misma línea
          lines++; R.keys.add(fullKey(c));
          const id = String(c[iId] ?? '').trim(); if (!id) return;
          R.ids.add(id); const t = regTs(c[iReg]); if (t > (R.last.get(id) || 0)) R.last.set(id, t);
          const o = {}; head.forEach((h, i) => { o[h] = c[i] ?? ''; });
          if (nh(c[iMov]) === 'baja') fold.delete(id); else { fold.delete(id); fold.set(id, o); }
        });
      }
      raw.set(own, R);
      fold.forEach((o) => { const r = recOf(o, k); r.own = own; r.fid = r.id; recs.push(r); });
    }
    X.files[k] = mine;
    return { recs, lines, files, raw, bad };
  }

  /* ---------- V 14.1: Cambio de contenedor (Moves\Movimientos_<usuario>_<aaaa-mm>.txt, solo se agregan líneas) ---------- */
  const MOV_HEAD = ['Fecha', 'Hora', 'Turno', 'Tipo', 'Componente', 'Job', 'Origen', 'Destino', 'No. Empleado', 'Nombre', 'Supervisor', 'Equipo'];
  async function readMoves() {
    const out = [];
    for (const [, list] of QF.byOwner(await QF.listKind(X.dir, 'Movimientos'))) {
      const G = await QF.readGroup(list);
      G.items.forEach(({ head: hd, row: c }) => {
        const head = hd.map(nh), at = (cc, k) => String(cc[head.indexOf(k)] ?? '').trim();
        const [d, mo, y] = at(c, 'fecha').split('/'); const ts = Date.parse(`${y}-${mo}-${d}T${at(c, 'hora') || '00:00:00'}`) || 0;
        out.push({ ts, fecha: at(c, 'fecha'), hora: at(c, 'hora'), type: nh(at(c, 'tipo')).startsWith('secu') ? 'secuencia' : 'validacion', comp: at(c, 'componente'), job: at(c, 'job').toUpperCase(), from: at(c, 'origen').toUpperCase(), to: at(c, 'destino').toUpperCase(), emp: at(c, 'noempleado'), name: at(c, 'nombre'), dev: at(c, 'equipo') });
      });
    }
    out.sort((a, b) => a.ts - b.ts);
    X.moves = out;
  }
  /** Guarda movimientos (cada uno: {type, comp, job, from, to}) en el TXT del mes del usuario */
  X.saveMoves = async (list) => {
    if (!X.dir) throw new Error('Conecta la carpeta Data Base para guardar el cambio de contenedor.');
    if (!(await perm(X.dir, true))) throw new Error('Sin permiso de escritura en la carpeta.');
    const now = new Date(), p2 = (n) => String(n).padStart(2, '0');
    const fecha = `${p2(now.getDate())}/${p2(now.getMonth() + 1)}/${now.getFullYear()}`, hora = `${p2(now.getHours())}:${p2(now.getMinutes())}:${p2(now.getSeconds())}`;
    const lines = list.map((m) => toLine([fecha, hora, shiftOf(now.getTime()), m.type === 'secuencia' ? 'Secuencia' : 'Validación', m.comp, m.job, m.from, m.to, ME.emp, ME.name, window.supTxt ? supTxt() : '', devLabel()]));
    const name = await QF.appendKind(X.dir, 'Movimientos', meId(), MOV_HEAD, lines, now);
    try { await QF.jAdd(lines.map((line) => ({ kind: 'Movimientos', owner: meId(), line }))); } catch (e) { console.warn('copia local', e); }
    await readMoves();
    return `${QF.FOLDER.Movimientos}\\${name}`;
  };

  /** Entregas.xlsx (hoja Form1, columna F = caja o rack entregado): para saber qué devoluciones siguen abiertas */
  async function readEntregas() {
    if (typeof XLSX === 'undefined') return;
    let fh; try { fh = await X.dir.getFileHandle('Entregas.xlsx'); } catch (e) { X.entx = new Set(); X.entxMap = new Map(); X.entAt = 0; return; }
    const f = await fh.getFile(); if (f.lastModified === X.entAt) return;
    let rows = null;
    if (window.QorvexEngine && window.QorvexEngine.readXlsx && fh._nativePath) {
      try {
        const res = await window.QorvexEngine.readXlsx(fh);
        if (res && res.ok && res.data) {
          const sn = res.data.Form1 ? 'Form1' : (res.sheets && res.sheets[0]);
          rows = sn ? (res.data[sn] || []) : [];
        }
      } catch (err) { console.warn('QorvexEngine.readXlsx Entregas fallback JS:', err); }
    }
    if (!rows) {
      const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets.Form1 || wb.Sheets[wb.SheetNames[0]];
      rows = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) : [];
    }
    X.entxMap = new Map(); rows.slice(1).forEach((r) => { const id = String(r[5] ?? '').trim().toUpperCase(); if (id) X.entxMap.set(id, { fecha: typeof r[2] === 'number' ? fDT(Math.round((r[2] - 25569) * 864e5) + new Date().getTimezoneOffset() * 60000) : String(r[2] ?? ''), name: String(r[4] ?? '').trim() }); });
    X.entx = new Set(X.entxMap.keys()); X.entAt = f.lastModified;
  }
  /** V 14.6: contenedores entregados = Entregas.xlsx (opción 1) + entregas por contenedor de QORVEX (opción 2) */
  X.entUnion = () => { X.ent = new Set([...(X.entx || []), ...((window.QXentc && QXentc.state.map.keys()) || [])]); return X.ent; };
  async function readEntCont() {
    if (!window.QXentc) return;
    await QXentc.read(X.dir);
  }
  /** Jobs del Plan General (columna B) para validar las entregas por job */
  async function readPlan() {
    if (typeof XLSX === 'undefined') return;
    let hit = null;
    // V 13.08: el Manager guarda el Planes en Planes_Generales.txt (tiene prioridad); si no existe, el Excel de antes
    for await (const [n, h] of X.dir.entries()) if (h.kind === 'file' && (/^planes_generales\.txt$/i.test(n) || (/^planes?.*\.xls[xmb]?$/i.test(n) && !(hit && /\.txt$/i.test(hit.n)) && (!hit || /general/i.test(n))))) hit = { n, h };
    if (!hit) { X.plan = null; X.planCia = null; return; }
    const f = await hit.h.getFile(), sig = `${hit.n}|${f.lastModified}|${f.size}`; if (sig === X.planAt) return;
    let rows;
    if (/\.txt$/i.test(hit.n)) rows = (await f.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split('\t'));
    else {
      if (window.QorvexEngine && window.QorvexEngine.readXlsx && hit.h._nativePath) {
        try {
          const res = await window.QorvexEngine.readXlsx(hit.h);
          if (res && res.ok && res.data && res.sheets && res.sheets[0]) rows = res.data[res.sheets[0]] || [];
        } catch (err) { console.warn('QorvexEngine.readXlsx Plan fallback JS:', err); }
      }
      if (!rows) { const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }), ws = wb.Sheets[wb.SheetNames[0]]; rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }); }
    }
    X.plan = new Set(rows.slice(1).map((r) => normJob(r[1])).filter(Boolean)); X.planAt = sig;
    // V 13.07.02: CIA de cada job (columna D «Cia», o la que se llame Cia) para la ayuda visual al escanear
    const hd = (rows[0] || []).map((h) => String(h).trim().toLowerCase()), ci = hd.indexOf('cia') >= 0 ? hd.indexOf('cia') : 3;
    X.planCia = new Map(); rows.slice(1).forEach((r) => { const j = normJob(r[1]); if (j && !X.planCia.has(j)) X.planCia.set(j, String(r[ci] ?? '').trim()); });
    if (window.QXayuda) QXayuda.recheck();
  }
  const normJob = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d ? d.slice(-6).padStart(6, '0') : String(v ?? '').trim().toUpperCase(); };
  window.QXnormJob = normJob;
  /* ---------- V 14.5: copia local (IndexedDB) → reenvía lo que falte en los TXT ---------- */
  /** Clave de una línea sin el código de verificación ni columnas vacías al final (igual en el archivo y en la copia local) */
  const fullKey = (c) => { const a = c.map((v) => String(v ?? '').trim()); if (a.length && /^v\d+:[0-9a-f]+$/i.test(a[a.length - 1])) a.pop(); while (a.length && a[a.length - 1] === '') a.pop(); return a.join('\t'); };
  const FOL_HEAD = ['Folio', 'Fecha', 'Hora', 'Job', 'Componente', 'Entrega', 'Recibe', 'Capturo'];
  /** Líneas que ESTE equipo escribió (últimos 45 días) y ya no están en el archivo de su dueño:
      el TXT se dañó, se borró o OneDrive lo regresó a una versión vieja. Se agregan de nuevo. */
  async function restoreJournal(cur) {
    let J; try { J = await QF.jAll(); } catch (e) { return 0; }
    if (!J.length) return 0;
    const KOF = {}; Object.entries(ROLES).forEach(([k, R]) => { KOF[R.pre] = k; });
    const groups = new Map();
    J.forEach((e) => { if (!e || !e.kind || !e.owner || !e.line) return; const g = `${e.kind}|${e.owner}`; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e.line); });
    const iId = HEAD.indexOf('ID'), iReg = HEAD.indexOf('Registrado');
    let n = 0;
    for (const [g, lines] of groups) {
      const [kind, owner] = g.split('|'), k = KOF[kind];
      let R = null, keys, head;
      if (k) {
        R = cur[k].raw.get(owner) || { ids: new Set(), last: new Map(), keys: new Set() }; head = HEAD;
        keys = R.keys;
      } else if (kind === 'Movimientos' || kind === 'Foleado' || kind === 'EntregaCont') {
        const G = await QF.readGroup((await QF.listKind(X.dir, kind)).filter((f) => f.owner === owner && f.base !== 'Material_Foleado.txt'));
        keys = new Set(G.items.map((it) => fullKey(it.row))); head = kind === 'Movimientos' ? MOV_HEAD : kind === 'EntregaCont' ? QXentc.HEAD : FOL_HEAD;
      } else continue;
      const miss = [...new Set(lines)].filter((l) => {
        const c = l.split('\t'); if (keys.has(fullKey(c))) return false;
        if (!R) return true;
        const id = String(c[iId] ?? '').trim(); if (!id || !R.ids.has(id)) return true; // el registro ya no está: se recupera
        return regTs(c[iReg]) > (R.last.get(id) || 0); // solo si es más nueva que lo que trae el archivo
      });
      if (!miss.length) continue;
      if (miss.length > 5000) { console.warn('copia local: demasiadas líneas por recuperar', g, miss.length); continue; }
      await QF.appendKind(X.dir, kind, owner, head, miss);
      n += miss.length;
    }
    return n;
  }

  /* ---------- Configuración de QORVEX Manager ---------- */
  // V 14.9.23: supervisores también desde las cuentas QORVEX compartidas (usuarios/cuentas): Admin master y quien tenga
  // puesto Supervisor o Administrador aprobado en Manager o en Mobile, aunque Manager aún no lo haya guardado en Config_QORVEX.json
  // V 14.9.26: la regla es la del catálogo común (QXAuth.esSupervisor): incluye también a los de Surtido
  const supRolCuenta = (a) => {
    if (a.rol_global === 'admin_master') return 'admin';
    const p = a.permisos || {}, r = (k) => (p[k] && p[k].estado === 'aprobado' ? p[k].rol || '' : '');
    return [r('mobile'), r('motor')].find((x) => QXperm.isSupRole(x)) || '';
  };
  async function readCentralSups() {
    const root = X.rootDir || X.dir;
    if (!window.QXAuth || !root) { X.cSup = null; return; }
    try {
      const accs = await QXAuth.listAccounts(root);
      X.cSup = {
        known: new Set(accs.map((a) => String(a.usuario).toUpperCase())),
        list: accs.filter((a) => (QXAuth.esSupervisor ? QXAuth.esSupervisor(a) : a.activo !== false && (a.estado_cuenta || 'activo') === 'activo' && supRolCuenta(a)))
          .map((a) => ({ emp: String(a.usuario).toUpperCase(), name: a.nombre || a.usuario, active: true }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name), 'es'))
      };
    } catch (e) { console.warn('cuentas QORVEX (supervisores)', e); X.cSup = null; }
  }
  /** V 14.9.26: permisos por rol comunes (QORVEX/usuarios/permisos_rol.json → mm); mandan sobre los de Config_QORVEX.json */
  async function leePermsCentral() {
    if (!window.QXAuth || !X.rootDir) { X.prMM = null; return; }
    try { const pr = await QXAuth.leerPermisosRol(X.rootDir); X.prMM = pr && pr.mm ? pr.mm : null; } catch (e) { console.warn('permisos_rol.json', e); }
  }
  window.QXrefrescaCentral = async () => { await readCentralSups(); await leePermsCentral(); if (X.cfg) applyConfig(X.cfg); };
  async function readConfig() {
    await readCentralSups(); await leePermsCentral();
    try {
      const raw = await QXcarpeta.cfgRead(X.dir); // V 13.07: Data Base\Ajustes (o la raíz de versiones anteriores)
      if (!raw) { const nf = new Error('sin config'); nf.name = 'NotFoundError'; throw nf; }
      const c = JSON.parse(raw.text);
      if (!X.prMM && c.perms && X.rootDir && window.QXAuth) { try { await QXAuth.guardarPermisosRol(X.rootDir, { mm: QXperm.norm(c.perms) }, 'Mobile (de Config_QORVEX.json)'); X.prMM = QXperm.norm(c.perms); } catch (e) { /* sin permiso de escritura */ } }
      X.seal = await QXsec.sealCheck(c); X.tamper = false; X.sealBad = X.seal === 'mal'; X.master = await QXsec.readMaster(X.dir);
      applyConfig(c); jset(KX.cfg, c);
    } catch (e) {
      if (e && e.name === 'NotFoundError') { // carpeta nueva: se empieza de cero, también los usuarios
        X.cfg = null; jset(KX.cfg, null);
        const cfg = lsGet(K.cfg, null) || JSON.parse(JSON.stringify(DEF_CFG));
        delete cfg.fromMotor; cfg.supervisors = X.cSup ? X.cSup.list.slice() : []; cfg.holidays = []; cfg.shifts = JSON.parse(JSON.stringify(DEF_CFG.shifts));
        S.users = [];
        try { localStorage.setItem(K.cfg, JSON.stringify(cfg)); localStorage.setItem(K.users, JSON.stringify(S.users)); } catch (x) {}
        S.cfg = cfg;
      } else console.warn('Config_QORVEX.json', e);
    }
  }
  const masterUser = () => null; // V 13.05: ya no hay cuenta fija (ver Admin master en Data Base\Seguridad)
  window.QXmaster = masterUser;
  const DEF_Q = () => ({ version: 1, updated: '', by: '', brand: { wall: 1, logos: [] }, shifts: [
    { n: 'Día', s: '07:00', e: '15:00', days: [1, 2, 3, 4, 5], goals: { val: { jobs: 0, cont: 0 }, seq: { jobs: 0, cont: 0 } } },
    { n: 'Tarde', s: '15:00', e: '22:30', days: [1, 2, 3, 4, 5], goals: { val: { jobs: 0, cont: 0 }, seq: { jobs: 0, cont: 0 } } },
    { n: 'Noche', s: '22:30', e: '07:00', days: [1, 2, 3, 4, 5], goals: { val: { jobs: 0, cont: 0 }, seq: { jobs: 0, cont: 0 } } }],
    supervisors: [], users: [], holidays: [], motor: { idleMin: 30 } });
  /** Usuarios creados o cambiados en la tableta → Config_QORVEX.json (así el Manager y las otras tabletas los ven) */
  const usig = (a) => JSON.stringify(a.map((u) => [u.emp, u.name, u.role === 'verificador' ? 'v' : 'a', u.pw, u.active !== false, !!u.must]).sort());
  async function pushUsers() {
    if (!X.dir || !(await perm(X.dir, false))) return;
    let ch = false;
    await cfgEdit((c) => {
      lsGet(K.users, []).forEach((u) => {
        const cu = (c.users || []).find((x) => x.emp === u.emp);
        if (cu && u.pw && (u.pwAt || 0) > (cu.pwAt || 0)) { Object.assign(cu, { pw: u.pw, pwAt: u.pwAt, must: !!u.must }); ch = true; }
      });
      return ch;
    });
  }
  /** Lee Config_QORVEX.json más reciente, aplica un cambio y lo vuelve a escribir (crea el archivo si no existe) */
  async function cfgEdit(fn) {
    if (!X.dir) throw new Error('Primero conecta la carpeta Data Base');
    if (!(await perm(X.dir, true))) throw new Error('Sin permiso para escribir en la carpeta');
    // V 14.5: si otro equipo la cambió al mismo tiempo, se vuelve a leer y se aplica el cambio otra vez (hasta 3 intentos)
    let c;
    for (let intento = 1; ; intento++) {
    let base = 0;
    { const raw = await QXcarpeta.cfgRead(X.dir); c = raw ? JSON.parse(raw.text) : DEF_Q(); base = raw && raw.where !== 'raiz' && !raw.fromBak ? raw.lastModified : 0; }
    c.users = c.users || []; c.brand = c.brand || { wall: 1, logos: [] };
    const permsBefore = JSON.stringify(c.perms === undefined ? null : c.perms);
    if ((await fn(c)) === false) return c;
    // V 14.4: los permisos por rol solo los cambia el Admin master
    if (!isMaster() && JSON.stringify(c.perms === undefined ? null : c.perms) !== permsBefore) { const p = JSON.parse(permsBefore); if (p === null) delete c.perms; else c.perms = p; }
    c.updated = new Date().toISOString(); c.by = `QORVEX MOBILE · ${devLabel()}${ME ? ' · ' + ME.name : ''}`;
    X.master = await QXsec.readMaster(X.dir); QXsec.enforceMaster(c.users, X.master);
    delete c.sello; c.sello = await QXsec.seal(c); X.seal = 'ok'; X.sealBad = false;
    try { await QXcarpeta.cfgWrite(X.dir, JSON.stringify(c, null, 2), { base }); break; } // Data Base\Ajustes\Config_QORVEX.json
    catch (e) { if (e && e.name === 'QXConflict' && intento < 3) { await new Promise((r) => setTimeout(r, 400 * intento)); continue; } throw e; }
    }
    X.cfg = c; jset(KX.cfg, c); applyConfig(c);
    return c;
  }
  window.QXcfgEdit = cfgEdit;
  let pTmr = null;
  const schedulePush = () => { clearTimeout(pTmr); pTmr = setTimeout(() => pushUsers().catch((e) => toast(`No se pudo guardar el usuario en la carpeta: ${explain(e)}`, 'warn', 6000)), 300); };
  function applyConfig(c) {
    if (!c || !Array.isArray(c.shifts)) return;
    if (X.prMM) c.perms = X.prMM; // V 14.9.26: permisos por rol comunes
    if (X.master) QXsec.enforceMaster(c.users = c.users || [], X.master); // V 13.05: el Admin master conserva rol y contraseña
    X.cfg = c;
    const cfg = lsGet(K.cfg, null) || JSON.parse(JSON.stringify(DEF_CFG));
    cfg.shifts = c.shifts.map((x) => ({ n: x.n, s: x.s, e: x.e, days: x.days || [1, 2, 3, 4, 5], gv: +(x.goals?.val?.jobs) || 0, gs: +(x.goals?.seq?.jobs) || 0, gvc: +(x.goals?.val?.cont) || 0, gsc: +(x.goals?.seq?.cont) || 0 }));
    // V 14.4: supervisores = usuarios con rol Supervisor o Administrador (más los de la lista anterior mientras el Manager no la migre)
    { const ad = (c.users || []).filter((u) => QXperm.isSupRole(u.role) && u.active !== false && u.status !== 'pendiente').map((u) => ({ emp: String(u.emp).toUpperCase(), name: u.name, active: true }));
      (c.supervisors || []).filter((x) => x.active !== false && !ad.some((a) => a.emp === String(x.emp).toUpperCase())).forEach((x) => ad.push({ emp: String(x.emp).toUpperCase(), name: x.name, active: true }));
      // V 14.9.23: quien tiene cuenta QORVEX se decide por su cuenta (se agrega si es Supervisor / Admin, se quita si ya no)
      if (X.cSup) { const k = X.cSup.known; cfg.supervisors = ad.filter((a) => !k.has(a.emp)).concat(X.cSup.list); cfg.supervisors.sort((a, b) => String(a.name).localeCompare(String(b.name), 'es')); }
      else cfg.supervisors = ad; }
    cfg.holidays = c.holidays || []; cfg.fromMotor = c.updated || 'sí';
    try { localStorage.setItem(K.cfg, JSON.stringify(cfg)); } catch (e) {}
    S.cfg = cfg;
    // usuarios: los de la carpeta (Config_QORVEX.json) son los que valen en esta tableta
    const loc = lsGet(K.users, []);
    const next = (c.users || []).filter((cu) => cu.status !== 'pendiente' && String(cu.emp || '').trim().toUpperCase() !== MASTER).map((cu) => {
      const emp = String(cu.emp || '').trim().toUpperCase(), l = loc.find((x) => x.emp === emp);
      const puesto = QXperm.roleOf(cu.role); // V 14.4: Administrador · Supervisor · Capturista · Validador
      const u = { emp, name: cu.name, role: puesto === 'admin' ? 'admin' : 'verificador', pw: cu.pw, pwAt: cu.pwAt || 0, active: cu.active !== false, must: !!cu.must, created: (l && l.created) || Date.now(), last: (l && l.last) || null, cfg: true, puesto };
      if (l && (l.pwAt || 0) > (cu.pwAt || 0)) Object.assign(u, { pw: l.pw, pwAt: l.pwAt, must: !!l.must });
      return u;
    }).filter((u) => u.emp && u.pw);
    // V 14.9.24: las cuentas QORVEX que entraron aquí siguen aunque Manager aún no las guarde en Config_QORVEX.json
    loc.filter((l) => l.central && !next.some((n) => n.emp === l.emp)).forEach((l) => next.push(l));
    try { localStorage.setItem(K.users, JSON.stringify(next)); } catch (e) {}
    S.users = next;
    cfg.wall = c.brand && +c.brand.wall === 2 ? 2 : 1; try { localStorage.setItem(K.cfg, JSON.stringify(cfg)); localStorage.setItem('qx_wall', cfg.wall); } catch (e) {}
  }

  /* ---------- Sincronización ---------- */
  async function perm(h, ask) {
    if (!h) return false;
    const o = { mode: 'readwrite' };
    if ((await h.queryPermission(o)) === 'granted') return true;
    return ask ? (await h.requestPermission(o)) === 'granted' : false;
  }
  async function sync(opts = {}) {
    if (X.busy) { X.again = true; return; }
    if (!X.dir) { setState('off'); return; }
    X.busy = true; setState('busy');
    try {
      if (!(await perm(X.dir, !!opts.ask))) { setState('perm'); return; }
      await readConfig();
      loadAll();
      const ops = pending();
      const nCh = ops.validacion.concat(ops.secuencia, ops.devolucion, ops.entrega).filter((o) => o.op !== 'add').length;
      if (nCh > MAXCH) throw new Error(`Se intentan cambiar ${nCh} filas de golpe; por seguridad el tope es ${MAXCH}. No se aplicó nada.`);
      const failed = [];
      let cur = {};
      for (const k of Object.keys(ROLES)) cur[k] = await readType(k);
      X.others = []; // V 14.5: las capturas de todos los usuarios ya vienen en S.recs
      try { await readMoves(); } catch (e) { console.warn('Movimientos', e); }
      try { await readEntregas(); } catch (e) { console.warn('Entregas.xlsx', e); }
      try { await readEntCont(); } catch (e) { console.warn('EntregaCont', e); }
      X.entUnion();
      try { await readPlan(); } catch (e) { console.warn('Plan', e); }
      // V 14.5: copia local → reenvía lo que falte (cada 10 min o al pedirlo)
      if (opts.ask || !X.jAt || Date.now() - X.jAt > 10 * 60000) {
        try {
          const n = await restoreJournal(cur); X.jAt = Date.now();
          if (n) { X.restored = (X.restored || 0) + n; toast(`Se recuperaron ${fmtN(n)} línea(s) que faltaban en los TXT (copia local de este equipo).`, 'warn', 8000); for (const k of Object.keys(ROLES)) cur[k] = await readType(k); try { await readEntCont(); X.entUnion(); } catch (x) { console.warn('EntregaCont', x); } }
        } catch (e) { failed.push(`Copia local: ${explain(e)}`); }
      }
      // siguiente ID: mayor que todos los de la carpeta (cada usuario tiene su archivo; si choca se cambia)
      let maxId = S.seq.r || 0;
      Object.values(cur).forEach((c) => c.raw.forEach((R) => R.ids.forEach((id) => { const n = Number(id); if (n > maxId && n < 9e12) maxId = n; })));
      const groups = new Map(), grp = (k, own) => { const g = `${k}|${own}`; if (!groups.has(g)) groups.set(g, { k, own, lines: [] }); return groups.get(g); };
      for (const k of Object.keys(ROLES)) {
        const toAdd = new Set(notIn(ops[k].filter((o) => o.op === 'add').map((o) => o.r), cur[k].recs)); // lo que ya está en el TXT no se duplica
        ops[k].forEach((o) => {
          const r = o.r;
          if (o.op === 'add') {
            if (!toAdd.has(r)) return;
            const own = ownOf(r), R = cur[k].raw.get(own);
            if (!(r.id > 0) || (R && R.ids.has(String(r.id)))) r.id = ++maxId; // ID ocupado en el archivo de ese usuario: uno nuevo
            if (R) R.ids.add(String(r.id));
            grp(k, own).lines.push(lineOf(r, 'Alta'));
          } else {
            // edición o baja: al archivo de donde vino el registro (de quien lo capturó)
            const own = r.own || devName() || '', fid = r.fid != null ? r.fid : r.id, R = cur[k].raw.get(own);
            if (!R || !R.ids.has(String(fid))) return; // ya no está en la carpeta: nada que editar
            grp(k, own).lines.push(lineOf({ ...r, id: fid }, o.op === 'del' ? 'Baja' : 'Edición'));
          }
        });
      }
      const bad = new Set();
      for (const g of groups.values()) {
        if (!g.lines.length) continue;
        const pre = ROLES[g.k].pre;
        try {
          await QF.appendKind(X.dir, pre, g.own, HEAD, g.lines);
          try { await QF.jAdd(g.lines.map((line) => ({ kind: pre, owner: g.own, line }))); } catch (e) { console.warn('copia local', e); }
        } catch (e) { bad.add(`${g.k}|${g.own}`); failed.push(`${QF.FOLDER[pre]}\\${QF.fileName(pre, g.own)}: ${explain(e)}`); }
      }
      // ediciones guardadas aparte: se quedan solo las que no se pudieron escribir
      jset(KX.xpend, jget(KX.xpend, []).filter((p) => p && p.r && bad.has(`${p.t}|${p.r.own || devName() || ''}`)));
      // volver a leer (verdad = TXT) y reconstruir
      const snap = { folder: X.dir.name, ids: {} };
      let recs = []; X.bad = 0;
      for (const k of Object.keys(ROLES)) {
        const mine = (S.recs || []).filter((r) => typeOf(r) === k);
        let fresh = null; try { fresh = await readType(k); } catch (e) { failed.push(`${ROLES[k].t}: ${explain(e)}`); }
        if (fresh) {
          fresh.recs.forEach((r) => { snap.ids[`${k}|${r.own}|${r.fid}`] = 1; });
          recs = recs.concat(fresh.recs, notIn(mine.filter((r) => r.src !== 'txt' && !r.del), fresh.recs));
          X.counts[k] = fresh.recs.length; X.bad = (X.bad || 0) + fresh.bad;
        } else recs = recs.concat(mine);
      }
      // ID en pantalla: el del archivo; si dos usuarios usaron el mismo número, uno interno (el del archivo no cambia)
      { const used = new Set(); let syn = 9e12;
        recs.forEach((r) => { if (r.src !== 'txt') return; let id = Number(r.fid != null ? r.fid : r.id); if (!(id > 0) || used.has(id)) { do syn++; while (used.has(syn)); id = syn; } used.add(id); r.id = id; });
        recs.forEach((r) => { if (r.src === 'txt') return; if (used.has(r.id)) r.id = ++maxId; used.add(r.id); });
        X.sigs = {}; recs.forEach((r) => { if (r.src === 'txt') X.sigs[r.id] = { t: typeOf(r), s: sig(r) }; }); }
      recs.sort((a, b) => a.ts - b.ts || a.id - b.id);
      { const sesBy = new Map((S.recs || []).filter((r) => r.ses).map((r) => [`${r.own || ''}|${r.fid != null ? r.fid : r.id}`, r.ses])); recs.forEach((r) => { const k = `${r.own || ''}|${r.fid != null ? r.fid : r.id}`; if (!r.ses && sesBy.has(k)) r.ses = sesBy.get(k); }); } // V 13.05: el resumen de «Finalizar captura» no se pierde al releer
      S.recs = recs;
      S.seq.r = recs.reduce((m, r) => (r.id > m && r.id < 9e12 ? r.id : m), maxId);
      S.seq.b = recs.reduce((m, r) => Math.max(m, r.lote || 0), S.seq.b || 0);
      X.cache = recs.filter((r) => r.src === 'txt');
      try { localStorage.setItem(K.recs, JSON.stringify(recs.filter((r) => r.src !== 'txt'))); localStorage.setItem(K.seq, JSON.stringify(S.seq)); } catch (e) { storageFullModal(); }
      jset(KX.snap, snap);
      // V 14.5: respaldo diario de los archivos del usuario (Data Base\Respaldos\aaaa-mm-dd\…)
      if (meId()) { const bk = `${QF.ymd()}|${meId()}|${X.dir.name}`; if (jget('qx_bk', '') !== bk) { try { await QF.backupDaily(X.dir, (f) => f.owner === meId()); jset('qx_bk', bk); } catch (e) { console.warn('respaldo diario', e); } } }
      X.last = Date.now(); jset(KX.last, X.last);
      if (failed.length) { X.msg = failed.join(' · '); setState('err'); } else { X.msg = ''; setState(pendN() ? 'pend' : 'ok'); }
      if (opts.refresh !== false && typeof TAB !== 'undefined' && TAB !== 'cap' && $('#main') && ME) showTab(TAB);
    } catch (e) { X.msg = explain(e); setState('err'); console.error(e); }
    finally { X.busy = false; if (X.again) { X.again = false; setTimeout(() => sync(), 50); } }
  }
  function explain(e) {
    const m = (e && (e.message || e.name)) || String(e);
    if (e && e.name === 'NoModificationAllowedError') return 'el archivo está abierto o bloqueado';
    if (e && e.name === 'NotAllowedError') return 'sin permiso para la carpeta';
    if (e && e.name === 'NotFoundError') return 'no se encontró el archivo';
    return m;
  }

  /* ---------- Estado visible (chip en la barra) ---------- */
  function setState(s) { X.state = s; paint(); }
  function paint() {
    const v = $('#xlV'), k = $('#xlK'), chip = $('#xlChip'); if (!v) return;
    const n = pendN(), t = X.last ? fTime(X.last).slice(0, 5) : '';
    const map = {
      off: ['Base', n ? `⚠ ${n} pendientes · sin carpeta` : 'Sin carpeta', 'warn'],
      busy: ['Base', 'Guardando…', ''],
      ok: ['Base · ' + (meId() || devLabel()), `✓ Guardado ${t}`, 'ok'],
      pend: ['Base', `⚠ ${n} pendientes`, 'warn'],
      perm: ['Base', `Toca para autorizar${n ? ` · ${n} pend.` : ''}`, 'warn'],
      err: ['Base', `⚠ ${n || ''} sin enviar`.replace('  ', ' '), 'err'],
      na: ['Base', 'No disponible aquí', 'warn'],
    };
    const [kk, vv, cls] = map[X.state] || map.off;
    k.textContent = kk; v.textContent = vv; chip.dataset.s = cls;
    const off = $('#qOff');
    if (off) {
      const m = X.dir ? 0 : porExportar().length;
      off.hidden = !m;
      if (m) $('#qOffT').innerHTML = `<b>Sin carpeta:</b> ${fmtN(m)} captura${m === 1 ? '' : 's'} por exportar. Expórtalas antes de terminar el turno.`;
    }
  }
  function chipHtml() { return `<button class="chip xl" id="xlChip" title="Conexión con la carpeta Data Base"><span class="k" id="xlK">Base</span><span class="v" id="xlV"></span></button>`; }

  function statusModal() {
    const n = pendN(), p = pending();
    const det = (k) => { const o = p[k], c = (t) => o.filter((x) => x.op === t).length; return o.length ? [c('add') && `${c('add')} nuevas`, c('edit') && `${c('edit')} editadas`, c('del') && `${c('del')} eliminadas`].filter(Boolean).join(' · ') : 'Al día'; };
    modal({ title: 'Conexión con la carpeta Data Base', wide: true, body: `
      ${!supported() ? '<div class="banner warn">Este navegador no permite conectar una carpeta. Usa Chrome o Edge actualizados en una tableta o PC con Windows.</div>' : ''}
      ${X.state === 'err' ? `<div class="banner err">${esc(X.msg)}</div>` : ''}
      <div class="grid g2">
        <div class="kpi"><div class="k">Carpeta · usuario · equipo</div><div class="v" style="font-size:18px">${X.dir ? esc(X.dir.name) : 'Sin conectar'} · ${esc(meId() || '—')} · ${esc(devLabel())}</div><div class="s">Último guardado: ${X.last ? fDT(X.last) : '—'}</div></div>
        <div class="kpi ${n ? 'warn' : ''}"><div class="k">Pendientes por enviar</div><div class="v">${fmtN(n)}</div><div class="s">${n ? 'Se envían solos al reconectar' : 'Todo está en la carpeta'}</div></div>
      </div>
      ${!X.dir ? `<div class="banner warn">Sin carpeta conectada: lo capturado se guarda en la tableta. Usa <b>Exportar y limpiar</b> para sacarlo en un Excel e intégralo en QORVEX con <b>Integrar capturas exportadas</b>.${exportados().length ? ` Exportados de los últimos ${EXP_DAYS} días: <b>${fmtN(exportados().length)}</b>.` : ''}</div>` : ''}
      <div class="table-wrap"><table class="t"><tr><th>Tipo</th><th>Tus archivos</th><th>Registros</th><th>Pendientes</th></tr>
        ${Object.entries(ROLES).map(([k, R]) => `<tr><td>${R.t}</td><td><b>${(X.files[k] || []).map(esc).join('<br>') || esc(fileOf(k)) + ' <span class="muted">(se crea al guardar)</span>'}</b></td><td>${X.counts[k] != null ? fmtN(X.counts[k]) : '—'}</td><td>${det(k)}</td></tr>`).join('')}
      </table></div>
      <div class="banner info"><div>Cada captura se <b>agrega al final</b> del TXT del mes (separado por tabulador) con su ID. Editar fila, Eliminar fila o Limpiar <b>también agregan una línea</b> (Edición / Baja): nunca se borra ni se reescribe nada. ${X.cfg ? `Turnos, metas y supervisores vienen de QORVEX Manager${X.cfg.updated ? ` · actualizados ${fDT(new Date(X.cfg.updated).getTime())}` : ''}.` : 'Aún no hay Config_QORVEX.json en la carpeta.'}</div></div>`,
      buttons: [
        ...(exportados().length ? [{ t: `Volver a exportar (${fmtN(exportados().length)})`, fn: async () => { await reExport(); return false; } }] : []),
        ...(!X.dir && porExportar().length ? [{ t: `Exportar y limpiar (${fmtN(porExportar().length)})`, cls: 'primary', fn: async () => { await exportAndClear(); } }] : []),
        ...(supported() && (!X.dir || qxCan('carpeta')) ? [{ t: X.dir ? 'Cambiar carpeta' : 'Conectar carpeta', fn: async () => { await connect(false); } }] : []), // V 14.4: cambiar carpeta con el permiso «Reelegir carpeta»
        ...(X.dir && jget(KX.xpend, []).length ? [{ t: 'Descartar cambios a filas', cls: 'danger', fn: async () => { if (!(await confirmBox('Descartar cambios', '<div>Se descartan las ediciones y eliminaciones de filas que no se pudieron enviar. Los archivos quedan como están.</div>', 'Descartar'))) return false; jset(KX.xpend, []); X.cache = []; X.sigs = {}; await sync({ ask: true }); } }] : []),
        ...(X.dir ? [{ t: 'Enviar y actualizar ahora', cls: 'primary', fn: async () => { await sync({ ask: true }); toast(X.state === 'ok' ? 'Base actualizada' : 'Revisa la conexión', X.state === 'ok' ? 'ok' : 'warn'); } }] : []),
      ] });
  }

  /* ---------- Modo sin carpeta: exportar y limpiar ---------- */
  const porExportar = () => (S.recs || []).filter((r) => r.src !== 'txt' && !r.del && !r.exp);
  const exportados = () => (S.recs || []).filter((r) => r.src !== 'txt' && r.exp);
  const XH = HEAD.slice(0, HEAD.indexOf('ID') + 1);
  function bookOf(rows) {
    const wb = XLSX.utils.book_new();
    for (const [k, R] of Object.entries(ROLES)) {
      const rs = rows.filter((r) => typeOf(r) === k).sort((a, b) => a.ts - b.ts || a.id - b.id);
      if (!rs.length) continue;
      const aoa = [XH, ...rs.map((r) => { const o = rowObj(r); return XH.map((h) => (h === 'Lote' || h === 'ID' ? Number(o[h]) || '' : o[h] ?? '')); })];
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = XH.map((h) => ({ wch: Math.max(10, h.length + 3) }));
      XLSX.utils.book_append_sheet(wb, ws, R.pre);
    }
    return wb;
  }
  async function saveCapture(rows, label) {
    if (typeof xlsOk === "function" && !xlsOk()) return false; // V 14.9
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    const name = `QORVEX_captura_${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}_${p(d.getHours())}${p(d.getMinutes())}_${(ME && ME.emp) || 'tableta'}${label || ''}.xlsx`;
    const wb = bookOf(rows), bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx', compression: true }));
    if (typeof window.showSaveFilePicker === 'function') {
      let fh;
      try { fh = await window.showSaveFilePicker({ suggestedName: name, startIn: 'documents', types: [{ description: 'Libro de Excel', accept: { 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'] } }] }); }
      catch (e) { if (e && e.name === 'AbortError') { toast('Exportación cancelada: no se limpió nada', 'warn'); return false; } fh = null; }
      if (fh) {
        try {
          const w = await fh.createWritable(); await w.write(bytes); await w.close();
          const back = XLSX.read(new Uint8Array(await (await fh.getFile()).arrayBuffer()), { type: 'array' });
          const n = back.SheetNames.reduce((a, sn) => a + Math.max(0, XLSX.utils.sheet_to_json(back.Sheets[sn], { header: 1 }).length - 1), 0);
          if (n !== rows.length) throw new Error(`el archivo guardado tiene ${n} filas y se esperaban ${rows.length}`);
          toast(`Guardado: ${fh.name} (${fmtN(rows.length)} filas)`, 'ok', 5000);
          return true;
        } catch (e) { toast(`No se pudo guardar el archivo: ${explain(e)}. No se limpió nada.`, 'err', 7000); return false; }
      }
    }
    XLSX.writeFile(wb, name, { compression: true });
    return confirmBox('¿Se descargó bien el archivo?', `<div>Revisa que <b>${esc(name)}</b> esté en la carpeta <b>Descargas</b> de la tableta.</div><div>Si está bien, se limpian las ${fmtN(rows.length)} capturas exportadas. Si no, cancela y vuelve a intentarlo.</div>`, 'Sí, se descargó: limpiar', false);
  }
  async function exportAndClear() {
    loadAll();
    const rows = porExportar();
    if (!rows.length) return toast('No hay capturas por exportar', 'info');
    if (typeof TAB !== 'undefined' && TAB === 'cap' && typeof pendingCount === 'function' && pendingCount() > 0) toast('Ojo: hay lecturas en pantalla sin Submit; esas no se exportan', 'warn', 5000);
    if (!(await saveCapture(rows))) return;
    const now = Date.now();
    rows.forEach((r) => { r.exp = now; r.del = { ts: now, emp: (ME && ME.emp) || '', exp: true }; });
    S.seq.c += 1; S.chg.push({ id: S.seq.c, ts: now, emp: ME.emp, name: ME.name, rid: 0, comp: '', plates: '', lote: '', owner: ME.emp, field: 'Exportación', before: `${fmtN(rows.length)} capturas`, after: 'Exportadas y limpiadas de la tableta' });
    save('recs', 'chg', 'seq');
    toast(`${fmtN(rows.length)} capturas exportadas y limpiadas. Se conservan ocultas ${EXP_DAYS} días por si hay que volver a exportarlas.`, 'ok', 6000);
    paint(); if (typeof TAB !== 'undefined' && $('#main')) showTab(TAB);
  }
  async function reExport() {
    loadAll(); const rows = exportados();
    if (!rows.length) return toast('No hay exportaciones de los últimos 7 días', 'info');
    if (await saveCapture(rows, '_reexportado')) toast('Se volvió a exportar; la tableta no cambió', 'ok');
  }
  window.QXexport = exportAndClear;

  /* ---------- Conectar carpeta ---------- */
  // V 14.7: respaldo del ecosistema. Acomoda los duplicados que versiones anteriores dejaron en la raíz
  // y, si en otro equipo se purgó o restauró (época nueva), descarta capturas pendientes y copias locales.
  async function prepRaiz(root) {
    const R = window.QXRespaldo; if (!R || !root) return false;
    try { const n = await R.acomodarRaiz(root); if (n) console.info('QORVEX: carpetas de la raíz acomodadas en QORVEX Manager', n); } catch (e) { console.warn('acomodar raíz', e); }
    try {
      return await R.revisarEpoca(root, 'mobile', () => {
        ['vm_records', 'vm_changes', 'vm_seq', KX.snap, KX.last, KX.xpend, 'qx_bk'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) { /* nada */ } });
        try { sessionStorage.removeItem('vm_capture'); } catch (e) { /* nada */ }
      });
    } catch (e) { console.warn('época', e); return false; }
  }
  async function connect(useSaved) {
    try {
      let dir = useSaved ? await kv('dir') : null;
      if (dir && !(await perm(dir, true))) { toast('No se autorizó el acceso a la carpeta', 'warn'); return false; }
      if (!dir) dir = await window.showDirectoryPicker({ id: 'qorvex', mode: 'readwrite' });
      if (!(await perm(dir, true))) { toast('No se autorizó el acceso a la carpeta', 'warn'); return false; }
      if (!(await QXcarpeta.alive(dir))) { toast(`La carpeta «${dir.name}» ya no está disponible. Elige la carpeta raíz QORVEX.`, 'warn', 7000); X.probe = 'gone'; return false; }
      if (await prepRaiz(dir)) { try { await kv('dir', dir); } catch (e) { /* nada */ } location.reload(); return false; }
      const workDir = await window.QXAuth.resolveWorkDir(dir, 'mobile', true);
      if (window.QorvexNative && dir._qxNativeDir && QorvexNative.setRootPath) {
        try { await QorvexNative.setRootPath(dir._nativePath); } catch (e) { console.warn('setRootPath', e); }
      }
      { const sn = jget(KX.snap, { folder: '' }); loadAll(); const n = pendN();
        if (sn.folder && sn.folder !== workDir.name && n && !(await confirmBox('Otra carpeta', `<div>Hay <b>${fmtN(n)}</b> captura(s) sin enviar de la carpeta <b>${esc(sn.folder)}</b>.</div><div>¿Las envío a <b>${esc(workDir.name)}</b>? Si no, cancela y usa <b>Exportar y limpiar</b> antes de cambiar de carpeta.</div>`, 'Enviar a esta carpeta', false))) return false; }
      X.rootDir = dir; X.dir = workDir; X.probe = 'ok'; try { await kv('dir', dir); } catch (e) { console.warn('No se pudo recordar la carpeta', e); }
      dir = workDir;
      await busyRun('Conectando carpeta…', async (step) => { await QXcarpeta.migrate(dir); step('Cargando planes y capturas…'); await sync({ ask: true, refresh: false }); });
      if (!X.cfg) toast('No se encontró Config_QORVEX.json: se usan los turnos y usuarios de esta tableta', 'warn', 6000);
      if (X.state === 'ok' || X.state === 'pend') toast(`Conectado a ${dir.name}`, 'ok');
      return true;
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
      toast(explain(e), 'err', 6000); return false;
    }
  }
  // Actualización reactiva por evento nativo Windows (ReadDirectoryChangesW)
  if (window.QorvexEngine && QorvexEngine.onFsChanged) {
    let _mobDeb = null;
    QorvexEngine.onFsChanged((ev) => {
      if (!ev || !Array.isArray(ev.paths)) return;
      if (!ev.paths.some((p) => /entregas\.xlsx|planes|config_qorvex|QORVEX Manager/i.test(p))) return;
      clearTimeout(_mobDeb);
      _mobDeb = setTimeout(() => {
        try { if (X.dir) { readEntregas().catch(() => {}); readPlan().catch(() => {}); } } catch (_) {}
      }, 500);
    });
  }
  async function busyRun(msg, fn) {
    return QXportal.run(msg, fn); // V 13.07: portal con el engrane CH
  }

  /* ---------- Política de acceso estricto: siempre pedir usuario y contraseña al abrir ---------- */
  async function reanudar() {
    if (window.QXSesion && QXSesion.limpiarSesion) QXSesion.limpiarSesion();
    ssSet(SS.sess, null);
    return false;
  }
  window.QXreanudar = reanudar;
  // Otro programa pidió abrir la Configuración de Mobile
  if (window.QXConfigTabs) QXConfigTabs.escuchar({ programa: 'mobile', listo: () => typeof ME !== 'undefined' && !!ME && cfgTabs().some((t) => t[0] === 'cfg'), ir: () => { showTab('cfg'); } });
  // Cierre de sesión por inactividad y al volver de suspensión (siempre vuelve a pedir acceso)
  if (window.QXBloqueo) QXBloqueo.iniciar({
    usuario: () => (typeof ME !== 'undefined' && ME ? { usuario: ME.emp, nombre: ME.name } : null),
    raiz: () => X.rootDir,
    logo: QM_D,
    alExpirar: (motivo) => {
      if (typeof ME === 'undefined' || !ME) return;
      document.querySelectorAll('.modal-bg').forEach((m) => m.remove());
      logout();
      toast(motivo === 'susp' ? 'Sesión cerrada porque el equipo estuvo suspendido. Inicia sesión de nuevo.' : 'Sesión cerrada por inactividad. Inicia sesión de nuevo.', 'warn', 8000);
    },
    cambiarUsuario: () => { logout(); return true; },
  });

  /* ---------- Pantalla inicial: carpeta de trabajo (V 14.9.24: mismo diseño que Manager) ---------- */
  async function gate() {
    let saved = null;
    if (!window.QorvexNative) {
      try { saved = await kv('dir'); } catch (e) {}
    }
    const wall = (() => { try { return +(localStorage.getItem('qx_wall') || 1) === 2 ? 2 : 1; } catch (e) { return 1; } })();
    app().innerHTML = `<div class="lg-page" style="background-image:url('img/fondo-login-${wall}.jpg')"><span class="lg-chmark qx-cm"><img src="img/logo-ch-blanco.svg" alt="CH Industrial Solutions"></span>
      <div class="lg-card">
        <div class="lg-brand"><span class="qx-cm"><img src="${document.documentElement.dataset.theme === 'light' ? QM_L : QM_D}" alt="QORVEX" style="height:54px"></span><div class="lg-bt"><b>QORVEX Mobile</b><small>Validación y Secuencia</small></div></div>
        <div class="lg-pane" style="width:100%">
          <h2>Iniciar sesión</h2>
          <p class="muted">Primero conecta la carpeta compartida raíz <b>QORVEX</b>: ahí se validan los usuarios y se guardan tus capturas en <b>QORVEX Manager</b>.</p>
          ${saved && X.probe === 'gone' ? `<div class="banner warn" style="margin:0 0 12px"><div>La carpeta <b>«${esc(saved.name)}»</b> ya no está disponible (se movió, se renombró o no está sincronizada). Elige la carpeta raíz QORVEX.</div></div>` : ''}
          ${saved && X.probe === 'prompt' ? '<p class="muted" style="margin:-4px 0 10px">El navegador pide confirmar el permiso de lectura y escritura de la carpeta guardada.</p>' : ''}
          ${saved && X.probe !== 'gone' ? `<button class="btn primary xl" type="button" id="gRe">Reconectar «${esc(saved.name)}»</button><p class="muted small" style="margin-top:8px">¿Otra carpeta (proyecto nuevo)? Un Supervisor / Admin la cambia ya dentro de QORVEX.</p>`
            : '<button class="btn primary xl" type="button" id="gPick">Seleccionar carpeta raíz QORVEX</button>'}
          <p class="muted small" style="margin-top:6px"><a href="#" id="gSkip">Continuar sin carpeta</a> (las capturas quedan pendientes) · Equipo ${esc(devLabel())}</p>
        </div>
        <div class="lg-foot"><a href="#" data-legal>Aviso legal · Términos · Privacidad</a><span>© 2026 QORVEX</span></div>
      </div></div>`;
    const go = async (useSaved) => { const ok = await connect(useSaved); if (ok) { await reanudar(); boot(); } };
    if ($('#gRe')) $('#gRe').onclick = () => go(true);
    if ($('#gPick')) $('#gPick').onclick = () => go(false);
    $('#gSkip').onclick = (e) => { e.preventDefault(); setState('off'); boot(); };
    document.querySelectorAll('[data-legal]').forEach((a) => (a.onclick = (e) => { e.preventDefault(); if (window.QXlegal) QXlegal(); }));
  }

  /* ---------- Enganches con la app ---------- */
  const _loadAll = loadAll;
  window.loadAll = loadAll = function () {
    _loadAll();
    // V 14.5: ya no hay rangos por tableta (TAB1 = 1 000 000…): el siguiente ID se toma de la carpeta al sincronizar
    const now = Date.now();
    const local = (S.recs || []).filter((r) => r.src !== 'txt' && r.src !== 'xls' && !(r.exp && now - r.exp > EXP_DAYS * 864e5));
    if (local.length !== (S.recs || []).length) { try { localStorage.setItem(K.recs, JSON.stringify(local)); } catch (e) {} }
    if (X.cache.length) { const pend = notIn(local.filter((r) => !r.del), X.cache); S.recs = X.cache.concat(local.filter((r) => r.del), pend).sort((a, b) => a.ts - b.ts || a.id - b.id); }
    else S.recs = local;
  };
  const _save = save;
  window.save = save = function (...keys) {
    if (keys.includes('users') && X.dir) schedulePush();
    if (!keys.includes('recs')) return _save(...keys);
    const full = S.recs;
    // ediciones y bajas de filas que ya están en el TXT: se guardan aparte hasta que se escriban
    const xp = jget(KX.xpend, []), byId = new Map(xp.map((p) => [p.r.id, p]));
    full.forEach((r) => { if (r.src !== 'txt') return; const o = X.sigs[r.id]; if (!o) return;
      if (r.del) byId.set(r.id, { op: 'del', t: o.t, r: { ...r } });
      else if (sig(r) !== o.s) byId.set(r.id, { op: 'edit', t: o.t, r: { ...r } }); });
    jset(KX.xpend, [...byId.values()]);
    S.recs = full.filter((r) => r.src !== 'txt');
    let ok; try { ok = _save(...keys); } finally { if (ok) S.recs = full; }
    if (ok) schedule();
    return ok;
  };
  let tmr = null;
  function schedule() { paint(); clearTimeout(tmr); tmr = setTimeout(() => { if (X.dir) sync(); }, 250); }

  /* ---------- Supervisor (encargado) ---------- */
  const sups = () => ((S.cfg && S.cfg.supervisors) || []).filter((s) => s.active !== false);
  const curSup = () => ssGet(SS.sup, null);
  window.supTxt = () => { const s = curSup(); return s && sups().some((x) => x.emp === s.emp) ? `${s.emp} · ${s.name}` : ''; };
  function supModal(force) {
    const list = sups();
    if (!list.length) return;
    const bg = document.createElement('div'); bg.className = 'modal-bg q-sup';
    const cur = curSup();
    bg.innerHTML = `<div class="modal wide" role="dialog" aria-modal="true"><header><h3>¿Quién es tu supervisor en este turno?</h3>${force ? '' : '<button class="x" aria-label="Cerrar">&times;</button>'}</header>
      <div class="body"><div class="muted" style="margin-bottom:10px">Tus capturas quedarán registradas con este supervisor. Lo puedes cambiar después tocando la <b>S</b> en la barra superior.</div>
      <div class="sup-grid">${list.map((s) => `<button type="button" class="sup-b ${cur && cur.emp === s.emp ? 'on' : ''}" data-e="${esc(s.emp)}"><b>${esc(s.name)}</b><small>No. ${esc(s.emp)}</small></button>`).join('')}</div></div></div>`;
    document.body.append(bg);
    const x = $('.x', bg); if (x) x.onclick = () => bg.remove();
    $$('.sup-b', bg).forEach((b) => (b.onclick = () => {
      const s = list.find((y) => y.emp === b.dataset.e); ssSet(SS.sup, { emp: s.emp, name: s.name });
      bg.remove(); toast(`Supervisor: ${s.name}`, 'ok'); paintSup(); if (typeof TAB !== 'undefined' && TAB === 'cap' && $('#main')) showTab('cap');
    }));
  }
  /** V 14.9.12: el supervisor es un botón «S»: al pasar el cursor se ve el nombre y al tocarlo se cambia */
  function paintSup() {
    const b = $('#supChip'); if (!b) return;
    const s = curSup();
    b.dataset.s = s ? 'ok' : 'warn';
    b.title = s ? `Supervisor: ${s.name} (No. ${s.emp}) · tocar para cambiar` : 'Supervisor sin elegir · tocar para elegir';
    b.setAttribute('aria-label', b.title);
  }
  window.QXsup = supModal;

  const _renderShell = renderShell;
  window.renderShell = renderShell = function () {
    _renderShell();
    const anchor = $('#meChip') || $('#sndChip'); // V 14.9.12: Base va junto al usuario (los íconos quedan juntos)
    const tabs = $('#tabs');
    if (tabs) { tabs.insertAdjacentHTML('afterend', `<div class="q-off" id="qOff" hidden><span id="qOffT"></span><button class="btn primary sm" id="qOffB" type="button">${ICON.dl} Exportar y limpiar</button></div>`); $('#qOffB').onclick = exportAndClear; }
    if (anchor) { anchor.insertAdjacentHTML('beforebegin', chipHtml()); $('#xlChip').onclick = () => { if (X.state === 'perm') sync({ ask: true }); else statusModal(); }; paint(); }
    const me = $('#meChip');
    if (me && sups().length) { me.insertAdjacentHTML('beforebegin', '<button type="button" class="chip ico-chip sup-s" id="supChip"><b>S</b></button>'); $('#supChip').onclick = () => supModal(false); paintSup(); } // V 14.9.12: supervisor como botón «S» (cabe todo en una banda)
    // V 14.6: ya no se pide el supervisor al entrar; se pide al abrir una operación que registra (QXsupGate)
  };

  /* ---------- Sin supervisor no se captura ---------- */
  const _renderCaptura = renderCaptura;
  /** V 14.6: true si ya hay supervisor; si no, muestra el aviso «Elige a tu supervisor» y devuelve false */
  window.QXsupGate = function () {
    if (supTxt() && sups().some((s) => `${s.emp} · ${s.name}` === supTxt())) return true;
    if (supTxt() && !sups().length) ssSet(SS.sup, null);
    supWall();
    return false;
  };
  window.renderCaptura = renderCaptura = function () {
    if (QXsupGate()) return _renderCaptura();
  };
  function supWall() {
    const m = $('#main'), list = sups();
    m.innerHTML = `<div class="panel" style="max-width:720px;margin:30px auto;text-align:center">
      <h2>Elige a tu supervisor para empezar</h2>
      ${list.length ? '<div class="muted" style="margin:8px 0 16px">Las operaciones (Validación, Secuencia, Devolución, Entregas, Mover y Foleado) quedan registradas con tu supervisor (encargado). Se elige una vez y sirve hasta que salgas.</div><button class="btn primary xl" id="pickSup">Elegir supervisor</button>'
        : `<div class="banner warn" style="margin-top:12px;text-align:left"><div>No hay supervisores en <b>${X.dir ? esc(X.dir.name) + ' / Ajustes / ' : ''}${CFG_FILE}</b>. Asigna el puesto <b>Supervisor</b> o <b>Administrador</b> en <b>QORVEX Manager → CONFIG → Usuarios y permisos</b>.${X.cfg && X.cfg.updated ? ` Última configuración leída: ${fDT(new Date(X.cfg.updated).getTime())}${X.cfg.by ? ` (${esc(X.cfg.by)})` : ''}.` : ''}</div></div><button class="btn primary xl" id="reSup" style="margin-top:14px">Volver a revisar</button>`}
    </div>`;
    if ($('#pickSup')) $('#pickSup').onclick = () => supModal(false);
    if ($('#reSup')) $('#reSup').onclick = async () => { if (!X.dir) return toast('Primero conecta la carpeta (chip Base)', 'warn'); await sync({ ask: true, refresh: false }); loadAll(); if (sups().length) { toast('Supervisores encontrados', 'ok'); showTab('cap'); if (!$('#supChip')) renderShell(); } else toast('Aún no hay supervisores guardados en la configuración', 'warn', 5000); };
  };

  /* ---------- CONFIG en la tableta (V 14.4: mismos apartados y permisos que QORVEX) ---------- */
  const _renderConfig = renderConfig;
  window.renderConfig = renderConfig = function () {
    _renderConfig();
    const body = $('#shBody'); if (!body) return;
    const shPanel = body.closest('.panel'), title = shPanel.previousElementSibling;
    const sub = title && title.querySelector('.sub'); if (sub) sub.textContent = 'Turnos, metas, permisos y usuarios · según los permisos de tu rol';
    const P = QXperm, mst = isMaster(), conn = !!X.dir;

    /* Permisos por rol: todos los ven; solo el Admin master los cambia.
       V 14.9.26: con la carpeta raíz QORVEX se ven y cambian en «Usuarios y permisos» (pantalla común de los tres programas) */
    if (!(window.QXUsuariosUI && X.rootDir)) shPanel.insertAdjacentHTML('beforebegin', `<div class="panel" id="cfgPerms"><div class="sec-head"><h2>Permisos por rol</h2><span class="muted">${mst ? 'Tú, como 👑 Admin master, los otorgas' : 'Solo lectura · los otorga el 👑 Admin master'}</span><span class="spacer"></span>${mst && conn ? `<button class="btn primary" id="pmSave">${ICON.check} Guardar permisos</button>` : ''}</div>
      ${P.table(X.cfg && X.cfg.perms, mst && conn, 't')}
      <div class="muted" style="font-size:12.5px;margin-top:8px">${P.NOTE} Aplica igual en QORVEX Manager y en todas las tabletas.${conn ? '' : ' Conecta la carpeta Data Base para cambiarlos.'}</div></div>`);
    if ($('#pmSave')) $('#pmSave').onclick = async () => {
      if (!isMaster()) return toast('Solo el Admin master otorga permisos', 'err');
      try { await cfgEdit((c) => { c.perms = P.read($('#cfgPerms'), c.perms); }); toast('Permisos guardados. Aplican en QORVEX y en todas las tabletas.', 'ok', 5000); renderConfig(); }
      catch (e) { toast(`No se pudieron guardar los permisos: ${explain(e)}`, 'err', 6000); }
    };

    /* Equipo (nombre de la tableta): permiso «Resto de la configuración» */

    /* Turnos y metas: con permiso «Turnos y metas» se editan aquí y se guardan en Config_QORVEX.json */
    const lock = (msg) => {
      $$('input', body).forEach((i) => { i.disabled = true; });
      $$('button', body).forEach((b) => b.remove());
      ['#shAdd', '#shSave'].forEach((id) => { const b = $(id); if (b) b.remove(); });
      shPanel.insertAdjacentHTML('beforeend', `<div class="banner info" style="margin-top:10px"><div>${msg}</div></div>`);
    };
    const upd = X.cfg && X.cfg.updated ? ` · última actualización ${fDT(new Date(X.cfg.updated).getTime())}` : '';
    if (!qxCan('turnos')) return lock(`Tu rol no tiene el permiso <b>Turnos y metas</b> (lo otorga el 👑 Admin master). Los turnos llegan solos al conectar la carpeta${upd}.`);
    if (!(S.cfg && S.cfg.fromMotor)) return; // sin configuración en la carpeta: se guardan en la tableta como antes
    if (!conn) return lock(`Conecta la carpeta Data Base para cambiar los turnos${upd}.`);
    shPanel.insertAdjacentHTML('beforeend', `<div class="muted" style="font-size:12.5px;margin-top:8px">Se guardan en <b>Data Base\\Ajustes\\${CFG_FILE}</b>: aplican en QORVEX Manager y en todas las tabletas. Días laborables, festivos y metas de contenedores se ajustan en QORVEX → CONFIG${upd}.</div>`);
    $('#shSave').onclick = async () => {
      if (!qxCan('turnos')) return toast('Sin permiso «Turnos y metas»', 'err');
      const rows = $$('tr', body).map((tr) => { const g = (k) => (tr.querySelector(`[data-k="${k}"]`) || {}).value || ''; return { n: g('n').trim(), s: g('s'), e: g('e'), gv: Math.max(0, parseInt(g('gv'), 10) || 0), gs: Math.max(0, parseInt(g('gs'), 10) || 0) }; });
      if (!rows.length || rows.some((x) => !x.n)) return toast('Cada turno necesita nombre', 'err');
      if (uniq(rows.map((x) => x.n.toLowerCase())).length !== rows.length) return toast('Hay turnos con el mismo nombre', 'err');
      if (rows.some((x) => !/^\d{2}:\d{2}$/.test(x.s) || !/^\d{2}:\d{2}$/.test(x.e))) return toast('Revisa las horas de inicio y fin', 'err');
      try {
        await cfgEdit((c) => {
          const old = Array.isArray(c.shifts) ? c.shifts : [];
          c.shifts = rows.map((x, i) => { const o = old.find((s) => s.n === x.n) || old[i] || {};
            return { n: x.n, s: x.s, e: x.e, days: Array.isArray(o.days) ? o.days : [1, 2, 3, 4, 5], goals: { val: { jobs: x.gv, cont: +(o.goals?.val?.cont) || 0 }, seq: { jobs: x.gs, cont: +(o.goals?.seq?.cont) || 0 } } }; });
        });
        loadAll(); toast('Turnos y metas guardados en la carpeta. Aplican en QORVEX y en todas las tabletas.', 'ok', 5000); renderConfig();
      } catch (e) { toast(`No se pudieron guardar los turnos: ${explain(e)}`, 'err', 6000); }
    };
  };

  /* ---------- MI TURNO: mi productividad (resumen) ---------- */
  window.renderMyProd = function () {
    const m = $('#main'), now = Date.now(), x = shiftObj(now), od = opDate(now);
    const hol = ((S.cfg && S.cfg.holidays) || []).find((h) => h.d === od);
    const work = !!x && !hol && (!x.days || x.days.includes(new Date(`${od}T12:00:00`).getDay()));
    const mine = S.recs.filter((r) => !r.del && r.emp === ME.emp);
    const inSh = mine.filter((r) => x && opDate(r.ts) === od && recShift(r) === x.n);
    const cont = (rs) => uniq(rs.map((r) => `${r.comp}|${r.cont}`)).length;
    const mins = x ? (() => { const d = new Date(now), cur = d.getHours() * 60 + d.getMinutes(); let a = hm(x.s), e = hm(x.e), c = cur; if (e <= a) e += 1440; if (c < a) c += 1440; return Math.max(15, Math.min(c - a, e - a)); })() : 60;
    const jobsSh = inSh.length, rate = jobsSh / (mins / 60);
    const card = (ty, title, gj, gc) => {
      const rs = inSh.filter((r) => (r.type || 'validacion') === ty), j = rs.length, c = cont(rs);
      const pj = work && gj ? Math.round((j / gj) * 100) : null, pc = work && gc ? Math.round((c / gc) * 100) : null;
      const bar = (p) => (p == null ? '' : `<div class="bar mine"><i style="width:${Math.min(100, p)}%"></i></div>`);
      return `<div class="sh-card mp">
        <div class="sh-top"><b>${title}</b><span>${x ? esc(x.n) : 'Sin turno'}</span></div>
        <div class="mp-row"><div><div class="sh-num">${fmtN(j)}<small>jobs</small></div>${bar(pj)}<div class="sh-goal">${pj == null ? '<span class="muted">sin meta</span>' : `<span>Mi aporte a la meta del turno (${fmtN(gj)})</span><b>${pj}%</b>`}</div></div>
          <div><div class="sh-num">${fmtN(c)}<small>contenedores</small></div>${bar(pc)}<div class="sh-goal">${pc == null ? '<span class="muted">sin meta</span>' : `<span>Mi aporte a la meta del turno (${fmtN(gc)})</span><b>${pc}%</b>`}</div></div></div>
      </div>`;
    };
    const days = []; for (let i = 6; i >= 0; i--) { const t = new Date(`${od}T12:00:00`); t.setDate(t.getDate() - i); days.push(isoDay(t)); }
    const per = days.map((d) => { const rs = mine.filter((r) => opDate(r.ts) === d); return { d, v: rs.filter((r) => (r.type || 'validacion') !== 'secuencia').length, s: rs.filter((r) => r.type === 'secuencia').length }; });
    const mx = Math.max(1, ...per.map((p) => p.v + p.s));
    const dn = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    m.innerHTML = `
      <div class="page-title"><h1>Mi productividad</h1><div class="sub">${esc(ME.name)} · ${x ? `turno <b>${esc(x.n)}</b> (${esc(x.s)}–${esc(x.e)})` : 'fuera de turno'} · ${fDate(now)}${supTxt() ? ` · supervisor <b>${esc(curSup().name)}</b>` : ''}</div></div>
      ${hol ? `<div class="banner info">Hoy es festivo (${esc(hol.n || 'festivo')}): tus capturas cuentan, pero sin meta.</div>` : x && !work ? '<div class="banner info">Hoy no es día laborable para este turno: tus capturas cuentan, pero sin meta.</div>' : ''}
      <div class="sh-grid mp-grid">
        ${card('validacion', 'Validación', x && x.gv, x && x.gvc)}
        ${card('secuencia', 'Secuencia', x && x.gs, x && x.gsc)}
        <div class="sh-card mp"><div class="sh-top"><b>Mi ritmo</b><span>este turno</span></div>
          <div class="sh-num">${fmtN(Math.round(rate * 10) / 10)}<small>jobs por hora</small></div>
          <div class="sh-sub">${fmtN(jobsSh)} jobs en ${Math.floor(mins / 60)} h ${mins % 60} min transcurridos del turno</div></div>
      </div>
      <div class="panel"><div class="sec-head"><h2>Mis últimos 7 días</h2><span class="muted">jobs por día (el turno de noche cuenta para el día en que inicia)</span></div>
        <div class="mp-chart">${per.map((p) => `<div class="mp-col"><div class="mp-bars"><span class="n">${p.v + p.s ? fmtN(p.v + p.s) : ''}</span><div class="mp-b s" style="height:${(p.s / mx) * 100}%" title="Secuencia ${p.s}"></div><div class="mp-b v" style="height:${(p.v / mx) * 100}%" title="Validación ${p.v}"></div></div><small>${dn[new Date(`${p.d}T12:00:00`).getDay()]} ${p.d.slice(8)}</small></div>`).join('')}</div>
        <div class="mp-leg"><span><i class="v"></i>Validación</span><span><i class="s"></i>Secuencia</span></div></div>
      <div class="muted" style="font-size:12.5px;margin-top:8px">La meta es del turno completo (todo el equipo). Aquí ves cuánto aportaste tú. El detalle por supervisor y por persona está en QORVEX Manager → PRODUCTIVIDAD.</div>`;
  };

  // reintento automático + watcher anti-bucle nativo Rust
  setInterval(() => { if (X.dir && !X.busy) sync({ refresh: false }); }, 60000); // también toma la configuración nueva del Manager
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && X.dir && !X.busy) sync(); });
  let fsWatchUnreg = null, fsWatchTimer = null, idxSyncBusy = false, fsPendingMeta = false;
  function bindFsWatcher() {
    if (fsWatchUnreg || !window.QorvexEngine || !window.QorvexEngine.onFsChanged) return;
    fsWatchUnreg = window.QorvexEngine.onFsChanged((ev) => {
      if (!X.rootDir || !X.rootDir._nativePath || X.busy || idxSyncBusy) return;
      const paths = (ev && Array.isArray(ev.paths)) ? ev.paths : [];
      const interesting = !paths.length || paths.some((p) => /Config_QORVEX\.json|Planes_Generales\.txt|Validation\/|Sequence\/|Returns\/|Delivery\/|Moves\/|Foleado\/|TareasASN\//i.test(String(p)));
      if (!interesting) return;
      if (paths.some((p) => /Config_QORVEX\.json|Planes_Generales\.txt/i.test(String(p)))) fsPendingMeta = true;
      clearTimeout(fsWatchTimer);
      fsWatchTimer = setTimeout(async () => {
        if (!X.rootDir || !X.rootDir._nativePath || X.busy || idxSyncBusy) return;
        const doMeta = fsPendingMeta; fsPendingMeta = false;
        idxSyncBusy = true;
        try {
          if (window.QorvexEngine.idxSync) await window.QorvexEngine.idxSync(X.rootDir._nativePath);
          if (doMeta && typeof TAB !== 'undefined' && TAB !== 'cap' && X.dir && !X.busy) {
            await sync({ refresh: false });
          }
        } catch (e) { console.warn('onFsChanged idxSync', e); }
        finally { idxSyncBusy = false; }
      }, 2500);
    });
  }
  bindFsWatcher();

  const css = document.createElement('style');
  css.textContent = `.chip.xl{border:1px solid rgba(34,211,238,.35);border-radius:8px;margin-right:4px}
    .chip.xl[data-s=ok] .v{color:#34D399}.chip.xl[data-s=warn] .v{color:#FBBF5A}.chip.xl[data-s=err] .v{color:#FF8A8A}
    .chip.sup{border:1px solid rgba(34,211,238,.35);border-radius:8px;cursor:pointer}.chip.sup[data-s=warn] .v{color:#FBBF5A}
    .q-busy{position:fixed;inset:0;z-index:95;display:grid;place-items:center;background:rgba(3,7,15,.7)}
    .q-busy div{background:#0B1730;border:1px solid #22406E;border-radius:12px;padding:16px 22px;display:flex;gap:12px;align-items:center;font-weight:600;color:#E6F0FF}
    .q-busy i{width:18px;height:18px;border:3px solid rgba(34,211,238,.2);border-top-color:#00E5FF;border-radius:50%;animation:qsp .8s linear infinite}
    @keyframes qsp{to{transform:rotate(360deg)}}
    .q-off{display:flex;align-items:center;gap:12px;flex-wrap:wrap;justify-content:space-between;padding:8px 14px;background:rgba(251,191,90,.14);border-bottom:1px solid rgba(251,191,90,.45);color:#FCD38A;font-size:14px;position:sticky;top:116px;z-index:18}
    .q-off[hidden]{display:none}.q-off b{color:#FFE2A8}
    .q-dev{display:flex;width:100%}.q-dev button{flex:1;height:44px;font-weight:700;letter-spacing:.1em}
    .login-card .btn.xl:not(.primary){background:rgba(8,19,42,.85);border:1px solid #27416F;color:#DCE8FF;height:48px}
    .sup-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
    .sup-b{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:16px 18px;border-radius:12px;border:1px solid #27416F;background:#0B1730;color:#E6F0FF;cursor:pointer;text-align:left;font:inherit}
    .sup-b b{font-size:17px}.sup-b small{color:#8EA3C2}.sup-b:hover,.sup-b.on{border-color:#22D3EE;box-shadow:0 0 0 2px rgba(34,211,238,.25)}
    html[data-theme="light"] .sup-b{background:#fff;border-color:#C9DAF0;color:#0B2A5B}html[data-theme="light"] .sup-b small{color:#4A6286}
    .mp-grid{grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
    .bar.mine i{background:linear-gradient(90deg,#22D3EE,#1E88FF) !important}
    .mp-row{display:grid;grid-template-columns:1fr 1fr;gap:16px}
    .mp-chart{display:flex;align-items:flex-end;gap:12px;height:190px;padding:20px 6px 0}
    .mp-col{flex:1;display:flex;flex-direction:column;align-items:center;height:100%}
    .mp-bars{flex:1;width:100%;max-width:56px;display:flex;flex-direction:column;justify-content:flex-end;position:relative}
    .mp-bars .n{position:absolute;top:-18px;left:0;right:0;text-align:center;font-size:12px;font-weight:700}
    .mp-b.v{background:linear-gradient(180deg,#22D3EE,#0891B2);border-radius:0 0 4px 4px}.mp-b.s{background:linear-gradient(180deg,#A78BFA,#7C3AED);border-radius:6px 6px 0 0}
    .mp-col small{font-size:12px;padding-top:6px;opacity:.8}
    .mp-leg{display:flex;gap:16px;font-size:12.5px;margin-top:8px;opacity:.85}.mp-leg i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;vertical-align:-1px}.mp-leg i.v{background:#22D3EE}.mp-leg i.s{background:#8B5CF6}`;
  document.head.append(css);

  /* ---------- V 14.5: un usuario, un equipo (Data Base\Ajustes\Sesiones\<No. empleado>.json) ----------
     - Al entrar: si el usuario tiene señal de otro equipo de hace menos de 10 min, se pregunta si se toma el control.
     - Cada minuto se renueva la señal. Si otro equipo tomó el control después, este guarda lo pendiente y se bloquea.
     - Al salir se libera. Sin carpeta conectada no se bloquea nada (no hay dónde avisar). */
  const SESK = 'qx_ses';
  const sesGet = () => { try { return JSON.parse(sessionStorage.getItem(SESK) || 'null'); } catch (e) { return null; } };
  const sesSet = (v) => { try { if (v) sessionStorage.setItem(SESK, JSON.stringify(v)); else sessionStorage.removeItem(SESK); } catch (e) {} };
  const sesObj = (emp, since) => { const d = QF.device(); return { emp: String(emp), dev: d.id, label: d.label, at: Date.now(), since }; };
  let beatBusy = false, kicking = false;
  async function sesOk() { return !!(X.dir && (await perm(X.dir, false))); }
  const QXses = {
    /** Antes de abrir la sesión: true = adelante · false = el usuario decidió no tomar el control */
    async claim(u) {
      if (!u || !(await sesOk().catch(() => false))) return true;
      const s = await QF.sesRead(X.dir, u.emp);
      if (QF.sesBusy(s, QF.device().id)) {
        const min = Math.max(0, Math.round((Date.now() - (+s.at || 0)) / 60000));
        const ok = await confirmBox('Sesión abierta en otro equipo', `<div>El usuario <b>${esc(u.name || u.emp)}</b> (No. ${esc(u.emp)}) está trabajando en el equipo <b>${esc(s.label || s.dev)}</b> (última señal hace ${min} min).</div><div>Si tomas el control aquí, ese equipo guarda lo que tenga pendiente y se bloquea con el aviso «Tu sesión se abrió en otro equipo».</div><div class="muted" style="font-size:12.5px">El aviso le llega a ese equipo en cuanto OneDrive sincronice (normalmente menos de 1-2 minutos).</div>`, 'Tomar el control aquí', false);
        if (!ok) return false;
      }
      const since = Date.now();
      try { await QF.sesWrite(X.dir, u.emp, sesObj(u.emp, since)); } catch (e) { console.warn('sesión', e); }
      sesSet({ emp: String(u.emp), since });
      return true;
    },
    /** Señal cada minuto; detecta si otro equipo tomó el control */
    async beat() {
      if (beatBusy || kicking || typeof ME === 'undefined' || !ME) return;
      beatBusy = true;
      try {
        if (!(await sesOk())) return;
        const me = sesGet(), dev = QF.device().id, s = await QF.sesRead(X.dir, ME.emp);
        if (!me || me.emp !== String(ME.emp)) { // sesión de antes (recarga o versión anterior): se toma si está libre
          if (QF.sesBusy(s, dev)) return QXses.kicked(s);
          const since = Date.now(); sesSet({ emp: String(ME.emp), since }); await QF.sesWrite(X.dir, ME.emp, sesObj(ME.emp, since)); return;
        }
        if (s && !s.released && s.dev && s.dev !== dev && (+s.since || 0) >= me.since) return QXses.kicked(s); // otro equipo entró después
        await QF.sesWrite(X.dir, ME.emp, sesObj(ME.emp, me.since));
      } catch (e) { console.warn('sesión', e); }
      finally { beatBusy = false; }
    },
    /** Otro equipo tomó el control: guarda lo pendiente y se bloquea */
    async kicked(s) {
      if (kicking) return; kicking = true;
      try { await sync({ refresh: false }); } catch (e) { console.warn(e); }
      sesSet(null);
      try { logout(); } catch (e) { console.warn(e); } finally { kicking = false; }
      const n = pendN();
      modal({ title: 'Tu sesión se abrió en otro equipo', cls: 'danger', body: `<div class="banner warn"><div>Tu usuario se abrió en el equipo <b>${esc((s && (s.label || s.dev)) || 'otro')}</b>. Aquí se cerró la sesión para que no se capture en dos lugares a la vez.</div></div><div>${n ? `Quedan <b>${fmtN(n)}</b> captura(s) por enviar: se envían solas al reconectar.` : 'Lo capturado aquí ya está guardado en la carpeta.'}</div><div class="muted" style="font-size:12.5px">Si fuiste tú, sigue en el otro equipo. Si no, entra de nuevo aquí y toma el control.</div>`, buttons: [{ t: 'Entendido', cls: 'primary' }] });
    },
    /** Al salir: libera la sesión (solo si es de este equipo) */
    async release(emp) {
      try {
        if (!emp || !(await sesOk())) return;
        const s = await QF.sesRead(X.dir, emp);
        if (s && s.dev === QF.device().id) await QF.sesWrite(X.dir, emp, { ...s, released: true, at: Date.now() });
      } catch (e) { console.warn('sesión', e); }
    },
  };
  window.QXses = QXses;
  const _logout = logout;
  window.logout = logout = function (...a) {
    const emp = typeof ME !== 'undefined' && ME ? ME.emp : '';
    if (window.QXAsnMob && QXAsnMob.releaseActive) { try { QXAsnMob.releaseActive(); } catch (_) {} }
    if (emp && !kicking && sesGet()) QXses.release(emp);
    sesSet(null);
    if (window.QXSesion) QXSesion.cerrar(); // Política estricta: cerrar siempre la sesión local
    return _logout(...a);
  };
  setInterval(() => QXses.beat(), 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') QXses.beat(); });

  /* ---------- Arranque ---------- */
  X.last = jget(KX.last, null);
  { const c = jget(KX.cfg, null); if (c) { X.cfg = c; } }
  if (!supported()) { setState('na'); boot(); }
  else {
    (async () => {
      let saved = null;
      // Contenedor nativo C++: leer/autodetectar carpeta raíz compartida y entrar directo al login sin pedir permiso
      if (window.QorvexNative && QorvexNative.getRootDir) {
        try {
          const info = await QorvexNative.getRootDir();
          if (info && info.path && info.exists) {
            saved = QorvexNative.dirHandle(info.path);
            X.probe = 'ok';
          } else {
            X.probe = info && info.path ? 'gone' : 'none';
            gate();
            return;
          }
        } catch (e) {
          console.warn('QorvexNative root', e);
          X.probe = 'none';
          gate();
          return;
        }
      } else {
        QXcarpeta.persist();
        try { saved = await kv('dir'); } catch (e) {}
        X.probe = await QXcarpeta.probe(saved);
      }
      if (X.probe === 'ok') {
        if (await prepRaiz(saved)) { location.reload(); return; }
        const workDir = await window.QXAuth.resolveWorkDir(saved, 'mobile', true);
        X.rootDir = saved; X.dir = workDir;
        ssSet(SS.sess, null);
        await busyRun('Conectando carpeta…', async (step) => { await QXcarpeta.migrate(workDir); step('Cargando planes y capturas…'); await sync({ refresh: false }); });
        boot();
      } else gate();
    })();
  }
  window.QXsync = sync; window.QXconnect = connect;
})();
