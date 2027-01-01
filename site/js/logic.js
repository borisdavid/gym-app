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
  // Chrono de la séance. Une séance rouverte garde sa durée d'origine, comme dans l'historique.
  const elapsed = (s, now) => {
    const t = Math.max(0, Math.floor(((s.endedAt || now) - s.startedAt) / 1000)), h = Math.floor(t / 3600);
    return h ? h + ':' + clock(t % 3600).padStart(5, '0') : clock(t);
  };
  /* Ce qu'on compte à la place des reps : unit sur l'exercice, u sur chaque série faite (absents : des reps).
     Le nombre reste dans r, repMin et repMax ; range est la fourchette de départ, inc le pas des boutons. */
  const UNITS = {
    '': { name: 'Répétitions', word: 'Reps', short: 'reps', aimed: 'Reps visées', inc: 1 },
    m: { name: 'Mètres', word: 'Mètres', short: 'm', aimed: 'Mètres visés', inc: 5, range: { repMin: 20, repMax: 40 }, mini: 10 },
    s: { name: 'Secondes', word: 'Secondes', short: 's', aimed: 'Secondes visées', inc: 5, range: { repMin: 30, repMax: 60 }, mini: 10 },
  };
  const unitOf = (i) => (Object.keys(UNITS).includes(i.unit) ? i.unit : '');
  const count = (n, unit) => fmt(n) + ' ' + UNITS[unit].short;
  const load = (s, u) => (s.w ? fmt(s.w) + ' kg × ' : 'Poids du corps × ') + (u ? count(s.r, u) : fmt(s.r));
  // « 60 kg × 12 (6+3+3) », « 60 kg × 10, puis 47,5 kg × 8 » ou, en myo-reps, « 60 kg × 15, puis 8+8+5 »
  const fmtSet = (s) => {
    const u = unitOf({ unit: s.u }), more = (s.parts || []).length > 1, sum = (p) => p.map(fmt).join('+');
    if (s.k === 'mini' && s.parts) return load({ w: s.w, r: s.parts[0] }, u) + (more ? ', puis ' + sum(s.parts.slice(1)) + (u ? ' ' + UNITS[u].short : '') : '');
    return load(s, u) + (more ? ' (' + sum(s.parts) + ')' : '') + (s.drops || []).map((d) => ', puis ' + load(d, u)).join('');
  };

  const done = (sessions) => Object.values(sessions).filter((s) => s.status === 'done')
    .sort((a, b) => b.startedAt - a.startedAt);
  const active = (sessions) => Object.values(sessions).filter((s) => s.status === 'active')
    .sort((a, b) => b.startedAt - a.startedAt)[0] || null;

  // Toutes les séances où CET exercice a été fait, la plus récente d'abord. Chaque série porte
  // son exercice (x), donc une machine de remplacement garde son propre historique.
  const history = (sessions, exId, before) => done(sessions)
    .filter((s) => !before || (s.id !== before.id && s.startedAt < before.startedAt))
    .map((s) => ({ s, at: s.startedAt, name: s.name, groups: s.items.map((i) => i.sets.filter((t) => t.x === exId)).filter((g) => g.length) }))
    .filter((h) => h.groups.length)
    .map((h) => ({ ...h, sets: h.groups.flat() }));

  /* Lieu (place, sur la séance) et machine (m, sur chaque série), facultatifs, notés par leur nom. Deux poulies
     n'affichent pas le même poids pour la même charge : chacune garde ses valeurs. Un lieu absent convient à tous. */
  const alike = (a, b) => norm(a || '') === norm(b || '');
  const near = (a, b) => !a || !b || alike(a, b);
  // Noms sans doublon, dans l'ordre reçu ; readName reprend l'écriture déjà connue.
  const names = (list) => list.filter((n, k) => n && list.findIndex((x) => alike(x, n)) === k);
  const readName = (v, known) => { const n = String(v ?? '').trim().replace(/\s+/g, ' ').slice(0, 40); return known.find((k) => alike(k, n)) || n; };
  const placesIn = (sessions) => names(Object.values(sessions).sort((a, b) => b.startedAt - a.startedAt).map((s) => s.place));
  // Machines de ce lieu, celles déjà utilisées pour cet exercice d'abord.
  const machinesIn = (sessions, now, exId) => {
    const near1 = [now, ...done(sessions)].filter((s) => near(s.place, now.place)), sets = near1.flatMap((s) => s.items.flatMap((i) => i.sets));
    const mine = names([...now.items.map((i) => (i.machines || {})[exId]), ...sets.filter((t) => t.x === exId).map((t) => t.m)]);
    const all = names([...mine, ...now.items.flatMap((i) => Object.values(i.machines || {})), ...sets.map((t) => t.m)]);
    return { mine, others: all.slice(mine.length) };
  };
  // Machine de l'exercice en cours : celle choisie aujourd'hui (machines, par exercice), sinon celle de la dernière fois dans ce lieu.
  const machineOf = (sessions, now, item) => {
    const x = item.exId, chosen = [item, ...((now && now.items) || [])].find((i) => i.machines && x in i.machines);
    if (chosen) return chosen.machines[x];
    const h = history(sessions, x, now).find((h) => near(h.s.place, now && now.place));
    return (h && h.sets[h.sets.length - 1].m) || '';
  };
  // Nommer la machine vaut aussi pour les séries du jour restées sans nom ; en changer ne vaut que pour la suite.
  const setMachine = (i, name, was) => {
    i.machines = { ...i.machines, [i.exId]: name };
    if (name && !was) for (const t of i.sets) if (t.x === i.exId && !t.m) t.m = name;
  };
  // Changer de lieu oublie les machines choisies pour les exercices pas encore commencés.
  const setPlace = (s, name) => {
    if (name) s.place = name; else delete s.place;
    for (const i of s.items) if (!i.sets.length) delete i.machines;
  };

  // Référence du jour : la dernière fois dans cette même séance du programme, sinon dans ce
  // programme, sinon n'importe où. Un exercice présent deux fois se compare à la même place.
  // Une machine qui a son propre historique ne se compare qu'à elle-même. from : la référence vient d'un
  // autre lieu, sans machine précisée. unnamed : elle date d'avant qu'on nomme la machine.
  const lastPerf = (sessions, exId, now, item) => {
    const every = history(sessions, exId, now), m = item ? machineOf(sessions, now, item) : '';
    const only = (name) => every.filter((h) => !name || near(h.s.place, now.place))
      .map((h) => { const groups = h.groups.map((g) => g.filter((t) => alike(t.m, name))).filter((g) => g.length); return { ...h, groups, sets: groups.flat() }; })
      .filter((h) => h.groups.length);
    let all = item ? only(m) : every, unnamed = false;
    if (m && !all.length && !every.some((h) => h.sets.some((t) => t.m))) { all = only('').filter((h) => near(h.s.place, now.place)); unnamed = true; }
    const same = (h) => now && now.programId && h.s.programId === now.programId;
    const h = all.find((x) => same(x) && x.s.dayId === now.dayId) || all.find(same) || all[0];
    if (!h) return null;
    const twins = item ? now.items.filter((i) => i.exId === exId && alike(machineOf(sessions, now, i), m)) : [];
    return { at: h.at, ...(unnamed && { unnamed }), ...(item && !m && !near(h.s.place, now.place) && { from: h.s.place }), sets: twins.length > 1 && twins.length === h.groups.length ? h.groups[twins.findIndex((i) => i.id === item.id)] : h.sets };
  };

  /* Types de séries. Un exercice sans type est classique.
     top       : une grosse série, puis des back-off plus légers (back)
     restpause : une série coupée de pauses courtes (pause) jusqu'au total visé
     myoreps   : une série longue, puis des mini-séries de mini reps après de courtes pauses, jusqu'à ne plus y arriver
     topmyo    : une grosse série, puis des myo-reps plus légers (back)
     myo       : une série au maximum, puis des séries qui doivent refaire ses reps, pauses courtes permises
     drop      : en plus d'une série classique ou d'un back-off, des baisses de charge sans repos
     amrap, sur l'exercice ou sur back : autant de reps que possible, la fourchette ne compte plus.
     Une série en cours de pause ou de drop porte open: 'pause' | 'drop'. */
  const TYPES = {
    straight: { name: 'Classique', hint: 'Toutes les séries se ressemblent.',
      set: { sets: 3, repMin: 8, repMax: 12, rest: 120 } },
    top: { name: 'Top set et back-off', hint: 'Une grosse série lourde, puis des séries plus légères et plus longues.',
      set: { sets: 3, repMin: 5, repMax: 8, rest: 180, back: { repMin: 8, repMax: 12, pct: 15 } } },
    myoreps: { name: 'Myo-reps', hint: 'Une série longue, puis des mini-séries avec une toute petite pause, jusqu’à ne plus y arriver.',
      set: { sets: 1, repMin: 12, repMax: 20, rest: 180, pause: 15, mini: 8 } },
    topmyo: { name: 'Top set et myo-reps', hint: 'Une grosse série lourde, puis des myo-reps plus légers : une série longue et des mini-séries, jusqu’à ne plus y arriver.',
      set: { sets: 2, repMin: 5, repMax: 8, rest: 180, back: { repMin: 12, repMax: 20, pct: 25 }, pause: 15, mini: 8 } },
    restpause: { name: 'Rest-pause', hint: 'Une grosse série, avec de courtes pauses pour atteindre le total de reps.',
      set: { sets: 1, repMin: 15, repMax: 20, rest: 180, pause: 30 } },
    myo: { name: 'Myo match', hint: 'Une série au maximum, puis on refait le même nombre de reps avec de courtes pauses.',
      set: { sets: 3, repMin: 12, repMax: 20, rest: 120, pause: 15 } },
  };
  const typeOf = (i) => (TYPES[i.type] ? i.type : 'straight');
  const canDrop = (i) => ['straight', 'top'].includes(typeOf(i));
  const hasTop = (i) => ['top', 'topmyo'].includes(typeOf(i));
  // Un rest-pause vise un total de reps : l'AMRAP n'y a pas de sens.
  const canAmrap = (i) => typeOf(i) !== 'restpause';
  // Passe un exercice du programme à un autre type, avec des réglages de départ sensés.
  const setType = (i, type) => {
    for (const k of ['back', 'pause', 'mini', 'amrap']) delete i[k];
    Object.assign(i, JSON.parse(JSON.stringify(TYPES[type].set)), { type });
    if (!canDrop(i)) delete i.drop;
    if (unitOf(i)) ranges(i);
  };
  // Une fourchette de reps n'a pas de sens en mètres : changer d'unité repart de valeurs sensées.
  const ranges = (i) => {
    const T = TYPES[typeOf(i)].set, own = UNITS[unitOf(i)].range, set = (o, d) => { o.repMin = d.repMin; o.repMax = d.repMax; };
    set(i, own || T); if (i.back) set(i.back, own || T.back);
    if (i.mini) i.mini = UNITS[unitOf(i)].mini || T.mini;
  };
  const setUnit = (i, unit) => {
    if (unitOf(i) === unitOf({ unit })) return;
    if (unit) i.unit = unit; else delete i.unit;
    ranges(i);
  };
  // Remplace l'exercice pendant la séance. S'il se compte autrement, la fourchette change ; revenir à l'exercice prévu la rend.
  const swapTo = (i, exId, unit) => {
    const plan = i.orig || JSON.parse(JSON.stringify({ unit: unitOf(i), repMin: i.repMin, repMax: i.repMax, back: i.back, mini: i.mini }));
    i.exId = exId;
    if (exId === i.planned && i.orig) { Object.assign(i, plan); if (!i.unit) delete i.unit; delete i.orig; }
    else if (unitOf(i) !== unitOf({ unit })) { if (!i.orig) i.orig = plan; setUnit(i, unit); }
  };
  const span = (g) => (g.amrap ? 'AMRAP' : g.repMin === g.repMax ? String(g.repMin) : g.repMin + ' à ' + g.repMax);
  const reps = (g, unit) => span(g) + (!g.amrap ? ' ' + UNITS[unit].short : unit ? ' en ' + UNITS[unit].name.toLowerCase() : '');
  const summary = (i) => {
    const u = unitOf(i), t = typeOf(i), some = (g) => (u ? reps(g, u) : span(g)), mini = u ? count(i.mini, u) : i.mini, times = (n) => (n > 1 ? n + ' × ' : ''), d = canDrop(i) && i.drop ? ` + ${i.drop.n} drop${i.drop.n > 1 ? 's' : ''}` : '';
    if (t === 'top') return `Top set ${some(i)}, puis ${i.sets - 1} × ${some(i.back)}${d}`;
    if (t === 'topmyo') return `Top set ${some(i)}, puis ${times(i.sets - 1)}myo-reps ${some(i.back)} + séries de ${mini}`;
    if (t === 'myoreps') return `${times(i.sets)}Myo-reps ${some(i)} + séries de ${mini}`;
    if (t === 'restpause') return `Rest-pause ${i.sets} × ${reps(i, u)}`;
    if (t === 'myo') return `Myo match ${i.sets} × ${reps(i, u)}`;
    return `${i.sets} × ${reps(i, u)}${d}`;
  };

  // Rôle de la série n (à partir de 0).
  const role = (i, n) => ({ top: n ? 'back' : 'top', myoreps: 'mini', topmyo: n ? 'mini' : 'top', restpause: 'rp', myo: n ? 'match' : 'max' }[typeOf(i)] || '');
  const goal = (i, n) => {
    const k = role(i, n);
    const of = (g) => ({ repMin: g.repMin, repMax: g.repMax, ...(g.amrap && { amrap: true }) });
    if (i.back && k !== 'top') return of(i.back);
    if (k === 'match' && (i.sets[0].u || '') === unitOf(i)) return { repMin: i.sets[0].r, repMax: i.sets[0].r };
    return of(i);
  };
  const dropsFor = (i, n) => (i.drop && ['', 'back'].includes(role(i, n)) && (i.drop.each || n === i.target - 1) ? i.drop.n : 0);
  const openSet = (i) => { const s = i.sets[i.sets.length - 1]; return s && s.open ? s : null; };
  const isFull = (i) => i.sets.length >= i.target && !openSet(i);

  // Enregistre ce qui vient d'être fait et dit la suite : 'pause', 'drop' ou 'rest'.
  const record = (i, { w, r, m }, now) => {
    const o = openSet(i);
    if (o && o.open === 'drop') {
      o.drops.push({ w, r });
      if (o.drops.length >= dropsFor(i, i.sets.length - 1)) delete o.open;
    } else if (o) {
      o.parts.push(r); o.r = Math.round((o.r + r) * 100) / 100;
      if (o.k === 'mini' ? r < i.mini : o.r >= goal(i, i.sets.length - 1).repMax) delete o.open;
    } else {
      const n = i.sets.length, k = role(i, n), g = goal(i, n), s = { x: i.exId, w, r, at: now };
      if (m) s.m = m;
      if (k) s.k = k;
      if (unitOf(i)) s.u = unitOf(i);
      if (k === 'mini') { s.parts = [r]; s.open = 'pause'; }
      else if (k === 'rp' || k === 'match') { s.parts = [r]; if (r < g.repMax) s.open = 'pause'; }
      else if (dropsFor(i, n)) { s.drops = []; s.open = 'drop'; }
      i.sets.push(s);
    }
    return i.sets[i.sets.length - 1].open || 'rest';
  };
  const closeSet = (i) => { const o = openSet(i); if (o) { delete o.open; if (o.drops && !o.drops.length) delete o.drops; } };
  // Corrige des myo-reps, mini-séries comprises. Une dernière mini-série ratée termine la série ; la réussir la rouvre.
  const fixMini = (i, k, w, parts) => {
    const s = i.sets[k], missed = (p) => p.length > 1 && p[p.length - 1] < i.mini, was = missed(s.parts);
    Object.assign(s, { w, parts, r: Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100 });
    if (missed(parts)) delete s.open;
    else if (was && k === i.sets.length - 1) s.open = 'pause';
  };

  // Valeurs proposées : poids et reps de la même série la dernière fois. Sans référence,
  // on part de la série précédente du jour, ou du bas de la fourchette.
  const prefill = (item, last, step = 2.5, machine = '') => {
    const lower = (w, pct) => (w ? Math.round((w * (1 - pct / 100)) / step) * step : w);
    const u = unitOf(item), counted = (s) => s && (s.u || '') === u;
    const o = openSet(item), today = item.sets.filter((s) => s.x === item.exId && alike(s.m, machine) && counted(s));
    const n = today.length, at = item.sets.length;
    if (o) {
      const old = (last && counted(last.sets[n - 1]) && last.sets[n - 1]) || {};
      if (o.open === 'drop') {
        const k = o.drops.length, prev = k ? o.drops[k - 1] : o, was = (old.drops || [])[k];
        return { w: was ? was.w : lower(prev.w, item.drop.pct), r: was ? was.r : Math.max(1, Math.round(prev.r * 0.6)) };
      }
      if (o.k === 'mini') return { w: o.w, r: item.mini };
      const left = Math.round((goal(item, at - 1).repMax - o.r) * 100) / 100, was = (old.parts || [])[o.parts.length];
      return { w: o.w, r: Math.max(Math.min(1, left), Math.min(left, was || Math.ceil(o.parts[o.parts.length - 1] / 2))) };
    }
    const k = role(item, at), g = goal(item, at), same = (s) => counted(s) && (s.k || '') === k;
    const prev = today[n - 1], ref = last && same(last.sets[n]) ? last.sets[n] : null;
    let w = prev ? prev.w : ref ? ref.w : n === 0 && last ? last.sets[0].w : null;
    if (prev && prev.k === 'top' && item.back) w = lower(prev.w, item.back.pct);
    // Un myo match refait la première série du jour : il en garde la charge.
    if (k === 'match') return { w, r: Math.min(g.repMax, ref ? (ref.parts || [ref.r])[0] : g.repMax) };
    if (ref) w = ref.w;
    return { w, r: ref ? (ref.parts ? ref.parts[0] : ref.r) : prev && prev.k === (k || undefined) ? (prev.parts || [prev.r])[0] : g.repMin };
  };

  const newItem = (exId, unit) => {
    const i = { id: uid(), exId, type: 'straight', ...TYPES.straight.set, note: '', alts: [] };
    setUnit(i, unit); return i;
  };
  const newProgram = (name, order) => ({
    id: uid(), name, note: '', order, days: [{ id: uid(), name: 'Séance A', items: [] }],
  });
  const fromTemplate = (t, order) => ({
    id: uid(), name: t.name, note: '', order,
    days: t.days.map((d) => ({ id: uid(), name: d.name, items: d.items.map((i) => ({ ...i, alts: [...i.alts], id: uid() })) })),
  });
  // Exercice à ouvrir en quittant celui-ci (ou son bi-set) : le suivant pas fini, sinon un oublié plus haut.
  // Un exercice reporté (later) ne revient qu'après tous les autres. Sans id : par où commencer.
  const nextItem = (items, id) => {
    const k = items.findIndex((i) => i.id === id), mate = k < 0 ? null : partner(items, items[k]);
    const left = [...items.slice(k + 1), ...items.slice(0, Math.max(0, k))].filter((i) => i !== mate && !isFull(i));
    const i = left.find((x) => !x.later) || left[0];
    return i ? turn(items, i) : null;
  };
  // Un bi-set interrompu reprend par l'exercice qui a une série de retard.
  const turn = (items, i) => {
    const p = partner(items, i);
    return p && !isFull(p) && !openSet(i) && (openSet(p) || p.sets.length < i.sets.length) ? p : i;
  };
  // Reporte un exercice (on) ou le reprend, avec l'autre exercice de son bi-set.
  const setLater = (items, i, on) => { for (const x of [i, partner(items, i)]) if (x) { if (on) x.later = true; else delete x.later; } };
  // Les exercices reportés à rappeler quand on est sur i, un par bi-set.
  const postponed = (items, i) => blocks(items).filter((b) => !b.includes(i)).map((b) => b.find((x) => x.later && !isFull(x))).filter(Boolean).map((x) => turn(items, x));
  /* Bi-set : deux exercices qui portent le même duo, une série de chacun à la suite, le repos après les deux.
     Dans un programme, ils se suivent et partagent leur nombre de séries et leur repos. */
  const partner = (items, i) => (i.duo && items.find((x) => x !== i && x.duo === i.duo)) || null;
  // Regroupe les bi-sets : [[a], [b, c], [d]].
  const blocks = (items) => items.reduce((out, i) => {
    const b = out[out.length - 1];
    if (b && b.length === 1 && i.duo && b[0].duo === i.duo) b.push(i); else out.push([i]);
    return out;
  }, []);
  // Aligne l'autre exercice sur celui-ci. Un top set est toujours suivi d'au moins une série.
  const even = (items, i) => {
    const p = partner(items, i);
    if (!p) return;
    i.sets = p.sets = Math.max(i.sets, [i, p].some((x) => hasTop(x)) ? 2 : 1); p.rest = i.rest;
    if (i.warm == null) delete p.warm; else p.warm = i.warm;
  };
  const unpair = (items, i) => { const p = partner(items, i); if (p) delete p.duo; delete i.duo; };
  // Place p juste après i et les lie.
  const pair = (items, i, p) => {
    unpair(items, i); unpair(items, p);
    if (items.includes(p)) items.splice(items.indexOf(p), 1);
    items.splice(items.indexOf(i) + 1, 0, p);
    i.duo = p.duo = uid(); even(items, i);
  };
  // Monte (-1) ou descend (1) un exercice : dans son bi-set d'abord, sinon le bi-set se déplace entier.
  const move = (items, k, dir) => {
    const bs = blocks(items), n = bs.findIndex((b) => b.includes(items[k])), b = bs[n];
    if (b[b.indexOf(items[k]) + dir]) b.reverse();
    else if (bs[n + dir]) [bs[n], bs[n + dir]] = [bs[n + dir], b];
    items.splice(0, items.length, ...bs.flat());
  };
  // Où aller après une série finie de i. chain : sans repos, l'autre exercice du bi-set a une série de retard.
  const after = (items, i) => {
    const p = partner(items, i);
    if (p && !isFull(p)) return { item: p, chain: p.sets.length < i.sets.length };
    return { item: isFull(i) ? nextItem(items, i.id) : i, chain: false };
  };
  /* Étapes de la séance, pour savoir où passe le temps : log = [{ k, at, until, i, x, n }].
     k : find (trouver la machine), warm (échauffement), set (série), rest (repos ou pause), end (tout est fait).
     Chaque étape dure jusqu'à la suivante. Un échauffement ou un repos s'arrête de lui-même à until :
     la série n est alors considérée comme commencée, sans rien toucher. */
  const WARM = 120; // secondes, si l'exercice ne dit rien
  const warmOf = (i) => (i.warm == null ? WARM : i.warm);
  // L'échauffement se fait avant la première série de l'exercice, ou du bi-set entier.
  const isNew = (items, i) => { const p = partner(items, i); return !i.sets.length && !(p && p.sets.length); };
  const mark = (s, k, i, now, secs) => {
    if (s.endedAt) return; // séance rouverte pour correction : ses temps ne bougent plus
    s.log = s.log || [];
    s.log.push({ k, at: now, ...(secs && { until: now + Math.round(secs * 1000) }), ...(i && { i: i.id, x: i.exId, n: i.sets.length + (openSet(i) ? 0 : 1) }) });
  };
  // La série commence maintenant : avant la fin du repos, ou après l'avoir laissé filer.
  const startSet = (s, i, now) => {
    const last = (s.log || [])[(s.log || []).length - 1];
    if (last && last.until && !s.endedAt) last.until = Math.max(last.until, now);
    mark(s, 'set', i, now);
  };
  const spans = (s, now) => {
    const log = s.log || [], stop = s.endedAt || now, out = [];
    log.forEach((p, k) => {
      const end = Math.max(p.at, k + 1 < log.length ? log[k + 1].at : stop), cut = p.until ? Math.min(end, p.until) : end;
      out.push({ k: p.k, i: p.i, x: p.x, n: p.n, at: p.at, ms: cut - p.at });
      if (end > cut) out.push({ k: 'set', i: p.i, x: p.x, n: p.n, at: cut, ms: end - cut });
    });
    return out;
  };
  // Étape en cours ; une série reprise après une pause compte depuis son début, pauses exclues.
  const phase = (s, now) => {
    const all = spans(s, now), p = all[all.length - 1];
    return p && { ...p, ms: p.k === 'set' ? all.filter((q) => q.k === 'set' && q.i === p.i && q.n === p.n).reduce((t, q) => t + q.ms, 0) : p.ms };
  };
  // Bilan : total par étape, puis le détail par exercice dans l'ordre où ils ont été faits.
  const times = (s) => {
    const total = { find: 0, warm: 0, set: 0, rest: 0 }, by = new Map();
    for (const p of spans(s, s.endedAt || s.startedAt)) {
      if (!(p.k in total) || p.ms < 1000) continue;
      total[p.k] += p.ms;
      if (!by.has(p.x)) by.set(p.x, { x: p.x, find: [], warm: [], set: [], rest: [] });
      const list = by.get(p.x)[p.k], same = p.k === 'set' && list.find((q) => q.i === p.i && q.n === p.n);
      if (same) same.ms += p.ms; else list.push({ i: p.i, n: p.n, ms: p.ms });
    }
    return { total, items: [...by.values()] };
  };
  const toSessionItem = (it) => ({
    id: uid(), planned: it.exId, exId: it.exId, target: it.sets, repMin: it.repMin, repMax: it.repMax,
    rest: it.rest, note: it.note, alts: [...it.alts], sets: [],
    ...JSON.parse(JSON.stringify({ type: typeOf(it), warm: it.warm, unit: it.unit, back: it.back, pause: it.pause, mini: it.mini, amrap: it.amrap, drop: it.drop, duo: it.duo })),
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
    return { sets: sets.length, volume: sets.filter((t) => !t.u).reduce((v, t) => v + [t, ...(t.drops || [])].reduce((a, d) => a + d.w * d.r, 0), 0),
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

  /* Séance en équipe. Chacun garde sa propre séance ; le document partagé porte la liste commune
     des exercices (plan, par identifiant) et ce que chaque membre a fait (members).
     Pour chaque exercice, le changement le plus récent (at) gagne, même envoyé en retard. */
  const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sans 0, O, 1, I, L
  const teamCode = (bytes) => Array.from(bytes, (b) => CODE[b % CODE.length]).join('');
  const readCode = (s) => { const c = String(s).toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^[A-Z2-9]{6}$/.test(c) ? c : null; };
  const okId = (id) => typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
  const num = (v, min, max, def) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def);

  // Le commentaire reste personnel : c'est souvent un réglage de machine.
  const toPlan = (i, n) => JSON.parse(JSON.stringify({ id: i.id, n, at: i.at || 0, planned: i.planned, exId: i.exId, target: i.target,
    repMin: i.repMin, repMax: i.repMax, rest: i.rest, warm: i.warm, alts: i.alts, type: i.type, unit: i.unit, back: i.back, pause: i.pause, mini: i.mini, amrap: i.amrap, drop: i.drop, duo: i.duo }));
  // Ce qui vient d'un autre compte est relu champ par champ ; null si inutilisable.
  const fromPlan = (p) => {
    if (!p || !okId(p.id) || !okId(p.exId) || !okId(p.planned)) return null;
    const type = typeOf(p), unit = unitOf(p), T = TYPES[type].set, k = (o, f, d) => Math.round(num((o || {})[f], 1, unit ? 9999 : 100, d));
    const i = { id: p.id, planned: p.planned, exId: p.exId, target: Math.round(num(p.target, 1, 20, 3)), repMin: k(p, 'repMin', 8), repMax: k(p, 'repMax', 12),
      rest: num(p.rest, 0, 900, 120), note: '', alts: (Array.isArray(p.alts) ? p.alts : []).filter(okId), sets: [], type, at: num(p.at, 0, Infinity, 0) };
    if (T.back) i.back = { repMin: k(p.back, 'repMin', T.back.repMin), repMax: k(p.back, 'repMax', T.back.repMax), pct: num((p.back || {}).pct, 5, 60, T.back.pct) };
    if (T.back && p.back && p.back.amrap) i.back.amrap = true;
    if (canAmrap(i) && p.amrap) i.amrap = true;
    if (T.pause) i.pause = num(p.pause, 5, 120, T.pause);
    if (T.mini) i.mini = k(p, 'mini', T.mini);
    if (canDrop(i) && p.drop) i.drop = { n: Math.round(num(p.drop.n, 1, 5, 1)), pct: num(p.drop.pct, 5, 60, 20), each: !!p.drop.each };
    if (okId(p.duo)) i.duo = p.duo;
    if (unit) i.unit = unit;
    if (p.warm != null) i.warm = num(p.warm, 0, 900, WARM);
    return i;
  };
  const fromExo = (e) => (e && okId(e.id) && typeof e.name === 'string' && e.name.trim() ? { id: e.id, name: e.name.slice(0, 80),
    muscles: (Array.isArray(e.muscles) ? e.muscles : []).filter((m) => typeof m === 'string').slice(0, 12), step: num(e.step, 0.5, 10, 2.5),
    ...(unitOf(e) && { unit: e.unit }) } : null);
  const planItems = (plan) => Object.values(plan || {}).filter((p) => p && !p.off).sort((a, b) => a.n - b.n).map(fromPlan).filter(Boolean);

  /* Programme partagé par code : une copie figée du programme et de ses exercices, commentaires compris.
     exo rend la fiche d'un exercice. */
  const exosIn = (p) => [...new Set(p.days.flatMap((d) => d.items.flatMap((i) => [i.exId, ...i.alts])))];
  const toShare = (p, exo) => JSON.parse(JSON.stringify({
    program: { name: p.name, note: p.note, days: p.days.map((d) => ({ name: d.name, items: d.items.map(({ id, ...i }) => i) })) },
    exos: Object.fromEntries(exosIn(p).map((id) => { const { name, muscles, step, unit } = exo(id); return [id, { id, name, muscles, step: step || 2.5, unit }]; })) }));
  // Programme neuf à partir d'un partage, relu champ par champ ; null si inutilisable.
  const fromShare = (d, order) => {
    const src = (d && d.program) || {}, list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
    const text = (v, max, def = '') => (typeof v === 'string' ? v.slice(0, max) : def);
    const days = list(src.days, 30).filter(Boolean).map((day) => {
      const items = list(day.items, 60).map((i) => {
        const c = i && fromPlan({ ...i, id: uid(), planned: i.exId, target: i.sets });
        if (!c) return null;
        const { planned, target, at, ...it } = c;
        if (it.back) it.back.repMax = Math.max(it.back.repMin, it.back.repMax);
        return { ...it, sets: hasTop(c) ? Math.max(2, target) : target, repMax: Math.max(c.repMin, c.repMax), note: text(i.note, 500) };
      }).filter(Boolean);
      for (const b of blocks(items)) {
        if (b.length > 1) { b[0].duo = b[1].duo = uid(); even(items, b[0]); } else delete b[0].duo;
      }
      return { id: uid(), name: text(day.name, 80, 'Séance'), items };
    });
    return days.length ? { id: uid(), name: text(src.name, 80, 'Programme partagé'), note: text(src.note, 2000), order, days } : null;
  };

  // Date un changement de la liste commune, toujours après le précédent.
  const touch = (i, now) => { i.at = Math.max(now, (i.at || 0) + 1); };
  const dropItem = (s, i, now) => {
    s.items.splice(s.items.indexOf(i), 1);
    if (s.team) s.team.gone = { ...s.team.gone, [i.id]: Math.max(now, (i.at || 0) + 1) };
  };
  const backItem = (s, i, k, now) => {
    const gone = (s.team && s.team.gone) || {};
    s.items.splice(k, 0, { ...i, at: Math.max(now, (gone[i.id] || 0) + 1) });
    delete gone[i.id];
  };
  // Rapproche ma séance de la liste commune : session (null si rien ne change), push (à envoyer),
  // news (à annoncer). Une série en cours ou déjà faite n'est jamais touchée.
  const teamMerge = (mine, plan) => {
    const s = JSON.parse(JSON.stringify(mine)), gone = s.team.gone || (s.team.gone = {}), push = {}, news = [];
    let top = Math.max(-1, ...Object.values(plan).map((p) => p.n || 0));
    for (const p of Object.values(plan).sort((a, b) => a.n - b.n)) {
      const i = s.items.find((x) => x.id === p.id), clean = fromPlan(p);
      if (!clean) continue;
      if (i) {
        if (!(p.at > (i.at || 0))) continue;
        if (p.off) {
          if (i.sets.length) continue;
          s.items.splice(s.items.indexOf(i), 1); gone[p.id] = p.at; news.push({ off: i.exId });
        } else if (p.exId !== i.exId || (clean.unit !== i.unit && !i.sets.length)) {
          if (openSet(i) || isFull(i)) continue;
          news.push(p.exId !== i.exId ? { from: i.exId, to: p.exId } : { unit: i.exId, to: unitOf(clean) });
          i.exId = p.exId; i.at = p.at;
          if (clean.unit !== i.unit) {
            setUnit(i, clean.unit); Object.assign(i, { repMin: clean.repMin, repMax: clean.repMax });
            if (i.back && clean.back) i.back = clean.back;
            if (i.mini && clean.mini) i.mini = clean.mini;
          }
        }
      } else if (!p.off && p.at >= 0 && !(gone[p.id] >= p.at)) { s.items.push(clean); delete gone[p.id]; news.push({ on: p.exId }); }
    }
    for (const i of s.items) { const p = plan[i.id]; if (!p || (i.at || 0) > p.at) push[i.id] = toPlan(i, p ? p.n : ++top); }
    for (const [id, at] of Object.entries(gone)) { const p = plan[id]; if (p && !p.off && at > p.at) push[id] = { ...p, off: true, at }; }
    return { session: news.length ? s : null, push, news };
  };
  // Ce que les autres voient de moi, et rien de plus : ni le lieu, ni les machines.
  const toMate = (s, name) => ({ name, at: s.updatedAt || 0, later: s.items.filter((i) => i.later && !isFull(i)).map((i) => i.id),
    sets: JSON.parse(JSON.stringify(Object.fromEntries(s.items.filter((i) => i.sets.length).map((i) => [i.id, i.sets.map(({ m, ...t }) => t)])))) });
  // Où en est un partenaire : son exercice, ses séries faites, sa dernière série. here : celui que je regarde.
  const mateAt = (m, plan, here) => {
    const later = Array.isArray(m.later) ? m.later : [];
    const items = planItems(plan).map((i) => ({ ...i, later: later.includes(i.id), sets: ((m.sets || {})[i.id] || []).filter((t) => t && Number.isFinite(t.r)) }));
    const lastAt = (i) => Math.max(0, ...i.sets.map((t) => t.at || 0));
    const last = items.filter((i) => i.sets.length).sort((a, b) => lastAt(b) - lastAt(a))[0];
    let i = !last ? nextItem(items) : openSet(last) ? last : last.later ? nextItem(items, last.id) : after(items, last).item;
    const end = !i; if (end) i = last;
    // Tant que je suis sur l'exercice qu'il vient de finir, sa dernière série m'intéresse encore.
    if (last && here === last.id) i = last;
    return i ? { id: i.id, exId: i.exId, n: i.sets.length, target: i.target, last: i.sets[i.sets.length - 1] || null, end } : null;
  };

  const api = { setLater, postponed, alike, readName, placesIn, machinesIn, machineOf, setMachine, setPlace, partner, blocks, even, unpair, pair, move, after, teamCode, readCode, toPlan, fromPlan, fromExo, exosIn, toShare, fromShare, planItems, touch, dropItem, backItem, teamMerge, toMate, mateAt, TYPES, typeOf, canDrop, hasTop, canAmrap, fixMini, UNITS, unitOf, count, reps, setUnit, swapTo, setType, span, summary, role, goal, openSet, isFull, record, closeSet, uid, esc, norm, parseNum, fmt, fmtRest, clock, elapsed, warmOf, isNew, mark, startSet, phase, times, fmtSet, done, active, lastPerf, history, prefill,
    newItem, newProgram, fromTemplate, nextItem, toSessionItem, newSession, nextDay, sortPrograms, stats, merge };
  if (typeof module !== 'undefined') module.exports = api; else root.GymLogic = api;
})(this);
