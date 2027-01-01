// Séance en équipe : relie ma séance en cours au document partagé teams/<code>.
// Tout se déduit de ma séance, enregistrée sur l'appareil : après une coupure, sync() remet tout à jour.
(function (root) {
  const L = root.GymLogic, S = root.GymStore, C = root.GymCloud.teams;
  let me = null, code = '', stop = null, doc = null, sending = false, timer = 0;
  const leaving = new Set();

  const plain = (o) => JSON.parse(JSON.stringify(o));
  const limit = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no({ code: 'deadline-exceeded' }), 15000))]);
  const denied = (e) => ['permission-denied', 'not-found'].includes(e && e.code);
  const retry = (ms) => { clearTimeout(timer); timer = setTimeout(sync, ms); };
  const others = (d) => Object.entries((d && d.members) || {}).filter(([uid]) => uid !== me.uid)
    .map(([, m]) => ({ ...m, name: String(m.name || 'Partenaire').slice(0, 30) }));
  const exosOf = (items) => plain(Object.fromEntries(items.flatMap((i) => [i.planned, i.exId, ...i.alts])
    .map((id) => { const { name, muscles, step, unit } = me.exo(id); return [id, { id, name, muscles, step: step || 2.5, unit }]; })));
  // Les exercices créés par un partenaire entrent dans mon carnet, sinon mes séries n'auraient pas de nom.
  const learn = (d, items) => {
    for (const id of new Set(items.flatMap((i) => [i.planned, i.exId, ...i.alts]))) {
      const e = !me.known(id) && L.fromExo((d.exos || {})[id]);
      if (e && e.id === id) S.put('exercises', e);
    }
  };

  const create = async (s) => {
    const c = L.teamCode(crypto.getRandomValues(new Uint8Array(6)));
    await limit(C.doc(c).set({ ...plain({ id: c, name: s.name, programId: s.programId, dayId: s.dayId, programName: s.programName,
      plan: Object.fromEntries(s.items.map((i, n) => [i.id, L.toPlan(i, n)])), exos: exosOf(s.items),
      members: { [me.uid]: L.toMate(s, me.name) } }), createdAt: C.now() }));
    return c;
  };
  const join = async (c) => {
    const snap = await limit(C.doc(c).get({ source: 'server' }));
    if (!snap.exists) throw { code: 'unknown-code' };
    const d = snap.data(), items = L.planItems(d.plan), id = (v) => (/^[\w-]{1,80}$/.test(v || '') ? v : null);
    const s = { ...L.newSession(null, null, Date.now()), programId: id(d.programId), dayId: id(d.dayId),
      programName: String(d.programName || ''), name: String(d.name || 'Séance'), items, team: { code: c, gone: {} } };
    await limit(C.doc(c).update({ ['members.' + me.uid]: L.toMate(s, me.name) }));
    learn(d, items);
    return s;
  };

  // Sort de l'équipe ; last : mes séries, à laisser visibles pour ceux qui continuent.
  // Le dernier à sortir efface le document. Rend les prénoms de ceux qui ont fait la séance.
  const exit = (c, last) => C.transaction(async (t) => {
    const ref = C.doc(c), snap = await t.get(ref);
    if (!snap.exists) return [];
    const d = snap.data(), rest = others(d);
    if (rest.some((m) => !m.done)) t.update(ref, { ['members.' + me.uid]: last ? { ...last, done: true } : C.gone() });
    else if (d.members[me.uid]) t.delete(ref);
    return rest.filter((m) => Object.keys(m.sets || {}).length).map((m) => m.name);
  });
  const quit = (c) => { exit(c, null).catch(() => {}); };
  const close = async (s) => {
    const c = s.team.code;
    if (leaving.has(c)) return;
    leaving.add(c);
    let names = [];
    try { names = await exit(c, L.toMate(s, me.name)); } catch (e) {
      if (!denied(e)) { leaving.delete(c); return retry(30000); }
    }
    leaving.delete(c);
    const now = S.data.sessions[s.id];
    if (!now || !now.team) return;
    const { team, ...own } = plain(now);
    S.put('sessions', names.length ? { ...own, with: names } : own); me.change();
  };
  // L'équipe n'existe plus : ma séance continue seule.
  const alone = () => {
    const s = L.active(S.data.sessions);
    if (!s || !s.team || s.team.code !== code) return;
    const { team, ...own } = plain(s);
    S.put('sessions', own); sync(); me.change();
  };

  const listen = (c) => C.doc(c).onSnapshot((snap) => {
    if (c !== code) return;
    if (!snap.exists) { if (!snap.metadata.fromCache) alone(); return; }
    const before = doc && doc.members; doc = snap.data();
    const fresh = before ? Object.keys(doc.members).filter((u) => !before[u] && u !== me.uid) : [];
    if (fresh.length) me.joined(fresh.map((u) => String(doc.members[u].name || 'Partenaire').slice(0, 30)));
    sync(); me.change();
  }, (e) => {
    if (c !== code) return;
    if (denied(e)) return alone();
    code = ''; doc = null; retry(5000);
  });

  function sync() {
    if (!me) return;
    for (const s of Object.values(S.data.sessions)) if (s.status === 'done' && s.team) close(s);
    let s = L.active(S.data.sessions);
    const want = (s && s.team && s.team.code) || '';
    if (want !== code) {
      if (stop) stop();
      stop = null; doc = null; code = want;
      if (want) stop = listen(want);
    }
    if (!doc || !want) return;
    const m = L.teamMerge(s, doc.plan);
    // Une saisie en cours n'est jamais dérangée : la liste changera juste après.
    if (m.session && !me.busy()) {
      learn(doc, m.session.items);
      S.put('sessions', m.session); s = m.session;
      m.news.forEach(me.news); me.change();
    }
    const patch = {}, mine = doc.members[me.uid], now = L.toMate(s, me.name);
    for (const [id, p] of Object.entries(m.push)) {
      patch['plan.' + id] = p;
      if (!p.off) for (const [x, e] of Object.entries(exosOf([p]))) patch['exos.' + x] = e;
    }
    // Un autre de mes appareils, en retard, ne remplace pas mes séries plus récentes.
    if (!mine || mine.done || now.at > mine.at) patch['members.' + me.uid] = now;
    if (sending || !Object.keys(patch).length) return;
    sending = true;
    const c = code;
    C.doc(c).update(plain(patch)).then(() => { sending = false; sync(); }, (e) => {
      sending = false;
      if (denied(e) && c === code) alone(); else retry(5000);
    });
  }

  const init = (opts) => { me = opts; addEventListener('online', () => sync()); };
  root.GymTeam = { init, sync, create, join, quit, doc: () => doc, mates: () => others(doc) };
})(this);
