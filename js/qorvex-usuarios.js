/*! QORVEX · Módulo Unificado de Usuarios y Permisos para OneDrive (v1.4: catálogo común de supervisores y montacarguistas)
 *  Compartido por QORVEX Manager, QORVEX Mobile y QORVEX Surtido.
 *
 *  Estructura en la carpeta raíz seleccionada (ej. OneDrive/QORVEX/):
 *    QORVEX/
 *    ├── usuarios/
 *    │   ├── cuentas/<USUARIO>.json                (cuenta única, contraseña PBKDF2 y permisos por programa)
 *    │   └── solicitudes/<USUARIO>__<PROGRAMA>.json (cola sin conflictos en OneDrive)
 *    ├── QORVEX Manager/                           (carpeta de trabajo de QORVEX Manager y QORVEX Mobile)
 *    └── QORVEX Supply/                            (carpeta de trabajo de QORVEX Supply)
 */
(function (G) {
  'use strict';

  const DIR_USUARIOS = 'usuarios';
  const DIR_CUENTAS = 'cuentas';
  const DIR_SOLICITUDES = 'solicitudes';
  const SUB_APP = {
    motor: 'QORVEX Manager',
    mobile: 'QORVEX Manager',
    surtido: 'QORVEX Supply'
  };

  const ITER = 120000;
  const enc = new TextEncoder();

  /* ---------- Criptografía PBKDF2-SHA256 (compatible con qxsec.js) ---------- */
  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const b64 = (u8) => { let s = ''; u8.forEach((c) => { s += String.fromCharCode(c); }); return btoa(s); };
  const unb64 = (s) => Uint8Array.from(atob(String(s || '')), (c) => c.charCodeAt(0));

  async function pbkdf2(pw, salt, iter) {
    const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256));
  }

  function normUser(u) {
    return String(u || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  }

  async function hashPassword(usuario, password) {
    const u = normUser(usuario);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const derived = await pbkdf2(`${u}|${password}`, salt, ITER);
    return `p2$${ITER}$${b64(salt)}$${hex(derived)}`;
  }

  async function verifyPassword(usuario, password, storedHash) {
    const u = normUser(usuario);
    const stored = String(storedHash || '');
    if (!u || !password) return false;
    if (stored.startsWith('p2$')) {
      const [, it, s, h] = stored.split('$');
      const derived = await pbkdf2(`${u}|${password}`, unb64(s), +it || ITER);
      return hex(derived) === h;
    }
    // Compatibilidad con hash SHA-256 legado de QORVEX
    const digest = await crypto.subtle.digest('SHA-256', enc.encode(`vm|${u}|${password}`));
    return hex(digest) === stored;
  }

  /* ---------- Helpers File System Access API con reintentos para OneDrive ---------- */
  const isNF = (e) => e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');
  const isBusyErr = (e) => {
    const n = (e && e.name) || '', m = (e && e.message) || '';
    return n === 'NoModificationAllowedError' || n === 'InvalidStateError' || /lock|in use|being used|busy|uso|compartid/i.test(m);
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function withRetry(fn, tries = 4) {
    let last;
    for (let i = 0; i < tries; i++) {
      try { return await fn(); }
      catch (e) {
        last = e;
        if (!isBusyErr(e) || i === tries - 1) throw e;
        await sleep(180 * Math.pow(2, i));
      }
    }
    throw last;
  }

  async function getSub(dir, name, create = false) {
    try {
      return await dir.getDirectoryHandle(name, { create: !!create });
    } catch (e) {
      if (isNF(e) || !create) return null;
      throw e;
    }
  }

  async function ensureStructure(rootDir) {
    const uDir = await getSub(rootDir, DIR_USUARIOS, true);
    const cDir = await getSub(uDir, DIR_CUENTAS, true);
    const sDir = await getSub(uDir, DIR_SOLICITUDES, true);
    return { uDir, cDir, sDir };
  }

  /**
   * Dada la carpeta raíz QORVEX seleccionada por el usuario, devuelve la subcarpeta
   * operativa correspondiente al programa ('QORVEX Manager' o 'QORVEX Supply').
   * Si el usuario seleccionó directamente una subcarpeta interna, lanza un aviso claro
   * para que seleccione la carpeta raíz QORVEX.
   */
  async function resolveWorkDir(selectedDir, programKey, createSub = true) {
    if (!selectedDir) throw new Error('No se ha seleccionado ninguna carpeta.');
    const targetName = SUB_APP[programKey];
    if (!targetName) return selectedDir;

    const selName = String(selectedDir.name || '').trim().toLowerCase();
    if (selName === 'qorvex manager' || selName === 'qorvex supply' || selName === 'manager sequence' || selName === 'surtido esc' || selName === 'usuarios') {
      throw new Error(`Seleccionaste la subcarpeta "${selectedDir.name}". Por favor selecciona la carpeta raíz principal (ej. QORVEX) para compartir usuarios entre todos los programas.`);
    }

    if (G.QorvexEngine && G.QorvexEngine.migrateRoot && selectedDir._nativePath) {
      try {
        const mr = await G.QorvexEngine.migrateRoot(selectedDir._nativePath);
        if (mr && mr.migrated) console.info('QORVEX migración automática:', mr.actions);
      } catch (e) { console.warn('QORVEX migrateRoot:', e); }
    }

    await ensureStructure(selectedDir);
    const workDir = await getSub(selectedDir, targetName, createSub);
    return workDir;
  }

  async function readJson(dir, filename) {
    return withRetry(async () => {
      try {
        const fh = await dir.getFileHandle(filename);
        const file = await fh.getFile();
        const text = (await file.text()).replace(/^\uFEFF/, '');
        if (!text.trim()) return null;
        return JSON.parse(text);
      } catch (e) {
        if (isNF(e)) return null;
        throw e;
      }
    });
  }

  async function writeJson(dir, filename, obj) {
    const payload = JSON.stringify(obj, null, 2);
    return withRetry(async () => {
      const fh = await dir.getFileHandle(filename, { create: true });
      const w = await fh.createWritable({ keepExistingData: false });
      try {
        await w.write(payload);
        await w.close();
      } catch (e) {
        try { await w.abort(); } catch (_) {}
        throw e;
      }
    });
  }

  async function removeFile(dir, filename) {
    try { await dir.removeEntry(filename); } catch (_) {}
  }

  async function hasAnyAccount(cDir) {
    for await (const entry of cDir.values()) {
      if (entry.kind === 'file' && entry.name.endsWith('.json')) return true;
    }
    return false;
  }

  /** Estado de la cuenta y permiso para el programa (ya validada la contraseña o la sesión) */
  function evaluar(cuenta, u, programa) {
    if (cuenta.tipo === 'montacarguista') return { ok: false, code: 'NO_LOGIN', msg: 'Los montacarguistas no inician sesión en QORVEX.' };
    if (cuenta.estado_cuenta === 'suspendido' || cuenta.activo === false) {
      return { ok: false, code: 'SUSPENDED', msg: 'Tu cuenta está desactivada. Consulta al Admin Master.' };
    }

    if (cuenta.estado_cuenta === 'pendiente') {
      return { ok: false, code: 'PENDING_ACCOUNT', msg: 'Tu cuenta está pendiente de aprobación por el Admin Master.' };
    }

    // Admin Master siempre tiene acceso total en los 3 programas
    if (cuenta.rol_global === 'admin_master') {
      const defaultMasterRoles = { motor: 'admin', mobile: 'admin', surtido: 'master' };
      return { ok: true, user: cuenta, rol_programa: defaultMasterRoles[programa] || 'admin' };
    }

    const perm = cuenta.permisos && cuenta.permisos[programa];
    if (!perm || perm.estado === 'pendiente') {
      return {
        ok: false,
        code: 'NO_PROGRAM_ACCESS',
        canRequest: !perm,
        cuenta,
        msg: perm
          ? `Tu solicitud de acceso a "${SUB_APP[programa] || programa}" está pendiente de aprobación.`
          : `Tu usuario (${u}) existe, pero aún no tiene permiso para "${SUB_APP[programa] || programa}".`
      };
    }

    if (perm.estado === 'denegado') {
      return { ok: false, code: 'DENIED', msg: `No tienes autorización para usar "${SUB_APP[programa] || programa}".` };
    }

    return { ok: true, user: cuenta, rol_programa: perm.rol || 'capturista' };
  }

  /* ---------- Política de acceso estricto (V 2.0) ----------
     - NO se comparte ni persiste sesión entre ventanas ni al recargar: cada programa pide usuario y contraseña al abrir.
     - Al recargar o cerrar se descarta la sesión local; cualquier marca antigua en localStorage se limpia automáticamente. */
  const SES = 'qx_ses', SES_V = 'qx_ses_v:', SES_FIN = 'qx_ses_fin';
  const lsG = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
  const lsS = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } };
  const sha = async (t) => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));
  const marcas = () => { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(SES_V)) out.push(k); } } catch (e) { /* nada */ } return out; };
  function limpiarMarcas() { lsS(SES, null); lsS(SES_FIN, null); lsS('qx_bloq', null); marcas().forEach((k) => lsS(k, null)); }
  limpiarMarcas();
  let sesActual = null;
  window.addEventListener('pagehide', () => { sesActual = null; limpiarMarcas(); });

  const QXSesion = {
    /** Política estricta: nunca se reanuda una sesión guardada al abrir el programa */
    leer() { limpiarMarcas(); return null; },
    /** Registra la sesión solo en memoria para la ventana actual */
    async abrir(cuenta) {
      limpiarMarcas();
      const sid = hex(crypto.getRandomValues(new Uint8Array(16)));
      sesActual = { usuario: normUser(cuenta.usuario), nombre: cuenta.nombre || '', sid, k: await sha(`${sid}|${cuenta.password_hash}`), t: Date.now() };
      lsS('qx_act', Date.now());
    },
    unir() { /* sin persistencia entre ventanas */ },
    /** Política estricta: siempre pide usuario y contraseña al abrir */
    async reanudar() { limpiarMarcas(); sesActual = null; return { ok: false, code: 'NO_SESSION' }; },
    /** Salir: limpia la sesión actual y cualquier resto previo */
    cerrar() { sesActual = null; limpiarMarcas(); },
    soltar() { sesActual = null; limpiarMarcas(); },
    limpiarSesion() { sesActual = null; limpiarMarcas(); },
    alCambiar() { /* cada programa maneja su propia sesión independiente */ },
    async renovar(cuenta) { if (sesActual && sesActual.usuario === normUser(cuenta.usuario)) sesActual.k = await sha(`${sesActual.sid}|${cuenta.password_hash}`); },
  };

  /* ---------- Catálogo común (V 1.4) ----------
     - Supervisores: el Admin master y quien tenga puesto Supervisor o Administrador aprobado en cualquiera
       de los tres programas. Las listas de supervisores de Manager, Mobile y Surtido salen de aquí.
     - Montacarguistas: cuentas sin contraseña ni acceso (tipo 'montacarguista'), con su número de empleado como usuario. */
  const SUP_ROLES = ['admin', 'supervisor', 'administrador', 'master'];
  const PROGS = ['motor', 'mobile', 'surtido'];
  const esMontacarguista = (c) => !!c && c.tipo === 'montacarguista';
  const cuentaActiva = (c) => !!c && c.activo !== false && (c.estado_cuenta || 'activo') === 'activo';
  function esSupervisor(c) {
    if (!cuentaActiva(c) || esMontacarguista(c)) return false;
    if (c.rol_global === 'admin_master') return true;
    const p = c.permisos || {};
    return PROGS.some((k) => p[k] && p[k].estado === 'aprobado' && SUP_ROLES.includes(p[k].rol));
  }
  const porNombre = (a, b) => String(a.nombre || a.usuario).localeCompare(String(b.nombre || b.usuario), 'es');

  /* ---------- API Pública ---------- */
  const QXAuth = {
    SUB_APP,
    normUser,
    hashPassword,
    verifyPassword,
    ensureStructure,
    resolveWorkDir,

    async needsFirst(rootDir) {
      if (!rootDir) return false;
      const { cDir } = await ensureStructure(rootDir);
      return !(await hasAnyAccount(cDir));
    },

    /** V 1.3: ajustes de sesión para los tres programas (usuarios/ajustes_sesion.json): { bloqueoMin } */
    async leerAjustes(rootDir) {
      const { uDir } = await ensureStructure(rootDir);
      return (await readJson(uDir, 'ajustes_sesion.json')) || {};
    },
    async guardarAjustes(rootDir, cambios) {
      const { uDir } = await ensureStructure(rootDir);
      const a = Object.assign((await readJson(uDir, 'ajustes_sesion.json')) || {}, cambios, { actualizado: new Date().toISOString() });
      await writeJson(uDir, 'ajustes_sesion.json', a);
      return a;
    },

    /** V 1.4: permisos por rol de los tres programas (usuarios/permisos_rol.json):
        { mm: matriz de Manager y Mobile (la de permisos.js), surtido: { rol: [claves] } } */
    async leerPermisosRol(rootDir) {
      const { uDir } = await ensureStructure(rootDir);
      return (await readJson(uDir, 'permisos_rol.json')) || {};
    },
    async guardarPermisosRol(rootDir, cambios, por) {
      const { uDir } = await ensureStructure(rootDir);
      const a = Object.assign((await readJson(uDir, 'permisos_rol.json')) || {}, cambios, { actualizado: new Date().toISOString(), por: por || '' });
      await writeJson(uDir, 'permisos_rol.json', a);
      return a;
    },

    async getAccount(rootDir, usuario) {
      const u = normUser(usuario);
      if (!u) return null;
      const { cDir } = await ensureStructure(rootDir);
      return await readJson(cDir, `${u}.json`);
    },

    async listAccounts(rootDir) {
      if (G.QorvexEngine && G.QorvexEngine.usersBundle && rootDir && rootDir._nativePath) {
        try {
          const b = await G.QorvexEngine.usersBundle(rootDir._nativePath);
          if (b && b.ok && Array.isArray(b.accounts)) {
            return b.accounts.filter((d) => d && d.usuario).sort((a, b2) => {
              if (a.rol_global === 'admin_master') return -1;
              if (b2.rol_global === 'admin_master') return 1;
              return String(a.usuario).localeCompare(String(b2.usuario));
            });
          }
        } catch (e) { console.warn('QorvexEngine.usersBundle fallback JS:', e); }
      }
      const { cDir } = await ensureStructure(rootDir);
      const names = [];
      for await (const entry of cDir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) names.push(entry.name);
      }
      // Lectura paralela y tolerante a archivos en sincronización de OneDrive
      const settled = await Promise.all(names.map(async (name) => {
        try { return await readJson(cDir, name); }
        catch (e) { console.warn('QORVEX Auth: no se pudo leer', name, e); return null; }
      }));
      const list = settled.filter((d) => d && d.usuario);
      return list.sort((a, b) => {
        if (a.rol_global === 'admin_master') return -1;
        if (b.rol_global === 'admin_master') return 1;
        return String(a.usuario).localeCompare(String(b.usuario));
      });
    },

    async saveAccount(rootDir, cuenta) {
      const u = normUser(cuenta.usuario);
      if (!u) throw new Error('Usuario inválido.');
      cuenta.usuario = u;
      cuenta.updated = new Date().toISOString();
      const { cDir } = await ensureStructure(rootDir);
      await writeJson(cDir, `${u}.json`, cuenta);
      return cuenta;
    },

    esMontacarguista,
    esSupervisor,
    /** Supervisores de los tres programas: [{ usuario, nombre }] ordenados por nombre */
    async supervisores(rootDir) {
      return (await this.listAccounts(rootDir)).filter(esSupervisor).sort(porNombre).map((a) => ({ usuario: a.usuario, nombre: a.nombre || a.usuario }));
    },
    /** Montacarguistas (activos y de baja), ordenados por nombre */
    async montacarguistas(rootDir) {
      return (await this.listAccounts(rootDir)).filter(esMontacarguista).sort(porNombre);
    },
    /** Siguiente número libre M001, M002… (usados = números ya apartados que aún no se guardan) */
    async siguienteMonta(rootDir, usados) {
      const ns = (await this.listAccounts(rootDir)).map((a) => a.usuario).concat(usados || []);
      let n = 0; ns.forEach((u) => { const m = /^M(\d+)$/.exec(String(u)); if (m) n = Math.max(n, +m[1]); });
      return 'M' + String(n + 1).padStart(3, '0');
    },
    /** Alta o cambio de un montacarguista. antes = número anterior si se le cambió el número */
    async guardarMontacarguista(rootDir, { numero, nombre, activo, antes }) {
      const u = normUser(numero), nom = String(nombre || '').trim().replace(/\s+/g, ' ');
      if (!/^[A-Z0-9_-]{1,15}$/.test(u)) throw new Error('El número de empleado debe tener de 1 a 15 letras o números.');
      if (!nom) throw new Error('Escribe el nombre del montacarguista.');
      const { cDir } = await ensureStructure(rootDir);
      const prev = antes ? await readJson(cDir, `${normUser(antes)}.json`) : null;
      const ex = await readJson(cDir, `${u}.json`);
      if (ex && (!esMontacarguista(ex) || normUser(antes || '') !== u)) { // alta o cambio a un número que ya tiene alguien
        throw new Error(esMontacarguista(ex) ? `El número ${u} ya es de ${ex.nombre}.` : `El número ${u} ya es el usuario de ${ex.nombre || u} (cuenta QORVEX).`);
      }
      const c = ex || prev || { tipo: 'montacarguista', rol_global: 'usuario', permisos: { surtido: { estado: 'denegado', rol: 'montacarguista' } }, creado: new Date().toISOString() };
      Object.assign(c, { usuario: u, nombre: nom, tipo: 'montacarguista', activo: activo !== false, estado_cuenta: activo !== false ? 'activo' : 'suspendido' });
      delete c.password_hash;
      await this.saveAccount(rootDir, c);
      if (prev && normUser(antes) !== u) await removeFile(cDir, `${normUser(antes)}.json`);
      return c;
    },

    async deleteAccount(rootDir, usuario) {
      const u = normUser(usuario);
      if (!u) return;
      const { cDir } = await ensureStructure(rootDir);
      const acc = await readJson(cDir, `${u}.json`);
      if (acc && acc.rol_global === 'admin_master') throw new Error('No se puede eliminar al Admin Master.');
      await removeFile(cDir, `${u}.json`);
    },

    /**
     * Valida acceso para 'motor' | 'mobile' | 'surtido'
     */
    async login(rootDir, usuario, password, programa) {
      const u = normUser(usuario);
      if (!u || !password) return { ok: false, code: 'INVALID_INPUT', msg: 'Ingresa usuario y contraseña.' };

      const { cDir } = await ensureStructure(rootDir);
      const cuenta = await readJson(cDir, `${u}.json`);

      if (!cuenta) {
        return { ok: false, code: 'NOT_FOUND', msg: 'Usuario no registrado. Puedes solicitar tu registro en la pestaña Registrarse.' };
      }

      if (esMontacarguista(cuenta)) {
        return { ok: false, code: 'NO_LOGIN', msg: 'Ese número es de un montacarguista: los montacarguistas no inician sesión en QORVEX.' };
      }
      const passOk = await verifyPassword(u, password, cuenta.password_hash);
      if (!passOk) {
        return { ok: false, code: 'BAD_PASSWORD', msg: 'Usuario o contraseña incorrectos.' };
      }
      return evaluar(cuenta, u, programa);
    },

    /**
     * Registra un usuario nuevo (el primero se vuelve Admin Master automáticamente)
     * o crea una solicitud de acceso a un programa adicional si el usuario ya existe.
     */
    async solicitarAcceso(rootDir, { usuario, nombre, password, programa }) {
      const u = normUser(usuario);
      if (!u || u.length < 2) throw new Error('Usuario inválido (mínimo 2 caracteres alfanuméricos).');
      if (u === 'ADMIN' || u === 'MAESTRA') throw new Error('Ese usuario está reservado.');

      const { cDir, sDir } = await ensureStructure(rootDir);
      const existe = await readJson(cDir, `${u}.json`);

      // Caso 1: Carpeta virgen sin cuentas -> crear primer Admin Master activo en los 3 programas
      if (!existe && !(await hasAnyAccount(cDir))) {
        if (!nombre || String(nombre).trim().length < 3) throw new Error('Escribe tu nombre completo.');
        if (!password || password.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
        const master = {
          usuario: u,
          nombre: String(nombre).trim(),
          password_hash: await hashPassword(u, password),
          rol_global: 'admin_master',
          estado_cuenta: 'activo',
          activo: true,
          must: false,
          permisos: {
            motor: { estado: 'aprobado', rol: 'admin' },
            mobile: { estado: 'aprobado', rol: 'admin' },
            surtido: { estado: 'aprobado', rol: 'master' }
          },
          creado: new Date().toISOString()
        };
        await writeJson(cDir, `${u}.json`, master);
        return { status: 'MASTER_CREATED', msg: 'Admin Master creado en la carpeta raíz. Ya puedes iniciar sesión en los 3 programas.' };
      }

      // Caso 2: Usuario nuevo -> crea archivo único en usuarios/solicitudes/
      if (!existe) {
        if (!nombre || String(nombre).trim().length < 3) throw new Error('Escribe tu nombre completo.');
        if (!password || password.length < 4) throw new Error('La contraseña debe tener al menos 4 caracteres.');
        const reqFile = `${u}__${programa}.json`;
        await writeJson(sDir, reqFile, {
          tipo: 'nuevo_usuario',
          usuario: u,
          nombre: String(nombre).trim(),
          password_hash: await hashPassword(u, password),
          programa,
          programa_nombre: SUB_APP[programa] || programa,
          fecha: new Date().toISOString()
        });
        return { status: 'PENDING', msg: 'Registro enviado. Un Admin Master debe aprobar tu cuenta.' };
      }

      // Caso 3: Usuario ya existe -> valida su contraseña y solicita permiso para este programa
      if (esMontacarguista(existe)) throw new Error('Ese número es de un montacarguista: elige otro usuario.');
      const passOk = await verifyPassword(u, password, existe.password_hash);
      if (!passOk) throw new Error('Contraseña incorrecta para el usuario existente.');

      const reqFile = `${u}__${programa}.json`;
      await writeJson(sDir, reqFile, {
        tipo: 'nuevo_programa',
        usuario: u,
        nombre: existe.nombre,
        programa,
        programa_nombre: SUB_APP[programa] || programa,
        fecha: new Date().toISOString()
      });
      return { status: 'PENDING', msg: `Solicitud enviada para "${SUB_APP[programa] || programa}". El Admin Master puede aprobarla desde cualquier programa.` };
    },

    async listarSolicitudes(rootDir) {
      if (G.QorvexEngine && G.QorvexEngine.usersBundle && rootDir && rootDir._nativePath) {
        try {
          const b = await G.QorvexEngine.usersBundle(rootDir._nativePath);
          if (b && b.ok && Array.isArray(b.requests)) {
            return b.requests.map((d) => ({ file: d.file || `${d.usuario}__${d.programa}.json`, ...d }))
              .sort((a, b2) => (a.fecha || '').localeCompare(b2.fecha || ''));
          }
        } catch (e) { console.warn('QorvexEngine.usersBundle requests fallback JS:', e); }
      }
      const { sDir } = await ensureStructure(rootDir);
      const names = [];
      for await (const entry of sDir.values()) {
        if (entry.kind === 'file' && entry.name.endsWith('.json')) names.push(entry.name);
      }
      const settled = await Promise.all(names.map(async (name) => {
        try { const d = await readJson(sDir, name); return d ? { file: name, ...d } : null; }
        catch (e) { console.warn('QORVEX Auth: solicitud omitida', name, e); return null; }
      }));
      return settled.filter(Boolean).sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
    },

    async aprobarSolicitud(rootDir, filename, rolesPorPrograma) {
      const { cDir, sDir } = await ensureStructure(rootDir);
      const sol = await readJson(sDir, filename);
      if (!sol) throw new Error('La solicitud ya fue procesada o no existe.');

      let cuenta = await readJson(cDir, `${sol.usuario}.json`);
      if (!cuenta) {
        cuenta = {
          usuario: sol.usuario,
          nombre: sol.nombre,
          password_hash: sol.password_hash,
          rol_global: 'usuario',
          estado_cuenta: 'activo',
          activo: true,
          must: false,
          permisos: {},
          creado: sol.fecha || new Date().toISOString()
        };
      }

      cuenta.estado_cuenta = 'activo';
      cuenta.activo = true;
      cuenta.permisos = cuenta.permisos || {};

      // rolesPorPrograma puede ser un objeto { motor: 'capturista', mobile: 'validador', surtido: 'capturista' }
      // o un string simple para aprobar solo el programa solicitado
      if (typeof rolesPorPrograma === 'object' && rolesPorPrograma !== null) {
        for (const [prog, rol] of Object.entries(rolesPorPrograma)) {
          if (rol) {
            cuenta.permisos[prog] = { estado: 'aprobado', rol };
          }
        }
      } else {
        const defaultRoles = { motor: 'capturista', mobile: 'validador', surtido: 'capturista' };
        cuenta.permisos[sol.programa] = {
          estado: 'aprobado',
          rol: rolesPorPrograma || defaultRoles[sol.programa] || 'capturista'
        };
      }

      await writeJson(cDir, `${sol.usuario}.json`, cuenta);
      await removeFile(sDir, filename);
      return cuenta;
    },

    async rechazarSolicitud(rootDir, filename) {
      const { cDir, sDir } = await ensureStructure(rootDir);
      const sol = await readJson(sDir, filename);
      if (sol) {
        const cuenta = await readJson(cDir, `${sol.usuario}.json`);
        if (cuenta) {
          cuenta.permisos = cuenta.permisos || {};
          cuenta.permisos[sol.programa] = { estado: 'denegado', rol: '' };
          await writeJson(cDir, `${sol.usuario}.json`, cuenta);
        }
      }
      await removeFile(sDir, filename);
    }
  };


  /* ---------- Cierre de sesión por inactividad y al volver de suspensión (V 2.0) ----------
     - Al detectar inactividad (usuarios/ajustes_sesion.json → bloqueoMin, 15 min por defecto, 0 = nunca)
       o al volver de suspensión/hibernación (> 2 min de salto en el reloj), se CIERRA la sesión por completo
       y se regresa al inicio de sesión para pedir usuario y contraseña nuevamente.
     - Cada programa libera su control de edición antes de cerrar. */
  const BLQ = 'qx_bloq', ACTK = 'qx_act', BMIN = 'qx_bloq_min';
  const SUSP = 2 * 60000, TICK = 5000;
  const QXBloqueo = (() => {
    let cfg = null, last = Date.now(), tick = Date.now(), ajT = 0, iniciado = false, cerrando = false;
    const minutos = () => { const v = lsG(BMIN); return v == null || isNaN(+v) ? 15 : Math.max(0, +v); };
    const usuario = () => { try { return cfg && cfg.usuario && cfg.usuario(); } catch (e) { return null; } };
    const raiz = () => { try { return cfg && cfg.raiz && cfg.raiz(); } catch (e) { return null; } };
    const ultima = () => last;
    function actividad() { if (cerrando) return; last = Date.now(); if (last - (+lsG(ACTK) || 0) > 5000) lsS(ACTK, last); }
    async function cargarAjustes() {
      const r = raiz(); if (!r) return; ajT = Date.now();
      try { const a = await QXAuth.leerAjustes(r); if (a && a.bloqueoMin != null) lsS(BMIN, +a.bloqueoMin); } catch (e) { /* sin carpeta: se usa lo último leído */ }
    }
    function revisar() {
      const now = Date.now(), gap = now - tick; tick = now;
      const u = usuario(); if (!u) { cerrando = false; last = now; return; }
      if (now - ajT > 5 * 60000) cargarAjustes();
      if (cerrando) return;
      if (gap > SUSP) return cerrarPor('susp');
      const m = minutos();
      if (m > 0 && now - ultima() >= m * 60000) cerrarPor('idle');
    }
    async function cerrarPor(motivo) {
      const u = usuario(); if (!u || cerrando) return;
      cerrando = true;
      limpiarMarcas();
      try {
        if (cfg.alExpirar) await cfg.alExpirar(motivo);
        else if (cfg.cambiarUsuario) await cfg.cambiarUsuario(motivo);
      } catch (e) { console.warn('cierre por inactividad', e); }
      finally { last = Date.now(); tick = Date.now(); setTimeout(() => { cerrando = false; }, 1500); }
    }
    function liberar() { limpiarMarcas(); last = Date.now(); tick = Date.now(); cerrando = false; }
    return {
      iniciar(o) {
        cfg = o;
        if (!iniciado) {
          iniciado = true;
          ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => document.addEventListener(t, actividad, { passive: true, capture: true }));
          let mm = 0; document.addEventListener('mousemove', () => { const n = Date.now(); if (n - mm > 4000) { mm = n; actividad(); } }, { passive: true, capture: true });
          setInterval(revisar, TICK);
          document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') revisar(); });
        }
        cargarAjustes();
      },
      revisarAlEntrar() { last = Date.now(); tick = Date.now(); cerrando = false; limpiarMarcas(); },
      bloquear: (motivo) => cerrarPor(motivo || 'idle'),
      liberar, cargarAjustes,
      bloqueado: () => cerrando,
      ultimaActividad: ultima,
      minutos,
      fijarMinutos(m) { lsS(BMIN, Math.max(0, +m || 0)); },
    };
  })();

  G.QXAuth = QXAuth;
  G.QXBloqueo = QXBloqueo;
  G.QXSesion = QXSesion;
})(window);
