// Règles de l'appli, sans DOM ni réseau : testées dans test/.
(function (root) {
  const uid = () => {
    let s = '';
    while (s.length < 14) s += Math.random().toString(36).slice(2);
    return s.slice(0, 14);
  };
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  // « 62,5 » ou « 62.5 » ; null si ce n'est pas un nombre positif.
  const parseNum = (s) => {
    const t = String(s ?? '').trim().replace(',', '.');
    return /^\d+(\.\d*)?$|^\.\d+$/.test(t) ? Math.round(parseFloat(t) * 100) / 100 : null;
  };
  const fmt = (n) => (n == null ? '' : String(Math.round(n * 100) / 100).replace('.', ','));
  const fmtRest = (s) => (s < 60 ? s + ' s' : Math.floor(s / 60) + ' min' + (s % 60 ? ' ' + (s % 60) : ''));
  const clock = (s) => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  const fmtSet = (s) => (s.w ? fmt(s.w) + ' kg × ' : 'Poids du corps × ') + s.r;

  const done = (sessions) => Object.values(sessions).filter((s) => s.status === 'done')
    .sort((a, b) => b.startedAt - a.startedAt);
  const active = (sessions) => Object.values(sessions).filter((s) => s.status === 'active')
    .sort((a, b) => b.startedAt - a.startedAt)[0] || null;

  // Séries de la dernière séance où CET exercice a été fait. Chaque série porte
  // son exercice (x), donc une machine de remplacement garde son propre historique.
  const lastPerf = (sessions, exId, before) => {
    for (const s of done(sessions)) {
      if (before && (s.id === before.id || s.startedAt >= before.startedAt)) continue;
      const sets = s.items.flatMap((i) => i.sets).filter((t) => t.x === exId);
      if (sets.length) return { at: s.startedAt, sets };
    }
    return null;
  };

  // Valeurs proposées pour la prochaine série : celles de la dernière fois, sauf
  // si la charge du jour s'en est écartée, auquel cas on suit la charge du jour.
  const prefill = (item, last) => {
    const today = item.sets.filter((s) => s.x === item.exId);
    const n = today.length, prev = today[n - 1], ref = last && last.sets[n];
    const before = last && last.sets[n - 1];
    let w = prev ? prev.w : ref ? ref.w : null;
    if (prev && ref && before && before.w === prev.w) w = ref.w;
    return { w, r: ref ? ref.r : prev ? prev.r : item.repMin };
  };

  const newItem = (exId) => ({ id: uid(), exId, sets: 3, repMin: 8, repMax: 12, rest: 120, note: '', alts: [] });
  const newProgram = (name, order) => ({
    id: uid(), name, note: '', order, days: [{ id: uid(), name: 'Séance A', items: [] }],
  });
  const fromTemplate = (t, order) => ({
    id: uid(), name: t.name, note: '', order,
    days: t.days.map((d) => ({ id: uid(), name: d.name, items: d.items.map((i) => ({ ...i, alts: [...i.alts], id: uid() })) })),
  });
  // Exercice à ouvrir une fois celui-ci terminé : le suivant pas fini, sinon un oublié plus haut.
  const nextItem = (items, id) => {
    const k = items.findIndex((i) => i.id === id);
    return [...items.slice(k + 1), ...items.slice(0, k)].find((i) => i.sets.length < i.target) || null;
  };
  const toSessionItem = (it) => ({
    id: uid(), planned: it.exId, exId: it.exId, target: it.sets, repMin: it.repMin, repMax: it.repMax,
    rest: it.rest, note: it.note, alts: [...it.alts], sets: [],
  });
  const newSession = (program, day, now) => ({
    id: uid(), status: 'active', startedAt: now, endedAt: null, note: '',
    programId: program ? program.id : null, dayId: day ? day.id : null,
    programName: program ? program.name : '', name: day ? day.name : 'Séance libre',
    items: day ? day.items.map(toSessionItem) : [],
  });

  // Séance à proposer : celle qui suit la dernière faite dans son programme.
  const nextDay = (programs, sessions) => {
    for (const s of done(sessions)) {
      const p = programs[s.programId];
      const days = p ? p.days.filter((d) => d.items.length || d.id === s.dayId) : [];
      const i = days.findIndex((d) => d.id === s.dayId);
      if (i < 0) continue;
      for (let k = 1; k <= days.length; k++) {
        const d = days[(i + k) % days.length];
        if (d.items.length) return { program: p, day: d };
      }
    }
    for (const p of sortPrograms(programs)) {
      const d = p.days.find((x) => x.items.length);
      if (d) return { program: p, day: d };
    }
    return null;
  };
  const sortPrograms = (programs) => Object.values(programs).sort((a, b) => a.order - b.order);

  const stats = (s) => {
    const sets = s.items.flatMap((i) => i.sets);
    return { sets: sets.length, volume: sets.reduce((v, t) => v + t.w * t.r, 0),
      minutes: Math.max(1, Math.round(((s.endedAt || s.startedAt) - s.startedAt) / 60000)) };
  };

  // Fusionne l'état du serveur avec le local. La modification la plus récente
  // gagne ; ce qui attend d'être envoyé (outbox) n'est jamais perdu en route.
  const merge = (local, server, outbox, complete) => {
    const out = {};
    const dropped = [];
    for (const [id, doc] of Object.entries(server)) {
      const o = outbox[id];
      if (o && (o.at >= (doc.updatedAt || 0))) { if (!o.del) out[id] = local[id]; continue; }
      if (o) dropped.push(id);
      out[id] = !o && local[id] && local[id].updatedAt > (doc.updatedAt || 0) ? local[id] : doc;
    }
    for (const [id, doc] of Object.entries(local)) {
      if (id in server) continue;
      if (!complete || (outbox[id] && !outbox[id].del)) out[id] = doc;
    }
    return { docs: out, dropped };
  };

  const api = { uid, esc, norm, parseNum, fmt, fmtRest, clock, fmtSet, done, active, lastPerf, prefill,
    newItem, newProgram, fromTemplate, nextItem, toSessionItem, newSession, nextDay, sortPrograms, stats, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.GymLogic = api;
})(this);
