/*! QORVEX · © 2026 CH Industrial Solutions · Todos los derechos reservados. Software propietario: prohibida su copia, modificación o distribución sin autorización por escrito. Ver LEGAL.md y LICENSE.txt. */
/* =====================================================================
   ayuda-escaneo.js — ayuda visual al escanear (V 13.07.02). Solo AVISA: nunca bloquea ni borra.
   1. CIA del job: se busca el job en el Plan General (columna D, Cia) y se muestra
      «CIA L1 · 011» con el color de esa CIA (QORVEX › CONFIG › External Sequence Status).
      Si el job no está en el Plan: aviso ámbar.
   2. Escaneo cruzado:
      - Campo JOB: el campo quita las letras (BC202526 → 202526), así que se revisa lo que
        mandó el ESCÁNER antes de quitarlas. Si llegó una etiqueta (CAA0001 / CA001) → aviso.
        Fuera de Arnés el job es solo números: cualquier letra → aviso.
      - Campo Caja / Rack / Contenedor: debe ser una etiqueta QORVEX (CAA0001 o anterior CA001).
        Si parece un job → aviso.
      - Mismo valor en contenedor y job → aviso.
   ===================================================================== */
(function () {
  'use strict';
  const JOBSEL = 'input.job, input.cj', CONTSEL = '#cont, input.cc, #eC';
  const LABEL = /^[A-Z]{1,4}\d{3,4}$/;          // etiqueta QORVEX: CAA0001 (nueva) o CA001 (anterior)
  const LABEL_STRICT = /^([VSR][A-Z]{2,3}\d{3,4}|[A-Z]{3}\d{4}|[A-Z]{2}\d{3})$/; // Progresivo 3+3/3+4/4+4 con letra de operación o formatos anteriores
  const JOBLIKE = /^([A-Z]{0,3}\d{5,}|\d{1,6})$/;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const up = (v) => String(v ?? '').replace(/[\x00-\x1f\x7f]/g, '').trim().toUpperCase();
  const comp = (inp) => { const h = inp.closest('[data-comp]'); if (h) return h.dataset.comp; try { return (typeof CAP !== 'undefined' && CAP && CAP.comp) || ''; } catch (e) { return ''; } };
  const sw = (c) => { try { return typeof isSw === 'function' && isSw(c); } catch (e) { return false; } };
  const snd = (k) => { try { if (typeof beep === 'function') beep(k); } catch (e) { /* sin sonido */ } };

  /* ---------- CSS ---------- */
  const st = document.createElement('style');
  st.textContent = `.qx-hint{display:flex;flex-wrap:wrap;gap:4px 6px;margin-top:4px;font-size:12.5px;font-weight:700;line-height:1.3}
  .qx-hint:empty{display:none}
  .qx-hint .cia{display:inline-flex;align-items:center;gap:5px;padding:2px 9px;border-radius:999px;color:#fff;letter-spacing:.02em;box-shadow:0 1px 3px rgba(0,0,0,.25)}
  .qx-hint .cia i{width:7px;height:7px;border-radius:50%;background:rgba(255,255,255,.85)}
  .qx-hint .nf{padding:2px 9px;border-radius:999px;background:rgba(245,158,11,.16);color:#B45309;border:1px solid rgba(245,158,11,.55)}
  .qx-hint .bad{flex-basis:100%;padding:4px 9px;border-radius:8px;background:rgba(229,72,77,.14);color:#E5484D;border:1px solid rgba(229,72,77,.5)}
  html:not([data-theme="light"]) .qx-hint .nf{color:#FBBF5A}
  html:not([data-theme="light"]) .qx-hint .bad{color:#FF9B9B}
  td .qx-hint{font-size:11.5px}`;
  document.head.append(st);

  /* ---------- CIAs (configuración del Manager) ---------- */
  const DEF = { L1: '#2563EB', L2: '#16A34A', SATX: '#EA580C', TULSA: '#7C3AED', SAP: '#0D9488', TSC: '#DB2777' };
  const PAL = ['#2563EB', '#16A34A', '#EA580C', '#7C3AED', '#0D9488', '#DB2777', '#CA8A04', '#DC2626', '#0891B2', '#4F46E5', '#65A30D', '#9333EA'];
  const DEF_CIAS = [['L1', '011'], ['L2', '065'], ['SATX', '044'], ['TULSA', '014'], ['SAP', '002'], ['TSC', '498']];
  const code = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d ? d.padStart(3, '0') : up(v); };
  function cias() {
    const r = (window.QX && QX.cfg && QX.cfg.report) || {};
    const L = (Array.isArray(r.cias) && r.cias.length ? r.cias : DEF_CIAS.map(([n, c]) => ({ n, c }))).map((c) => ({ n: String(c.n || '').trim(), c: String(c.c || '').trim(), k: /^#[0-9A-Fa-f]{6}$/.test(c.k || '') ? c.k : '' }));
    const used = new Set();
    L.forEach((c) => { if (!c.k && DEF[c.n.toUpperCase()]) c.k = DEF[c.n.toUpperCase()]; if (c.k) used.add(c.k.toUpperCase()); });
    L.forEach((c, i) => { if (!c.k) { c.k = PAL.find((x) => !used.has(x)) || PAL[i % PAL.length]; used.add(c.k); } });
    return L;
  }
  function ciaOf(job) {
    const X = window.QX; if (!X || !X.planCia || !job) return null;           // sin Plan General: no se muestra nada
    const j = window.QXnormJob ? QXnormJob(job) : job;
    if (!X.planCia.has(j)) return { nf: true };
    const cc = code(X.planCia.get(j)), hit = cias().find((c) => code(c.c) === cc || up(c.n) === up(X.planCia.get(j)));
    return hit ? { n: hit.n, c: hit.c, k: hit.k } : { n: '', c: X.planCia.get(j) || '—', k: '#64748B' };
  }

  /* ---------- Lo que mandó el escáner (antes de quitar letras) ---------- */
  window.addEventListener('input', (e) => {
    const t = e.target; if (!t || !t.matches) return;
    if (t.matches(JOBSEL)) {
      const v = String(t.value || '');
      if (!v) t._raw = '';
      else if (e.inputType === 'insertText' && e.data != null) t._raw = up((t._raw || '') + e.data);
      else t._raw = up(v);
    }
    if (t.matches(JOBSEL) || t.matches(CONTSEL)) { clearTimeout(t._qxT); t._qxT = setTimeout(() => check(t), 260); }
  }, true);
  document.addEventListener('focusout', (e) => { const t = e.target; if (t && t.matches && (t.matches(JOBSEL) || t.matches(CONTSEL))) setTimeout(() => check(t), 0); }, true);
  document.addEventListener('focusin', (e) => { const t = e.target; if (t && t.matches && t.matches(JOBSEL) && !t.value) t._raw = ''; }, true);

  /* ---------- Revisión de un campo ---------- */
  function hintEl(inp) {
    const f = inp.closest('.field') || inp.parentElement; if (!f) return null;
    let h = f.querySelector(':scope > .qx-hint');
    if (!h) { h = document.createElement('div'); h.className = 'qx-hint'; f.append(h); }
    return h;
  }
  const pairOf = (inp) => {
    const tr = inp.closest('tr');
    if (inp.matches('input.cc')) return tr ? [...tr.querySelectorAll(JOBSEL)] : [];
    if (inp.matches(JOBSEL)) { const c = (tr && tr.querySelector('input.cc')) || (inp.id === 'eJ' ? document.getElementById('eC') : document.getElementById('cont')); return c ? [c] : []; }
    if (inp.id === 'eC') return [document.getElementById('eJ')].filter(Boolean);
    return [...document.querySelectorAll('#main input.job')];
  };
  const same = (a, b) => { const x = up(a), y = up(b); if (!x || !y) return false; if (x === y) return true; const dx = x.replace(/\D/g, ''), dy = y.replace(/\D/g, ''); return dx.length >= 3 && dx === dy && /\d/.test(x) && /\d/.test(y) && (/^\d+$/.test(x) || /^\d+$/.test(y)); };

  function check(inp) {
    if (!inp || !inp.isConnected) return;
    const h = hintEl(inp); if (!h) return;
    const v = up(inp.value), out = [];
    if (!v) { inp._raw = ''; if (h.innerHTML) h.innerHTML = ''; inp._qxW = ''; return; }
    const c = comp(inp);
    if (inp.matches(JOBSEL)) {
      const raw = up(inp._raw || v), isSwId = inp.matches('input.cj') && sw(c), what = isSwId ? 'ID' : 'JOB';
      if (LABEL_STRICT.test(raw)) out.push(`<span class="bad">⚠ Escaneaste una ETIQUETA (${esc(raw)}) en el campo ${what}. Revisa y escanea el ${what.toLowerCase()}.</span>`);
      else if (/[A-Z]/.test(raw) && c !== 'Arnés' && !(window.QXjobPC && QXjobPC(c, raw))) out.push(`<span class="bad">⚠ El ${what.toLowerCase()} de ${esc(c || 'este componente')} lleva solo números y llegó «${esc(raw)}». ¿Es una etiqueta?</span>`);
      const badScan = out.length > 0;
      const mate = pairOf(inp).find((o) => o && o !== inp && (same(o.value, raw) || same(o.value, v)));
      if (mate) out.push('<span class="bad">⚠ Es el mismo valor que la etiqueta del contenedor.</span>');
      if (!isSwId && !badScan) {
        const ci = ciaOf(v);
        if (ci && ci.nf) out.push('<span class="nf">Job no está en el Plan General</span>');
        else if (ci) out.push(`<span class="cia" style="background:${esc(ci.k)}"><i></i>CIA ${esc(ci.n ? `${ci.n} · ${ci.c}` : ci.c)}</span>`);
      }
    } else {
      if (!LABEL.test(v)) out.push(JOBLIKE.test(v) ? `<span class="bad">⚠ «${esc(v)}» parece un JOB, no una etiqueta. Aquí va la etiqueta del contenedor (ej. VAAA0001).</span>` : `<span class="bad">⚠ «${esc(v)}» no tiene formato de etiqueta QORVEX (ej. VAAA0001).</span>`);
      const mate = pairOf(inp).find((o) => o && o !== inp && (same(o.value, v) || same(o._raw, v)));
      if (mate) out.push('<span class="bad">⚠ La etiqueta y el job tienen el mismo valor.</span>');
    }
    const html = out.join(''); if (h.innerHTML !== html) h.innerHTML = html;
    const w = out.some((x) => x.includes('class="bad"')) ? `${v}|${inp._raw || ''}` : '';
    if (w && w !== inp._qxW) snd('err');          // un solo sonido por valor; no bloquea
    inp._qxW = w;
  }

  /* Valores ya puestos (borrador restaurado) y Plan recién cargado */
  let T = null;
  const all = () => document.querySelectorAll(`${JOBSEL}, ${CONTSEL}`).forEach((i) => { if (i.value && !i.closest('.field')?.querySelector(':scope > .qx-hint:not(:empty)')) check(i); });
  new MutationObserver(() => { clearTimeout(T); T = setTimeout(all, 120); }).observe(document.documentElement, { childList: true, subtree: true });
  window.QXayuda = { check, recheck: () => document.querySelectorAll(`${JOBSEL}, ${CONTSEL}`).forEach((i) => i.value && check(i)), ciaOf, cias };
})();
