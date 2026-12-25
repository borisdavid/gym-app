// Données : copie locale immédiate + file d'attente (outbox) envoyée à la base
// partagée entre appareils. Rien d'autre dans l'appli ne connaît l'hébergeur.
(function (root) {
  const L = root.GymLogic;
  const COLLS = ['exercises', 'programs', 'sessions'];
  const data = { exercises: {}, programs: {}, sessions: {} };
  const outbox = { exercises: {}, programs: {}, sessions: {} };
  const synced = new Set();
  let KEY = '', db = null, state = 'loading', flushing = false, timer = 0, wait = 0, cb = {}, durable = true;

  const persist = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ data, outbox })); durable = true; }
    catch { durable = false; }
  };
  const restore = () => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s) for (const c of COLLS) { Object.assign(data[c], s.data[c]); Object.assign(outbox[c], s.outbox[c]); }
    } catch { /* stockage local absent ou illisible : la base fera foi */ }
  };
  const pending = () => COLLS.reduce((n, c) => n + Object.keys(outbox[c]).length, 0);
  const setState = (s) => { if (s) state = s; cb.status && cb.status({ state, pending: pending(), durable }); };

  const queue = (coll, id, del, at) => {
    outbox[coll][id] = { del, at };
    persist(); setState(); schedule(700);
  };
  const put = (coll, doc) => {
    const old = data[coll][doc.id];
    doc.updatedAt = Math.max(Date.now(), ((old && old.updatedAt) || 0) + 1);
    data[coll][doc.id] = doc;
    queue(coll, doc.id, false, doc.updatedAt);
  };
  const del = (coll, id) => {
    const old = data[coll][id];
    delete data[coll][id];
    queue(coll, id, true, Math.max(Date.now(), ((old && old.updatedAt) || 0) + 1));
  };

  const schedule = (ms) => { clearTimeout(timer); timer = setTimeout(flush, ms); };
  const limit = (p, ms) => Promise.race([p, new Promise((_, no) =>
    setTimeout(() => no({ code: 'deadline-exceeded' }), ms))]);

  async function flush() {
    if (!db || flushing) return;
    // Hors ligne, rien n'est confié au SDK : il enverrait plus tard une version dépassée.
    if (navigator.onLine === false) return setState('offline');
    flushing = true;
    try {
      for (const c of COLLS) for (const [id, o] of Object.entries(outbox[c])) {
        const ref = db.doc(c + '/' + id);
        await limit(o.del ? ref.delete() : ref.set(JSON.parse(JSON.stringify(data[c][id]))), 30000);
        if (outbox[c][id] === o) delete outbox[c][id];
        persist();
      }
      wait = 0;
      if (state !== 'loading') setState('ok');
    } catch (e) {
      const code = e && e.code;
      const hard = ['permission-denied', 'unauthenticated', 'invalid-argument'].includes(code);
      setState(hard ? 'refused' : 'offline');
      wait = Math.min(60000, (wait || 2500) * 2);
    }
    flushing = false;
    if (pending()) schedule(wait || 700);
  }

  function subscribe() {
    const slow = setTimeout(() => { if (state === 'loading') setState('offline'); cb.change(); }, 10000);
    for (const c of COLLS) {
      db.collection(c).onSnapshot((snap) => {
        const server = {};
        for (const d of snap.docs) server[d.id] = JSON.parse(JSON.stringify(d.data()));
        const complete = !snap.metadata.fromCache;
        const before = JSON.stringify(data[c]);
        const m = L.merge(data[c], server, outbox[c], complete);
        for (const id of m.dropped) delete outbox[c][id];
        data[c] = m.docs;
        if (complete) {
          synced.add(c);
          if (synced.size === COLLS.length) {
            clearTimeout(slow);
            if (state !== 'ok') { setState('ok'); if (pending()) schedule(0); }
          }
        }
        persist();
        if (before !== JSON.stringify(data[c]) || complete) cb.change();
      }, () => { clearTimeout(slow); setState('refused'); cb.change(); });
    }
  }

  // connect() ouvre la base de la personne ; key sépare les copies locales par compte.
  function init({ key, connect, ...callbacks }) {
    KEY = key; cb = callbacks;
    restore(); setState();
    addEventListener('online', () => { wait = 0; schedule(0); });
    addEventListener('offline', () => setState('offline'));
    document.addEventListener('visibilitychange', () => { if (pending()) schedule(0); });
    db = connect();
    subscribe();
    if (pending()) schedule(0);
  }

  const backup = () => ({ format: 'carnet-muscu', version: 1, data: JSON.parse(JSON.stringify(data)) });
  // Ajoute une sauvegarde sans écraser ce qui est plus récent ici.
  const load = (b) => {
    if (!b || b.format !== 'carnet-muscu' || b.version !== 1 || !b.data) throw new Error('format');
    const okDoc = { exercises: (d) => Array.isArray(d.muscles), programs: (d) => Array.isArray(d.days), sessions: (d) => Array.isArray(d.items) };
    const docs = COLLS.flatMap((c) => Object.values(b.data[c] || {}).map((d) => [c, d]));
    if (!docs.every(([c, d]) => d && /^[\w-]{1,80}$/.test(d.id) && typeof d.updatedAt === 'number' && okDoc[c](d))) throw new Error('format');
    let n = 0;
    for (const [c, d] of docs) {
      if (data[c][d.id] && data[c][d.id].updatedAt >= d.updatedAt) continue;
      put(c, JSON.parse(JSON.stringify(d))); n++;
    }
    return n;
  };
  const forget = () => { clearTimeout(timer); db = null; try { localStorage.removeItem(KEY); } catch { /* rien à effacer */ } };

  root.GymStore = { init, put, del, data, pending, backup, load, forget, ready: () => synced.size === COLLS.length || state !== 'loading' };
})(this);
