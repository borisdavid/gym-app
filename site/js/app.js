// Écrans et actions. Chaque bouton porte data-act, chaque champ data-f.
{
  const L = GymLogic, S = GymStore, C = GymCloud, T = GymTeam, N = GymNative, { MUSCLES, CATALOG, TEMPLATES } = GymCatalog, D = S.data;
  const { esc, fmt } = L;
  const $ = (q, el = document) => el.querySelector(q);
  const main = $('#main'), sheet = $('#sheet'), toastEl = $('#toast'), restEl = $('#rest');
  const byId = Object.fromEntries(CATALOG.map((c) => [c.id, c]));
  const copy = (o) => JSON.parse(JSON.stringify(o));

  // État propre à cet appareil : exercice ouvert, saisie en cours, minuteur.
  let UI = '', me = null, known = false;
  let ui = { open: null, edit: null, draft: null, rest: null };
  const saveUi = () => { if (me) try { localStorage.setItem(UI, JSON.stringify(ui)); } catch { /* idem */ } };

  const exo = (id) => D.exercises[id] || byId[id] || { id, name: 'Exercice inconnu', muscles: [], step: 2.5 };
  // Enregistre l'exercice du catalogue dès qu'il sert, pour que les données se lisent seules.
  const keep = (id) => { if (!D.exercises[id] && byId[id]) S.put('exercises', copy(byId[id])); return id; };
  const allExos = () => Object.values({ ...byId, ...D.exercises }).sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  const day = (t, o = { weekday: 'long', day: 'numeric', month: 'long' }) => new Date(t).toLocaleDateString('fr-FR', o);
  const ago = (t) => {
    const mid = (x) => new Date(x).setHours(0, 0, 0, 0);
    const n = Math.round((mid(Date.now()) - mid(t)) / 864e5);
    return n <= 0 ? "aujourd'hui" : n === 1 ? 'hier' : 'il y a ' + n + ' jours';
  };
  const plural = (n, w) => n + ' ' + w + (n > 1 ? 's' : '');
  const unitPick = (attrs, unit) => `<select ${attrs}>${Object.entries(L.UNITS).map(([k, v]) => `<option value="${k}" ${k === unit ? 'selected' : ''}>${v.name}</option>`).join('')}</select>`;
  const newItem = (x) => L.newItem(x, exo(x).unit);
  // L'exercice retient l'unité choisie, pour la proposer la prochaine fois qu'on l'ajoute.
  const learnUnit = (id, unit) => { if (L.unitOf(exo(id)) !== unit) change('exercises', exo(id), (e) => { if (unit) e.unit = unit; else delete e.unit; }, true); };
  const machine = (it) => L.machineOf(D.sessions, L.active(D.sessions), it);
  const prefill = (it, last) => L.prefill(it, last, exo(it.exId).step || 2.5, machine(it));
  const muscles = (id) => exo(id).muscles.join(', ');
  const plates = (n, total) => '<span class="plates" aria-hidden="true">' +
    Array.from({ length: Math.max(n, total) }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('') + '</span>';

  /* ---------- écrans ---------- */

  // Une barre chargée d'un disque par exercice de la séance, comme en compétition.
  const barbell = (n) => {
    const col = ['#1c54b2', '#f2c230', '#1f8a4c', '#f7f3f0'], h = [150, 132, 104, 80];
    const k = Math.min(4, Math.max(1, Math.ceil(n / 2)));
    const side = (dir) => Array.from({ length: k }, (_, i) => {
      const w = 26, x = 400 + dir * (222 + i * 30) - w / 2, y = 85 - h[i] / 2;
      return `<rect x="${x}" y="${y}" width="${w}" height="${h[i]}" rx="6" fill="${col[i]}"/>
        <rect x="${x + 4}" y="${y + 6}" width="5" height="${h[i] - 12}" rx="2.5" fill="#fff" opacity=".35"/>
        <rect x="${x + w - 6}" y="${y + 3}" width="6" height="${h[i] - 6}" rx="3" fill="#000" opacity=".18"/>`;
    }).join('');
    return `<svg viewBox="0 0 800 170" aria-hidden="true"><rect x="60" y="77" width="680" height="16" rx="5" fill="#d9d2cf"/>
      <rect x="195" y="80" width="410" height="10" fill="#b9b0ad"/><rect x="60" y="77" width="680" height="5" rx="2.5" fill="#fff" opacity=".6"/>
      <rect x="194" y="68" width="12" height="34" rx="3" fill="#8d8481"/><rect x="594" y="68" width="12" height="34" rx="3" fill="#8d8481"/>
      ${side(-1)}${side(1)}</svg>`;
  };

  const joinLink = '<button class="join" data-act="join">Rejoindre la séance de quelqu’un</button>';
  const viewHome = () => {
    const next = L.nextDay(D.programs, D.sessions), progs = L.sortPrograms(D.programs);
    const news = upd ? `<div class="wrap row news"><span class="grow">Nouvelle version</span>${updButton()}</div>` : '';
    if (!next) {
      return `${news}<section class="hero"><div class="wrap"><h1>Prêt pour ta première séance ?</h1>${barbell(6)}
        <p class="soft">Choisis un programme tout prêt ou compose le tien. Tu pourras tout changer ensuite.</p>
        <div class="row gap"><button class="big" data-act="prog-new">Choisir un programme</button></div>${joinLink}</div></section>`;
    }
    const lastOf = (d) => L.done(D.sessions).find((s) => s.dayId === d.id);
    const last = lastOf(next.day);
    return `${news}<section class="hero"><div class="wrap"><p class="soft">${esc(next.program.name)}, prochaine séance</p>
      <h1>${esc(next.day.name)}</h1>${barbell(next.day.items.length)}
      <button class="big" data-act="start" data-p="${esc(next.program.id)}" data-d="${esc(next.day.id)}">Démarrer la séance</button>${joinLink}
      <ul>${L.blocks(next.day.items).flatMap((b) => b.map((i, k) => `<li><span>${k ? '+ ' : ''}${esc(exo(i.exId).name)}</span><span>${esc(L.summary(i))}</span></li>`)).join('')}</ul>
      ${last ? `<p class="soft sm" style="margin-top:12px">Dernière fois ${ago(last.startedAt)}</p>` : ''}</div></section>
      <details class="wrap gap"><summary>Faire une autre séance</summary><div class="list">
      ${progs.flatMap((p) => p.days.filter((d) => d.items.length && d.id !== next.day.id).map((d) => {
        const l = lastOf(d);
        return `<div><div class="grow"><b>${esc(d.name)}</b><div class="soft sm">${esc(p.name)}${l ? ', faite ' + ago(l.startedAt) : ''}</div></div>
          <button data-act="start" data-p="${esc(p.id)}" data-d="${esc(d.id)}">Démarrer</button></div>`;
      })).join('')}
      <div><div class="grow"><b>Séance libre</b><div class="soft sm">Tu ajoutes les exercices au fur et à mesure</div></div>
        <button data-act="start-free">Démarrer</button></div></div></details>`;
  };

  const current = (s) => {
    const open = s.items.find((i) => i.id === ui.open);
    if (open) return open;
    return L.nextItem(s.items) || s.items[s.items.length - 1];
  };

  const duo = (b, html, tag) => (b.length > 1 ? `<div class="duo"><p class="duo-tag">${tag}</p>${html}</div>` : html);
  const late = (i) => i.later && !L.isFull(i);
  const exoButton = (i, it) => `<button data-act="open" data-i="${i.id}" ${i === it ? 'aria-current="true"' : ''}
    aria-label="${esc(exo(i.exId).name)}, ${i.sets.length} séries sur ${i.target}${late(i) ? ', reporté' : ''}"><b>${esc(exo(i.exId).name)}</b>${late(i) ? '<span class="late">Reporté</span>' : ''}${plates(i.sets.length, i.target)}</button>`;
  const exoList = (s, it) => L.blocks(s.items).map((b) => duo(b, b.map((i) => exoButton(i, it)).join(''), 'Bi-set')).join('') +
    '<button data-act="live-add">Ajouter un exercice</button>';

  // Une ligne par partenaire : où il en est, et sa dernière série.
  const viewMates = (s, it) => {
    const doc = T.doc(), mates = T.mates();
    const line = (m) => {
      const p = L.mateAt(m, doc.plan, it && it.id);
      if (m.done || !p) return `<span class="mate"><b>${esc(m.name)}</b><span>${m.done ? 'a terminé' : 'est là'}</span></span>`;
      const text = [p.end ? 'a tout fait' : it && p.id === it.id ? '' : exo(p.exId).name, p.last ? L.fmtSet(p.last) : 'pas encore de série'].filter(Boolean).join(', ');
      return `<span class="mate"><b>${esc(m.name)}</b><span>${esc(text)}</span>${plates(Math.min(p.n, 20), p.target)}</span>`;
    };
    return `<button class="mates wide" data-act="invite" aria-label="Équipe">${mates.length ? mates.map(line).join('')
      : `<span class="mate"><b>${doc ? 'Personne d’autre pour l’instant' : 'Équipe'}</b><span>Code ${esc(s.team.code)}</span></span>`}</button>`;
  };

  const viewLive = (s) => {
    const it = current(s);
    return `<div class="wrap live"><div class="wide row"><p class="grow"><b class="name-live">${esc(s.name)}</b><span id="elapsed" role="timer" aria-label="Durée de la séance">${L.elapsed(s, Date.now())}</span> <span id="step" class="soft"></span>
          <button class="txt place" data-act="place">${s.place ? `<span class="soft">Lieu :</span> ${esc(s.place)}` : 'Préciser le lieu'}</button></p>
        ${s.team ? '' : '<button data-act="invite">Inviter</button>'}<button data-act="finish">Terminer</button></div>
      ${s.team ? viewMates(s, it) : ''}<nav class="exos" aria-label="Exercices">${exoList(s, it)}</nav>
      ${it ? panel(s, it) : '<section><h1>Par quoi commences-tu ?</h1><button class="pri big gap" data-act="live-add">Choisir un exercice</button></section>'}</div>`;
  };

  // Une seule décision à l'écran : la série en cours, déjà préremplie.
  const panel = (s, it) => {
    const e = exo(it.exId), last = L.lastPerf(D.sessions, it.exId, s, it);
    const editing = ui.edit && ui.edit.i === it.id && it.sets[ui.edit.k] ? ui.edit.k : -1;
    const full = L.isFull(it) && editing < 0 && ui.extra !== it.id;
    const m = editing < 0 ? machine(it) : it.sets[editing].m, busy = editing < 0 && L.openSet(it);
    const other = (t) => [t.x !== it.exId ? exo(t.x).name : '', t.m && !L.alike(t.m, machine(it)) ? t.m : ''].filter(Boolean).join(', ');
    const next = L.after(s.items, it).item, mate = L.partner(s.items, it);
    const calm = !full && editing < 0 && !L.openSet(it), fresh = full || (editing < 0 && !it.sets.length && !(mate && mate.sets.length));
    // Entre deux exercices, un geste suffit pour revenir à celui qu'on a reporté.
    const back = (fresh ? L.postponed(s.items, it) : []).filter((i) => !(full && i === next));
    // Tant qu'on cherche la machine, ce choix passe avant la saisie.
    const seeking = ui.rest && ui.rest.find && ui.rest.s === s.id, taken = calm ? `<div class="row busy"><span class="soft">Machine prise ?</span>${L.nextItem(s.items, it.id) ? '<button data-act="later">Faire plus tard</button>' : ''}<button data-act="swap">Remplacer</button></div>` : '';
    return `<section><button class="where" data-act="exos">Exercice ${s.items.indexOf(it) + 1} sur ${s.items.length}<span>Voir la liste</span></button>
      ${back.map((i) => `<div class="row back"><span class="grow">Reporté : <b>${esc(exo(i.exId).name)}</b></span><button data-act="open" data-i="${i.id}">Y revenir</button></div>`).join('')}
      ${mate ? `<div class="duo two"><p class="duo-tag">Bi-set</p>${s.items.filter((i) => i === it || i === mate).map((i) => exoButton(i, it)).join('')}</div>` : ''}<h1>${esc(e.name)}</h1>${it.note ? `<p class="soft">${esc(it.note)}</p>` : ''}
      ${m ? `<button class="txt place" data-act="machine" ${busy ? 'disabled' : ''}><span class="soft">Machine :</span> ${esc(m)}</button>` : ''}
      ${seeking ? taken : ''}
      ${it.sets.length ? `<div class="tags done" aria-label="Séries faites, touche pour corriger">${it.sets.map((t, k) =>
        `<button data-act="set-edit" data-k="${k}" aria-pressed="${k === editing}" aria-label="Corriger la série ${k + 1}, ${esc(L.fmtSet(t))}">${other(t) ? esc(other(t)) + ' : ' : ''}${esc(L.fmtSet(t))}</button>`).join('')}</div>` : ''}
      ${full ? `<div class="stack" style="margin-top:18px"><p class="target">${next ? 'Exercice terminé.' : 'Toutes tes séries sont faites. Bravo !'}</p>
        ${next ? `<button class="pri big" data-act="open" data-i="${next.id}">Suivant : ${esc(exo(next.exId).name)}</button>` : '<button class="pri big" data-act="finish">Terminer la séance</button>'}
        <button class="txt" data-act="extra">Encore une série</button></div>` : entry(s, it, editing, last)}
      ${seeking ? '' : taken}
      <div class="row">${L.history(D.sessions, it.exId, s).length ? '<button class="txt" data-act="past">Voir toutes les séances</button>' : ''}
        ${m || busy || full ? '' : '<button class="txt" data-act="machine">Préciser la machine</button>'}
        ${calm && !it.sets.length ? '<button class="txt" data-act="live-del">Retirer</button>' : ''}</div></section>`;
  };

  // Titre, objectif et consigne de la série à faire, selon son type.
  const guide = (it) => {
    const o = L.openSet(it), n = o ? it.sets.length - 1 : it.sets.length, k = L.role(it, n), g = L.goal(it, n);
    const u = L.unitOf(it), reps = (x) => L.reps(x, u), aim = (say) => (g.amrap ? '' : say + ' ') + reps(g);
    const top = L.hasTop(it) ? 1 : 0, max = g.amrap ? (u ? 'Le plus possible. ' : 'Autant de reps que possible. ') : '';
    const name = k === 'top' ? 'Top set' : k === 'mini' ? 'Myo-reps' + (it.target - top > 1 ? ` ${n + 1 - top} sur ${it.target - top}` : '')
      : k === 'back' ? `Back-off ${n} sur ${it.target - 1}`
      : `Série ${n + 1}${n < it.target ? ' sur ' + it.target : ''}`;
    if (o && o.open === 'drop') return { title: `Drop ${o.drops.length + 1} sur ${it.drop.n}`, aim: 'À l’échec', tip: 'Baisse la charge et repars tout de suite.', stop: 'Passer' };
    if (o && k === 'mini') return { title: 'Mini-série ' + o.parts.length, aim: 'Vise ' + L.count(it.mini, u),
      tip: `${it.pause} s de pause, puis ${L.count(it.mini, u)}. Recommence jusqu’à ne plus y arriver.`, stop: 'Je n’en fais plus' };
    if (o) return { title: name, aim: 'Encore ' + L.count(g.repMax - o.r, u), tip: `Déjà ${fmt(o.r)} sur ${fmt(g.repMax)}. Pause de ${it.pause} s, puis continue.`, stop: 'J’arrête cette série ici' };
    if (k === 'top') return { title: name, aim: aim('Vise'), tip: max + 'Ta série la plus lourde.' };
    if (k === 'back') return { title: name, aim: aim('Vise'), tip: max || (u ? 'Plus léger, plus longtemps.' : 'Plus léger, plus de reps.') };
    if (k === 'mini') return { title: name, aim: aim('Vise'), tip: `${max}Ensuite, des mini-séries de ${u ? L.count(it.mini, u) : it.mini} avec ${it.pause} s de pause.` };
    if (k === 'rp') return { title: name, aim: aim('Total'), tip: `Quand tu bloques, valide : ${it.pause} s de pause, puis tu continues.` };
    if (k === 'max') return { title: name, aim: aim('Vise'), tip: 'Au maximum : RPE 9 à 10.' };
    if (k === 'match') return { title: name, aim: 'Refais ' + L.count(g.repMax, u), tip: `Si tu bloques, valide : ${it.pause} s de pause, puis tu continues.` };
    return { title: name, aim: aim('Vise'), tip: max };
  };

  const sayDraft = () => {
    const w = L.parseNum(ui.draft.w), u = L.unitOf(ui.draft), n = L.parseNum(ui.draft.r), r = n == null ? '…' : fmt(n);
    return w ? `Valider ${fmt(w)} kg × ${r}${u ? ' ' + L.UNITS[u].short : ''}` : `Valider ${r} ${L.UNITS[u].short} sans poids`;
  };

  // Saisie d'une série. k < 0 : ce qui est à faire, sinon correction de la série k.
  const entry = (s, it, k, last) => {
    const o = k < 0 ? L.openSet(it) : null;
    const on = k < 0 ? machine(it) : it.sets[k].m || '';
    const key = [s.id, it.id, it.exId, on, k, it.sets.length, o ? o.open + (o.parts || o.drops).length : ''].join(':');
    if (!ui.draft || ui.draft.key !== key) {
      const v = k < 0 ? prefill(it, last) : it.sets[k];
      ui.draft = { key, w: fmt(v.w), r: fmt(v.r), unit: k < 0 ? L.unitOf(it) : v.u || '' };
      if (k >= 0 && v.k === 'mini' && v.parts) v.parts.forEach((r, n) => { ui.draft[n ? 'mini' + n : 'r'] = fmt(r); });
    }
    const minis = k >= 0 && it.sets[k].k === 'mini' && it.sets[k].parts ? it.sets[k].parts.slice(1) : [];
    const g = k < 0 ? guide(it) : { title: 'Corriger la série ' + (k + 1), aim: '', tip: '' };
    // Bi-set : dire quoi enchaîner, avant la première série comme avant la seconde.
    const mate = k < 0 && !o && L.partner(s.items, it), late = mate ? mate.sets.length - it.sets.length : 0;
    const link = !mate ? '' : late > 0 ? 'Enchaîne tout de suite, sans repos.' : late === 0 && !L.isFull(mate) ? `Puis ${exo(mate.exId).name}, sans repos.` : '';
    const nth = it.sets.filter((x) => x.x === it.exId && L.alike(x.m, on)).length, was = k < 0 && last && last.sets[o ? nth - 1 : nth];
    const ref = was && (!o || (o.k === 'mini' && was.k === 'mini')) ? was : null;
    const debut = on ? 'Première fois sur cette machine : ' : L.history(D.sessions, it.exId, s).length ? 'Première fois ici : ' : 'Première fois : ';
    const first = k < 0 && !last && !nth && debut + (it.amrap ? 'choisis ta charge, ou laisse vide au poids du corps.' : ui.draft.unit ? `prends un poids que tu peux tenir sur ${L.reps(it, ui.draft.unit)}.`
      : `prends un poids que tu peux soulever ${L.span(it)} fois.`);
    const f = (id, label, val, top) => `${top || `<label for="${id}">${label}</label>`}<div class="step"><button data-act="step" data-t="${id}" data-s="-1" aria-label="Moins, ${label}">−</button>
      <input id="${id}" data-f="draft" inputmode="decimal" autocomplete="off" value="${esc(val)}" aria-label="${label}" ${id === 'w' ? 'placeholder="0"' : ''}>
      <button data-act="step" data-t="${id}" data-s="1" aria-label="Plus, ${label}">+</button></div>`;
    // Après une courte pause, la charge n'a pas changé : on ne demande que les reps.
    const same = o && o.open === 'pause', U = L.UNITS[L.unitOf(ui.draft)];
    // Avant la première série, le nom du champ est un choix : reps, mètres ou secondes.
    const unit = k < 0 && !it.sets.length && unitPick('class="unit" id="unit" data-f="unit" aria-label="Compter en"', ui.draft.unit);
    return `<div class="entry"><div class="row"><h2 class="grow">${g.title}</h2><span class="target">${g.aim}</span></div>
      ${[g.tip, link, ref ? `Dernière fois${last.from ? ` (${last.from})` : last.unnamed ? ', machine non précisée' : ''} : ` + L.fmtSet(ref) : first].filter(Boolean).map((t) => `<p class="soft">${esc(t)}</p>`).join('')}
      ${same ? '' : f('w', 'Poids en kg', ui.draft.w)}${f('r', same ? U.word + ' depuis la pause' : U.name, ui.draft.r, unit)}
      ${minis.length ? `<span class="soft sm">Mini-séries</span><div class="minis">${minis.map((_, n) => `<input id="mini${n + 1}" data-f="draft" inputmode="decimal" autocomplete="off" value="${esc(ui.draft['mini' + (n + 1)])}" aria-label="Mini-série ${n + 1}">`).join('')}</div>` : ''}
      <button class="pri big" data-act="validate" data-k="${k}">${k < 0 ? esc(sayDraft()) : 'Enregistrer'}</button>
      ${g.stop ? `<button class="txt" data-act="set-stop" style="margin-top:8px">${g.stop}</button>` : ''}
      ${k < 0 ? '' : `<div class="row" style="margin-top:8px"><button class="txt" data-act="set-del" data-k="${k}">Supprimer la série</button><button class="txt" data-act="set-cancel">Fermer</button></div>`}</div>`;
  };

  const viewPrograms = () => {
    const progs = L.sortPrograms(D.programs);
    return `<div class="wrap" style="padding-top:26px"><div class="row"><h1 class="grow">Programmes</h1>
      <button class="pri" data-act="prog-new">Nouveau programme</button></div>
      ${progs.length ? `<div class="list">${progs.map((p) => `<div><a class="grow" href="#programme-${esc(p.id)}" style="text-decoration:none"><h3>${esc(p.name || 'Sans nom')}</h3>
        <span class="soft">${p.days.map((d) => `${esc(d.name || 'Séance')} (${plural(d.items.length, 'exercice')})`).join(', ')}</span></a>
        <a class="btn" href="#programme-${esc(p.id)}">Modifier</a></div>`).join('')}</div>`
      : '<p class="empty soft">Aucun programme pour le moment. Un programme regroupe une ou plusieurs séances, par exemple Haut du corps et Jambes.</p>'}</div>`;
  };

  const viewProgram = (p) => `<div class="wrap" style="padding-top:20px"><div class="row"><a href="#programmes" class="soft grow">Tous les programmes</a><button data-act="share">Partager</button></div>
    <div class="stack" style="margin-top:12px"><label>Nom du programme<input class="name" id="p-name" data-f="p.name" value="${esc(p.name)}"></label>
    <details ${p.note ? 'open' : ''}><summary>Commentaire</summary><textarea id="p-note" data-f="p.note" rows="2" aria-label="Commentaire du programme">${esc(p.note)}</textarea></details></div>
    ${p.days.map((d, di) => `<section class="day" data-d="${di}"><div class="row"><label class="grow">Nom de la séance<input class="name" id="d-${d.id}" data-f="d.name" value="${esc(d.name)}"></label>
      ${di ? '<button class="ico" data-act="day-up" aria-label="Monter la séance">↑</button>' : ''}
      ${p.days.length > 1 ? '<button class="ico" data-act="day-del" aria-label="Supprimer la séance">×</button>' : ''}</div>
      <div style="margin-top:14px">${L.blocks(d.items).map((b) => duo(b, b.map((i) => item(d, i, d.items.indexOf(i))).join(''), duoTag(b[0]))).join('')}</div>
      <button data-act="item-add">Ajouter un exercice</button></section>`).join('')}
    <div class="row gap"><button data-act="day-add">Ajouter une séance</button><span class="grow"></span>
      <button class="txt" data-act="prog-copy" data-p="${esc(p.id)}">Dupliquer</button>
      <button class="txt" data-act="prog-del">Supprimer le programme</button></div>
    <p class="soft sm" style="margin-top:12px">Tout est enregistré au fur et à mesure.</p></div>`;

  const duoTag = (i) => 'Bi-set, ' + (i.rest ? 'repos ' + L.fmtRest(i.rest) + ' après les deux' : 'sans repos');
  const sum = (day, i) => L.summary(i) + (L.partner(day.items, i) ? '' : ', repos ' + L.fmtRest(i.rest));
  // Une ligne par exercice ; les réglages n'apparaissent que pour celui qu'on touche.
  const item = (day, i, ii) => {
    const open = ui.item === i.id;
    const head = `<button class="line" data-act="item-open" data-x="${i.id}" aria-expanded="${open}"><b>${esc(exo(i.exId).name)}</b>
      <span class="sum">${esc(sum(day, i))}</span></button>`;
    if (!open) return `<div class="item" data-i="${ii}">${head}</div>`;
    const mate = L.partner(day.items, i), get = (f) => (f === 'warm' ? L.warmOf(i) : f.split('.').reduce((o, k) => o[k], i)), t = L.typeOf(i), T = L.TYPES, U = L.UNITS[L.unitOf(i)];
    const n = (f, label) => `<input id="${f}-${i.id}" data-f="i.${f}" inputmode="numeric" autocomplete="off" value="${get(f)}" aria-label="${label}">`;
    const pickOne = (f, label, list, say) => `<label>${label}<select id="${f}-${i.id}" data-f="i.${f}">${[...new Set([...list, get(f)])].sort((a, b) => a - b)
      .map((v) => `<option value="${v}" ${v === get(f) ? 'selected' : ''}>${say(v)}</option>`).join('')}</select></label>`;
    const range = (label, pre = '') => {
      const on = (pre ? i.back : i).amrap;
      return `<div><span class="soft sm">${label}</span><div class="range">${on ? `<b class="max">${L.unitOf(i) ? 'Maximum' : 'Max de reps'}</b>`
        : `${n(pre + 'repMin', label + ', minimum')}<span>à</span>${n(pre + 'repMax', label + ', maximum')}`}</div>
        ${L.canAmrap(i) ? `<label class="check"><input type="checkbox" id="${pre}amrap-${i.id}" data-f="i.${pre}amrap" ${on ? 'checked' : ''}>AMRAP</label>` : ''}</div>`;
    };
    const rest = pickOne('rest', 'Repos', [0, 30, 45, 60, 90, 120, 150, 180, 240, 300], (r) => (r ? L.fmtRest(r) : 'Aucun'));
    const pct = (v) => '−' + v + ' %';
    const mini = i.mini ? `<div class="nums two"><label>${U.word} par mini-série${n('mini', U.word + ' par mini-série')}</label>${pickOne('pause', 'Pause entre elles', [5, 10, 15, 20, 25, 30], (v) => v + ' s')}</div>` : '';
    const fields = L.hasTop(i)
      ? `<div class="nums two">${range('Top set, ' + U.word.toLowerCase())}${rest}</div><div class="nums">${n2()}${range(t === 'topmyo' ? 'Myo-reps, 1re série' : 'Back-off, ' + U.word.toLowerCase(), 'back.')}${pickOne('back.pct', 'Charge', [5, 10, 15, 20, 25, 30, 35, 40], pct)}</div>${mini}`
      : `<div class="nums"><label>Séries${n('sets', 'Séries')}</label>${range({ restpause: U.word + ' au total', myo: U.word + ', 1re série', myoreps: U.word + ', 1re série' }[t] || U.aimed)}${rest}</div>
        ${mini || (i.pause ? `<div class="nums two">${pickOne('pause', 'Pause dans la série', t === 'myo' ? [5, 10, 15, 20, 25, 30] : [15, 20, 30, 35, 40, 45, 60], (v) => v + ' s')}</div>` : '')}`;
    function n2() { return `<label>${t === 'topmyo' ? 'Myo-reps' : 'Back-off'}<input id="backs-${i.id}" data-f="i.backs" inputmode="numeric" autocomplete="off" value="${i.sets - 1}" aria-label="Nombre de séries ${t === 'topmyo' ? 'de myo-reps' : 'back-off'}"></label>`; }
    const d = L.canDrop(i) ? `<div class="nums two"><label>Drop set<select id="dropn-${i.id}" data-f="i.dropn">${[0, 1, 2, 3, 4, 5].map((v) =>
        `<option value="${v}" ${v === (i.drop ? i.drop.n : 0) ? 'selected' : ''}>${v ? plural(v, 'baisse') : 'Sans'}</option>`).join('')}</select></label>
      ${i.drop ? `${pickOne('drop.pct', 'Charge à chaque baisse', [10, 15, 20, 25, 30, 40], pct)}</div>
        <label>Drop set sur<select id="each-${i.id}" data-f="i.dropeach"><option value="0">${t === 'top' ? 'Le dernier back-off' : 'La dernière série'}</option><option value="1" ${i.drop.each ? 'selected' : ''}>${t === 'top' ? 'Chaque back-off' : 'Chaque série'}</option></select></label>` : '</div>'}` : '';
    return `<div class="item open stack" data-i="${ii}">${head}
      <p class="soft sm">${esc(muscles(i.exId))}</p>
      <label>Type de séries<select id="type-${i.id}" data-f="i.type">${Object.entries(T).map(([k, v]) => `<option value="${k}" ${k === t ? 'selected' : ''}>${v.name}</option>`).join('')}</select></label>
      <p class="soft sm" style="margin-top:4px">${T[t].hint}</p>
      <div class="nums two"><label>Compter en${unitPick(`id="unit-${i.id}" data-f="i.unit"`, L.unitOf(i))}</label>
        ${pickOne('warm', 'Échauffement', [0, 60, 120, 180, 300, 420, 600], (v) => (v ? L.fmtRest(v) : 'Aucun'))}</div>
      ${fields}${d}
      <label>Bi-set, à enchaîner sans repos<select id="duo-${i.id}" data-f="i.duo"><option value="">Non</option>${day.items.filter((x) => x !== i && (x === mate || !L.partner(day.items, x))).map((x) =>
        `<option value="${x.id}" ${x === mate ? 'selected' : ''}>Avec ${esc(exo(x.exId).name)}</option>`).join('')}<option value="+">Avec un nouvel exercice…</option></select></label>
      <label>Commentaire<textarea id="note-${i.id}" data-f="i.note" rows="1" placeholder="Réglage du siège, prise">${esc(i.note)}</textarea></label>
      <div><span class="soft sm">Si la machine est prise</span><div class="tags" style="margin-top:4px">
        ${i.alts.map((a, k) => `<button data-act="alt-del" data-k="${k}" aria-label="Retirer ${esc(exo(a).name)}">${esc(exo(a).name)} ×</button>`).join('')}
        <button data-act="alt-add">Ajouter</button></div></div>
      <div class="row"><button data-act="item-change">Changer</button><button data-act="exo-edit" data-x="${esc(i.exId)}">Nom et muscles</button>
        <button class="ico" data-act="item-up" ${ii ? '' : 'disabled'} aria-label="Monter">↑</button>
        <button class="ico" data-act="item-down" ${ii < day.items.length - 1 ? '' : 'disabled'} aria-label="Descendre">↓</button>
        <button class="txt" data-act="item-del">Retirer</button></div></div>`;
  };

  const viewHistory = () => {
    const list = L.done(D.sessions);
    return `<div class="wrap" style="padding-top:26px"><h1>Historique</h1>${list.length ? `<div class="list">${list.slice(0, ui.more || 60).map((s) => {
      const t = L.stats(s);
      return `<a href="#seance-${esc(s.id)}"><div class="grow"><h3>${esc(s.name)}</h3><span class="soft">${day(s.startedAt)}${s.place ? ', ' + esc(s.place) : ''}</span></div>
        <span class="soft" style="text-align:right">${plural(t.sets, 'série')}<br>${t.minutes} min</span></a>`;
    }).join('')}</div>${list.length > (ui.more || 60) ? '<button data-act="more" style="margin-top:14px">Voir plus</button>' : ''}`
      : '<p class="empty soft">Tes séances terminées apparaîtront ici.</p>'}</div>`;
  };

  // Les séries d'un exercice, machine par machine.
  const byMachine = (sets) => [...new Set(sets.map((t) => t.m || ''))].map((m) => `${m ? `<span class="soft sm" style="display:block">Machine : ${esc(m)}</span>` : ''}
    <div class="tags" style="margin-top:6px">${sets.filter((t) => (t.m || '') === m).map((t) => `<span>${esc(L.fmtSet(t))}</span>`).join('')}</div>`).join('');

  // Où est passé le temps de la séance. Rien pour les séances d'avant ce chrono.
  const STEPS = { find: 'Trouver la machine', warm: 'Échauffement', set: 'Séries', rest: 'Repos' };
  const viewTimes = (s) => {
    const { total, items } = L.times(s), keys = Object.keys(STEPS).filter((k) => total[k]), say = (ms) => L.elapsed({ startedAt: 0 }, ms);
    if (!keys.length) return '';
    const rest = s.endedAt - s.startedAt - keys.reduce((t, k) => t + total[k], 0);
    const line = (k, name, ms) => `<div class="t-${k}"><dt>${name}</dt><dd>${say(ms)}</dd></div>`;
    return `<section class="times"><h2>Temps</h2><div class="split" aria-hidden="true">${keys.map((k) => `<i class="t-${k}" style="flex-grow:${total[k]}"></i>`).join('')}</div>
      <dl>${keys.map((k) => line(k, STEPS[k], total[k])).join('')}${rest >= 30000 ? line('else', 'Autre', rest) : ''}</dl>
      <details><summary>Détail par exercice</summary>${items.map((e) => `<h3>${esc(exo(e.x).name)}</h3><dl>${keys.filter((k) => e[k].length).map((k) =>
        `<div><dt>${STEPS[k]}</dt><dd>${e[k].map((t) => say(t.ms)).join(' · ')}</dd></div>`).join('')}</dl>`).join('')}</details></section>`;
  };

  const viewSession = (s) => {
    const t = L.stats(s);
    return `<div class="wrap" style="padding-top:20px"><a href="#historique" class="soft">Tout l'historique</a>
      <h1 style="margin-top:10px">${esc(s.name)}</h1><p class="soft">${day(s.startedAt)}, ${t.minutes} min, ${plural(t.sets, 'série')}, ${Math.round(t.volume).toLocaleString('fr-FR')} kg soulevés</p>
      ${s.place ? `<p class="soft">Lieu : ${esc(s.place)}</p>` : ''}
      ${s.with && s.with.length ? `<p class="soft">Avec ${esc(s.with.join(', '))}</p>` : ''}
      ${s.note ? `<p style="margin-top:10px">${esc(s.note)}</p>` : ''}
      <div class="list">${s.items.filter((i) => i.sets.length).map((i) => [...new Set(i.sets.map((x) => x.x))].map((x) => `<div><div class="grow"><b>${esc(exo(x).name)}</b>
        ${L.partner(s.items, i) ? `<span class="soft sm" style="display:block">En bi-set avec : ${esc(exo(L.partner(s.items, i).exId).name)}</span>` : ''}
        ${x !== i.planned ? `<span class="soft sm" style="display:block">À la place de : ${esc(exo(i.planned).name)}</span>` : ''}
        ${byMachine(i.sets.filter((v) => v.x === x))}</div></div>`).join('')).join('')}</div>
      ${viewTimes(s)}
      <div class="row gap"><button data-act="reopen" data-s="${esc(s.id)}">Corriger la séance</button>
        <button class="txt" data-act="sess-del" data-s="${esc(s.id)}">Supprimer</button></div></div>`;
  };

  const viewLogin = () => `<section class="hero"><div class="wrap"><h1>${invited() ? 'On t’attend pour une séance' : offered() ? 'On t’a envoyé un programme' : 'Encore Une'}</h1>${barbell(8)}
    <p class="soft">${invited() ? 'Connecte-toi pour la rejoindre. ' : offered() ? 'Connecte-toi pour le recevoir. ' : ''}Ton carnet de musculation : prépare tes programmes, note tes séries à la salle et retrouve tout sur ton téléphone et ton ordinateur.</p>
    ${C.ready ? '<div class="row gap"><button class="big" data-act="login">Continuer avec Google</button></div><p class="soft sm" style="margin-top:12px">Ton carnet est lié à ton compte. Les autres utilisateurs ne le voient pas.</p>'
      : '<p class="gap">La connexion n’est pas encore configurée.</p>'}</div></section>`;

  /* ---------- rendu ---------- */
  const route = () => decodeURIComponent(location.hash.slice(1)) || 'seance';
  let shown = '', later = false;
  const invited = () => (route().startsWith('rejoindre-') ? L.readCode(route().slice(10)) : null);
  const offered = () => (route().startsWith('partage-') ? L.readCode(route().slice(8)) : null);
  const render = () => {
    later = false;
    $('#top').hidden = $('#tabs').hidden = $('#account').hidden = !me;
    if (!me) { main.innerHTML = known ? viewLogin() : ''; return; }
    if (invited() && S.ready()) {
      const c = invited(); history.replaceState(null, '', '#seance'); join(c);
    }
    if (offered() && S.ready()) {
      const c = offered(); history.replaceState(null, '', '#programmes'); receive(c);
    }
    const r = route(), live = L.active(D.sessions);
    let html, tab = 'seance';
    if (!S.ready() && !Object.keys(D.programs).length && !live) html = '<p class="wrap empty soft">Chargement de tes données…</p>';
    else if (r.startsWith('programme-') && D.programs[r.slice(10)]) { html = viewProgram(D.programs[r.slice(10)]); tab = 'programmes'; }
    else if (r.startsWith('programme')) { html = viewPrograms(); tab = 'programmes'; }
    else if (r.startsWith('seance-') && D.sessions[r.slice(7)] && D.sessions[r.slice(7)].status === 'done') { html = viewSession(D.sessions[r.slice(7)]); tab = 'historique'; }
    else if (r === 'historique') { html = viewHistory(); tab = 'historique'; }
    else html = live ? viewLive(live) : viewHome();
    main.innerHTML = html;
    if (shown !== r) { scrollTo(0, 0); shown = r; }
    for (const a of document.querySelectorAll('#tabs a')) a.toggleAttribute('aria-current', a.dataset.tab === tab);
    saveUi(); tick(); T.sync();
  };
  // Un changement venu d'un autre appareil n'interrompt jamais une saisie.
  const typing = () => main.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  const remote = () => { if (typing()) later = true; else render(); };
  main.addEventListener('focusout', () => setTimeout(() => { if (later && !typing()) render(); else T.sync(); }, 300));

  let syncText = '', undoFn = null, toastT = 0;
  const toast = (msg, undo) => {
    $('span', toastEl).textContent = msg; undoFn = undo || null;
    $('button', toastEl).hidden = !undo; toastEl.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, undo ? 7000 : 3000);
  };

  /* ---------- mise à jour ---------- */
  // Appli Android : téléchargée et appliquée sur place. Site : recharger suffit, le service worker a déjà tout.
  let upd = null, updText = '', updAt = 0, updBusy = false;
  const updButton = () => `<button data-act="update-go"${updBusy ? ' disabled' : ''}>${updBusy ? 'Téléchargement…' : 'Mettre à jour l’appli'}</button>`;
  const updLine = () => (updText ? `<p class="soft sm" role="status">${updText}</p>` : '') + (upd ? updButton() : '<button data-act="update-check">Chercher une mise à jour</button>');
  const showUpdate = () => { const el = $('#maj'); if (el) el.innerHTML = updLine(); if (me) remote(); };
  const checkUpdate = async (asked) => {
    if (updBusy || (!asked && Date.now() - updAt < 6e5)) return;
    updAt = Date.now();
    if (asked) { updText = 'Recherche…'; showUpdate(); }
    try {
      if (N.on) {
        upd = await N.update();
      } else {
        const reg = 'serviceWorker' in navigator && await navigator.serviceWorker.getRegistration();
        if (reg) await reg.update();
        const w = reg && (reg.installing || reg.waiting);
        if (w) {
          await new Promise((ok, no) => { const f = () => { if (w.state === 'activated') ok(); else if (w.state === 'redundant') no(new Error('installation')); }; w.addEventListener('statechange', f); f(); });
          upd = {};
        }
      }
      updText = upd && upd.apk ? 'Une nouvelle version est prête. Android te demandera de confirmer.' : upd ? 'Une nouvelle version est prête.' : asked ? 'Tu as la version la plus récente.' : '';
    } catch { updAt = 0; updText = asked ? 'Recherche impossible. Vérifie ta connexion et réessaie.' : ''; }
    showUpdate();
  };
  const goUpdate = async () => {
    if (!N.on) return location.reload();
    updBusy = true; showUpdate();
    try { await N.install(upd); } catch { toast('La mise à jour a échoué. Vérifie ta connexion et réessaie.'); }
    updBusy = false; showUpdate();
  };

  /* ---------- fenêtres ---------- */
  let onPick = null, pickOpts = {}, sel = [];
  const openSheet = (html) => { sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); };
  const chips = () => `<div class="tags" id="chips">${MUSCLES.map((m) => `<button type="button" data-act="chip" data-m="${m}" aria-pressed="${sel.includes(m)}">${m}</button>`).join('')}</div>`;
  const pick = (title, opts, cb) => {
    onPick = cb; pickOpts = opts; sel = [];
    openSheet(`<div class="row"><h2 class="grow">${esc(title)}</h2><button data-act="close">Fermer</button></div>
      <input id="q" type="search" data-f="q" placeholder="Nom ou muscle" aria-label="Chercher un exercice" autocomplete="off" style="margin:12px 0"><div id="found"></div>`);
    found();
  };
  const found = () => {
    const q = L.norm($('#q').value), out = new Set(pickOpts.not || []);
    const line = (e) => `<button class="pick" data-act="pick" data-x="${esc(e.id)}">${esc(e.name)}<span>${esc(e.muscles.join(', '))}</span></button>`;
    const all = allExos().filter((e) => !out.has(e.id));
    let html = '';
    if (!q && pickOpts.first && pickOpts.first.length) html += `<h3 style="margin-top:8px">Prévus dans ton programme</h3>${pickOpts.first.map((i) => line(exo(i))).join('')}`;
    if (!q && pickOpts.muscle) {
      const near = all.filter((e) => e.muscles[0] === pickOpts.muscle && !(pickOpts.first || []).includes(e.id));
      if (near.length) html += `<h3 style="margin-top:18px">${esc(pickOpts.muscle)}</h3>${near.map(line).join('')}`;
    } else {
      const hit = all.filter((e) => q.split(/\s+/).every((w) => L.norm(e.name + ' ' + e.muscles.join(' ')).includes(w)));
      html += hit.map(line).join('');
    }
    const name = $('#q').value.trim();
    if (name && !allExos().some((e) => L.norm(e.name) === q)) {
      html += `<div style="margin-top:18px"><h3>Créer « ${esc(name)} »</h3><p class="soft sm" style="margin:4px 0 8px">Muscles travaillés, le principal en premier</p>${chips()}
        <button class="pri" data-act="create" style="margin-top:12px">Créer et choisir</button></div>`;
    }
    $('#found').innerHTML = html;
  };

  // Choisir un nom déjà utilisé d'une touche, ou en écrire un nouveau.
  let onName = null, nameKnown = [];
  const askName = (title, o, cb) => {
    onName = cb; nameKnown = o.lists.flatMap((l) => l[1]);
    const line = (n) => `<button class="pick" data-act="name-pick" data-n="${esc(n)}" ${L.alike(n, o.now) ? 'aria-current="true"' : ''}>${esc(n)}</button>`;
    openSheet(`<div class="row"><h2 class="grow">${title}</h2><button data-act="close">Fermer</button></div>
      ${o.say ? `<p class="soft sm" style="margin-top:8px">${o.say}</p>` : ''}
      ${o.lists.filter((l) => l[1].length).map(([h, l]) => (h ? `<h3 style="margin-top:18px">${h}</h3>` : '') + l.map(line).join('')).join('')}
      <label style="margin-top:16px">${nameKnown.length ? o.label : 'Nom'}<input id="n-name" maxlength="40" autocomplete="off" placeholder="${o.hint}"></label>
      <div class="row" style="margin-top:12px"><button class="pri" data-act="name-ok">Enregistrer</button>${o.now ? `<button class="txt" data-act="name-pick" data-n="">${o.none}</button>` : ''}</div>`);
    if (!nameKnown.length) $('#n-name').focus();
  };
  // Ce qui est déjà tapé reste, même si les valeurs proposées changent.
  const keepDraft = (fn) => {
    const d = ui.draft; fn();
    if (!d || !d.typed || !ui.draft || ui.draft === d) return;
    for (const f of document.querySelectorAll('[data-f=draft]')) if (f.id in d) f.value = ui.draft[f.id] = d[f.id];
    ui.draft.typed = true; relabel(); saveUi();
  };

  /* ---------- minuteur ---------- */
  let audio = null;
  const beep = () => {
    try { navigator.vibrate && navigator.vibrate([200, 100, 200]); } catch { /* non permis */ }
    if (!audio) return;
    for (const t of [0, 0.25, 0.5]) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880; g.gain.value = 0.25; o.connect(g).connect(audio.destination);
      o.start(audio.currentTime + t); o.stop(audio.currentTime + t + 0.13);
    }
  };
  // « Presse à cuisses, série 2 sur 3 : 60 kg × 10 », pour l'écran verrouillé.
  const upcoming = (s) => {
    const it = current(s);
    if (!it || L.isFull(it)) return 'Au suivant';
    const v = prefill(it, L.lastPerf(D.sessions, it.exId, s, it)), g = guide(it);
    if (L.openSet(it)) return exo(it.exId).name + ' : ' + g.aim.toLowerCase();
    return `${exo(it.exId).name}, ${g.title.toLowerCase()}` + (v.w ? ' : ' + L.fmtSet({ ...v, u: it.unit }) : '');
  };
  const tick = () => {
    const live = L.active(D.sessions), el = $('#elapsed'), r = ui.rest;
    const on = !!(r && live && r.s === live.id && (r.find || Date.now() - r.end < 600000)), what = r && (r.warm ? 'Échauffement' : r.pause ? 'Pause' : 'Repos');
    N.follow(!!live, on && !r.find ? { end: r.end, title: what, text: upcoming(live) } : null);
    if (el && live) {
      const p = !live.endedAt && L.phase(live, Date.now());
      el.textContent = L.elapsed(live, Date.now());
      $('#step').textContent = p && p.k === 'set' ? 'Série ' + L.clock(Math.floor(p.ms / 1000)) : '';
    }
    restEl.hidden = !on;
    if (!on) return;
    const it = current(live), stop = $('[data-act=rest-stop]', restEl), name = it ? ' : ' + exo(it.exId).name : '';
    $('[data-act=rest-add]', restEl).hidden = !!r.find;
    if (r.find) {
      restEl.classList.remove('over'); stop.textContent = 'J’y suis';
      $('.lbl', restEl).textContent = 'Trouve ta machine' + name; $('b', restEl).textContent = L.clock(Math.max(0, Math.floor((Date.now() - r.find) / 1000)));
      $('.bar i', restEl).style.width = 0;
      return;
    }
    const left = Math.ceil((r.end - Date.now()) / 1000), over = left <= 0;
    if (over && !r.rung) { r.rung = true; saveUi(); if (left > -5 && !N.on) beep(); }
    restEl.classList.toggle('over', over);
    $('.lbl', restEl).textContent = (over ? (r.warm ? 'À toi' : 'C’est reparti') : what) + name;
    $('b', restEl).textContent = over ? '' : L.clock(left);
    $('.bar i', restEl).style.width = Math.max(0, Math.min(100, (left / r.total) * 100)) + '%';
    stop.textContent = over ? 'Je commence' : 'Passer';
  };
  setInterval(tick, 250);

  /* ---------- actions ---------- */
  /* Étapes : le journal (c.log) part avec la séance, le compte affiché (ui.rest) reste sur cet appareil. */
  const count = (c, kind, i, secs, end = Date.now() + secs * 1000) => {
    L.mark(c, kind === 'warm' ? 'warm' : 'rest', i, Date.now(), (end - Date.now()) / 1000);
    ui.rest = { s: c.id, end, total: secs, [kind]: true };
  };
  // Nouvel exercice : on cherche la machine. left : fin du repos encore dû, repris s'il n'y a pas d'échauffement.
  const seek = (c, i, left = (ui.rest && (ui.rest.find ? ui.rest.left : ui.rest.end)) || 0) => {
    if (c.endedAt) return;
    L.mark(c, 'find', i, Date.now()); ui.rest = { s: c.id, find: Date.now(), left };
  };
  // L'exercice affiché change. Un repos en cours n'est pas coupé : on regarde peut-être seulement la suite.
  const goTo = (c, i) => {
    const p = L.phase(c, Date.now());
    if (i && !L.isFull(i) && (L.isNew(c.items, i) || i.later) && !(p && (p.k === 'rest' || p.i === i.id))) seek(c, i);
  };
  const unlock = () => { try { audio = audio || new AudioContext(); audio.resume(); } catch { /* pas de son */ } };
  // Une séance commence là où la précédente s'est faite.
  const here = (s) => { const l = L.done(D.sessions)[0]; if (l && l.place) s.place = l.place; return s; };
  const begin = (p, d) => {
    if (L.active(D.sessions)) { location.hash = 'seance'; return render(); }
    ui = { open: null, edit: null, draft: null, rest: null };
    const s = here(L.newSession(p, d, Date.now())); goTo(s, current(s)); S.put('sessions', s);
    N.askNotifications();
    if (route() !== 'seance') location.hash = 'seance'; else shown = '';
    render();
  };
  const prog = () => D.programs[route().slice(10)];
  // Modifie une copie puis l'enregistre ; quiet garde le champ en cours de frappe.
  const change = (coll, doc, fn, quiet) => { const c = copy(doc); fn(c); S.put(coll, c); if (!quiet) render(); };
  const at = (el) => ({ d: +(el.closest('[data-d]') || { dataset: {} }).dataset.d, i: +(el.closest('.item') || { dataset: {} }).dataset.i });
  const restore = (coll, doc) => () => { S.put(coll, copy(doc)); render(); };
  const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; };
  const editLive = (fn) => { const s = L.active(D.sessions), id = current(s) && current(s).id; change('sessions', s, (c) => fn(c.items.find((i) => i.id === id), c)); };

  // Rejoindre crée ma propre séance, avec les mêmes exercices.
  const join = async (code) => {
    const live = L.active(D.sessions);
    if (live && live.team && live.team.code === code) return render();
    if (live && L.stats(live).sets) return oops('Termine d’abord ta séance en cours, puis rejoins l’équipe.');
    try {
      const s = await T.join(code);
      if (live) { if (live.team) T.quit(live.team.code); S.del('sessions', live.id); }
      ui = { open: null, edit: null, draft: null, rest: null };
      here(s); if (live) L.setPlace(s, live.place);
      goTo(s, current(s)); S.put('sessions', s); N.askNotifications();
      if (sheet.open) sheet.close();
      location.hash = 'seance'; render(); scrollTo(0, 0);
      toast('C’est parti, vous êtes synchronisés.');
    } catch (e) { oops(teamError(e)); }
  };
  // Dans la fenêtre du code si elle est ouverte : un message derrière elle serait grisé.
  const oops = (msg) => { const p = $('#t-err'); if (sheet.open && p) p.textContent = msg; else toast(msg); };
  const teamError = (e) => (e.code === 'unknown-code' ? 'Aucune séance avec ce code. Vérifie-le avec ton partenaire.'
    : e.code === 'permission-denied' ? 'Cette séance en équipe n’est pas accessible.'
      : 'Il faut du réseau pour se mettre en équipe. Réessaie dans un instant.');
  const link = (hash) => (N.on ? 'https://borisdavid.github.io/gym-app/' : location.origin + location.pathname) + '#' + hash;
  const send = async (text, url, code) => {
    if (navigator.share) return navigator.share({ text, url }).catch(() => {});
    try { await navigator.clipboard.writeText(text + ' ' + url); sheet.close(); toast('Invitation copiée. Colle-la dans un message.'); }
    catch { sheet.close(); toast('Copie impossible. Donne simplement le code ' + code + '.'); }
  };

  // Un programme partagé est une copie : ensuite, chacun modifie la sienne.
  const shareError = (e) => (e.code === 'unknown-code' ? 'Aucun programme avec ce code. Vérifie-le avec la personne qui te l’a donné.'
    : e.code === 'permission-denied' ? 'Le partage de programmes n’est pas encore activé.'
      : 'Il faut du réseau pour partager un programme. Réessaie dans un instant.');
  const online = () => { if (navigator.onLine === false) throw { code: 'unavailable' }; };
  const publish = async (p) => {
    online();
    const d = L.toShare(p, exo), fresh = () => L.teamCode(crypto.getRandomValues(new Uint8Array(6)));
    if (p.share) {
      // Code venu de la sauvegarde d'un autre compte : il n'est pas à moi, j'en prends un neuf.
      try { await C.shares.set(p.share, d); return p.share; } catch (e) { if (e.code !== 'permission-denied') throw e; }
    }
    const code = fresh(); await C.shares.set(code, d); return code;
  };
  const receive = async (code) => {
    try {
      online();
      const mine = Object.values(D.programs).find((p) => p.share === code), d = mine ? null : await C.shares.get(code);
      const p = mine || L.fromShare(d, Date.now());
      if (!p) throw { code: 'unknown-code' };
      const first = !Object.keys(D.programs).length;
      if (!mine) {
        for (const id of L.exosIn(p)) {
          const e = !D.exercises[id] && !byId[id] && L.fromExo((d.exos || {})[id]);
          if (e && e.id === id) S.put('exercises', e); else keep(id);
        }
        S.put('programs', p);
      }
      if (sheet.open) sheet.close();
      location.hash = first ? 'seance' : 'programme-' + p.id; render();
      if (mine) toast('Ce programme est déjà le tien.');
      else toast('Programme ajouté : ' + p.name, () => { S.del('programs', p.id); if (!first) location.hash = 'programmes'; render(); });
    } catch (e) { oops(shareError(e)); }
  };
  const teamSheet = (s) => {
    const mates = T.mates();
    openSheet(`<div class="row"><h2 class="grow">Séance en équipe</h2><button data-act="close">Fermer</button></div>
      ${mates.length ? `<p style="margin-top:10px">Avec ${esc(mates.map((m) => m.name).join(', '))}</p>` : ''}
      <p class="soft" style="margin-top:10px">Ton partenaire ouvre Encore Une, touche « Rejoindre la séance de quelqu’un » et tape ce code :</p>
      <p class="code">${esc(s.team.code)}</p>
      <button class="pri big" data-act="team-send">Envoyer l’invitation</button>
      <p class="soft sm" style="margin-top:14px">Vous avez les mêmes exercices et vous voyez vos séries en direct. Chacun garde les siennes dans son carnet, qui reste privé.</p>
      <button class="txt" data-act="team-quit" style="margin-top:8px">Continuer sans l’équipe</button>`);
  };

  const file = (name, text) => {
    if (N.on) return N.save(name, text).then(() => toast('Sauvegarde enregistrée.'), (e) => { if (e.code !== 'cancelled') toast('La sauvegarde a échoué.'); });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  // Suite d'une série : pause courte, drop sans repos, autre exercice du bi-set, ou repos. L'exercice fini, on enchaîne seul.
  const advance = (before, c, i, then) => {
    const to = then === 'rest' ? L.after(c.items, i) : { item: i }, next = to.item !== i ? to.item : null;
    const secs = then === 'pause' ? i.pause : then === 'rest' && to.item && !to.chain ? i.rest : 0;
    const moved = next && !to.chain && next !== L.partner(c.items, i);
    ui.rest = null;
    if (!to.item) L.mark(c, 'end', null, Date.now());
    else if (moved) seek(c, next, Date.now() + secs * 1000);
    else if (secs) count(c, then === 'pause' ? 'pause' : 'rest', to.item, secs);
    else L.mark(c, 'set', to.item, Date.now());
    ui.edit = null; ui.draft = null; if (!L.openSet(i)) ui.extra = null;
    ui.open = next ? next.id : i.id;
    S.put('sessions', c); render();
    if (!next) return;
    scrollTo(0, 0);
    const mate = L.partner(c.items, i);
    if (mate === next) return;
    toast((mate ? 'Bi-set' : exo(i.exId).name) + ' : terminé.', () => { ui.open = i.id; ui.rest = null; ui.draft = null; S.put('sessions', copy(before)); render(); });
  };
  const relabel = () => { const b = $('[data-act=validate]'); if (b && +b.dataset.k < 0) b.textContent = sayDraft(); };
  // Lit le code tapé dans la fenêtre ouverte, puis s'en sert.
  const withCode = async (b, use) => {
    const el = $('#t-code'), code = L.readCode(el.value);
    el.classList.toggle('bad', !code);
    if (!code) return;
    b.disabled = true; await use(code); b.disabled = false;
  };
  const acts = {
    'login': async (b) => {
      b.disabled = true;
      try { await C.signIn(); } catch (e) {
        b.disabled = false;
        if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'cancelled'].includes(e.code)) return;
        toast(e.code === 'auth/popup-blocked' ? 'Le navigateur a bloqué la fenêtre Google. Autorise-la puis réessaie.'
          : e.code === 'auth/network-request-failed' ? 'Pas de réseau : la première connexion en a besoin.' : 'Connexion impossible (' + e.code + ').');
      }
    },
    'account': () => openSheet(`<div class="row"><h2 class="grow">Mon compte</h2><button data-act="close">Fermer</button></div>
      <p style="margin-top:8px">${esc(me.email || me.displayName || '')}</p><p class="soft">${esc(syncText)}</p>
      <div class="stack" style="margin-top:16px"><h3>Application</h3><div id="maj" class="stack">${updLine()}</div>
      <h3>Sauvegarde</h3><p class="soft sm">Un fichier avec tous tes programmes et toutes tes séances. L'importer ajoute ce qui manque, sans rien effacer.</p>
      <div class="row"><button data-act="export">Exporter</button><label class="btn" style="color:var(--ink);font-size:16px">Importer<input type="file" id="import" accept=".json,application/json" hidden></label></div>
      <button class="txt" data-act="logout">Se déconnecter</button></div>`),
    'update-check': async () => { await checkUpdate(true); },
    'update-go': goUpdate,
    'export': () => file('encore-une-' + new Date().toLocaleDateString('sv') + '.json', JSON.stringify(S.backup(), null, 1)),
    'logout': (b) => {
      if (S.pending() && !b.dataset.sure) {
        b.dataset.sure = 1; b.textContent = 'Se déconnecter et perdre ces modifications';
        return toast('Des modifications ne sont pas encore envoyées. Attends le réseau pour les garder.');
      }
      S.forget(); try { localStorage.removeItem(UI); } catch { /* sans stockage */ }
      me = null; C.signOut().finally(() => location.replace(location.pathname));
    },
    'start': (b) => { const p = D.programs[b.dataset.p]; begin(p, p.days.find((d) => d.id === b.dataset.d)); },
    'start-free': () => begin(null, null),
    'invite': async (b) => {
      const s = L.active(D.sessions);
      if (s.team) return teamSheet(s);
      b.disabled = true;
      try {
        const code = await T.create(s), now = D.sessions[s.id];
        if (!now || now.status !== 'active') return T.quit(code);
        change('sessions', now, (c) => { c.team = { code, gone: {} }; }); teamSheet(D.sessions[s.id]);
      } catch (e) { b.disabled = false; toast(e.code === 'permission-denied' ? 'Les séances en équipe ne sont pas encore activées.' : teamError(e)); }
    },
    'team-send': async () => {
      const { code } = L.active(D.sessions).team;
      await send('Rejoins ma séance sur Encore Une avec le code ' + code + ' :', link('rejoindre-' + code), code);
    },
    'team-quit': () => {
      const s = L.active(D.sessions); sheet.close(); T.quit(s.team.code);
      change('sessions', s, (c) => { delete c.team; }); toast('Tu continues sans l’équipe.');
    },
    'join': () => { openSheet(`<div class="row"><h2 class="grow">Rejoindre une séance</h2><button data-act="close">Fermer</button></div>
      <label style="margin-top:14px">Code affiché sur le téléphone de ton partenaire<input id="t-code" class="code" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <p id="t-err" role="alert"></p>
      <button class="pri big" data-act="join-ok" style="margin-top:14px">Rejoindre</button>`); $('#t-code').focus(); },
    'join-ok': (b) => withCode(b, join),
    'open': (b) => {
      const s = L.active(D.sessions), c = copy(s), n = (c.log || []).length;
      ui.open = b.dataset.i; ui.edit = null; ui.extra = null; if (sheet.open) sheet.close();
      goTo(c, current(c)); if ((c.log || []).length > n) S.put('sessions', c);
      render(); scrollTo(0, 0);
    },
    'exos': () => { const s = L.active(D.sessions); openSheet(`<div class="row"><h2 class="grow">${esc(s.name)}</h2><button data-act="close">Fermer</button></div><div class="exolist">${exoList(s, current(s))}</div>`); },
    'extra': () => { const s = L.active(D.sessions); ui.extra = current(s).id; ui.rest = null; change('sessions', s, (c) => L.startSet(c, current(c), Date.now())); },
    'step': (b) => {
      const inp = $('#' + b.dataset.t), s = L.active(D.sessions), e = exo(current(s).exId);
      const inc = b.dataset.t === 'w' ? e.step || 2.5 : L.UNITS[L.unitOf(ui.draft)].inc;
      inp.value = fmt(Math.max(0, (L.parseNum(inp.value) || 0) + inc * +b.dataset.s));
      inp.classList.remove('bad'); ui.draft.typed = true; ui.draft[b.dataset.t] = inp.value; saveUi(); relabel();
    },
    'validate': (b) => {
      const wi = $('#w'), ri = $('#r'), typed = wi ? wi.value : ui.draft.w;
      const w = typed.trim() === '' ? 0 : L.parseNum(typed), r = L.parseNum(ri.value);
      const okR = r != null && r > 0;
      if (wi) wi.classList.toggle('bad', w == null); ri.classList.toggle('bad', !okR);
      const need = `Indique un nombre de ${L.UNITS[L.unitOf(ui.draft)].name.toLowerCase()}, par exemple 8 ou 8,5.`;
      if (w == null || !okR) return toast(w == null ? 'Le poids doit être un nombre, par exemple 62,5.' : need);
      const k = +b.dataset.k, s = L.active(D.sessions), it = current(s);
      if (document.activeElement) document.activeElement.blur();
      if (k >= 0) {
        const t = it.sets[k], minis = [...document.querySelectorAll('.minis input')].map((el) => {
          const v = el.value.trim() === '' ? 0 : L.parseNum(el.value);
          el.classList.toggle('bad', v == null); return v;
        });
        if (minis.includes(null)) return toast(need);
        ui.edit = null; ui.draft = null; ui.open = it.id;
        if (t.k === 'mini' && t.parts) return editLive((i) => L.fixMini(i, k, w, [r, ...minis.filter(Boolean)]));
        return editLive((i) => { const t = i.sets[k]; if (t.r !== r && t.parts) { if (t.open) t.parts = [r]; else delete t.parts; } Object.assign(t, { w, r }); });
      }
      unlock();
      const c = copy(s), i = c.items.find((x) => x.id === it.id);
      L.setLater(c.items, i, false);
      advance(s, c, i, L.record(i, { w, r, m: machine(it) }, Date.now()));
    },
    'set-stop': () => {
      const s = L.active(D.sessions), c = copy(s), i = c.items.find((x) => x.id === current(s).id);
      L.closeSet(i); advance(s, c, i, 'rest');
    },
    'set-edit': (b) => { ui.edit = { i: current(L.active(D.sessions)).id, k: +b.dataset.k }; render(); },
    'set-cancel': () => { ui.edit = null; render(); },
    'set-del': (b) => {
      const s = L.active(D.sessions); ui.edit = null; ui.draft = null; ui.open = current(s).id;
      editLive((i) => i.sets.splice(+b.dataset.k, 1)); toast('Série supprimée.', restore('sessions', s));
    },
    'past': () => {
      const s = L.active(D.sessions), x = current(s).exId;
      openSheet(`<div class="row"><h2 class="grow">${esc(exo(x).name)}</h2><button data-act="close">Fermer</button></div>
        <div class="list">${L.history(D.sessions, x, s).map((h) => `<div><div class="grow"><b>${day(h.at)}</b> <span class="soft sm">${esc([h.name, h.s.place].filter(Boolean).join(', '))}</span>
          ${byMachine(h.sets)}</div></div>`).join('')}</div>`);
    },
    // Passe à la suite sans rien perdre ; le repos encore dû est gardé.
    'later': () => {
      const s = L.active(D.sessions), it = current(s), next = L.nextItem(s.items, it.id);
      if (!next) return;
      const show = (id, fn) => { ui.open = id; ui.edit = null; ui.draft = null; ui.extra = null; change('sessions', L.active(D.sessions), fn); scrollTo(0, 0); };
      const flag = (c, on) => { const i = c.items.find((x) => x.id === it.id); if (i) L.setLater(c.items, i, on); };
      const was = ui.rest, log = s.log || [];
      show(next.id, (c) => {
        flag(c, true);
        // On cherche l'autre machine. Un échauffement interrompu n'est pas un repos dû.
        seek(c, c.items.find((x) => x.id === next.id), was && was.warm ? 0 : undefined);
      });
      const seen = (L.active(D.sessions).log || []).length;
      toast((L.partner(s.items, it) ? 'Bi-set' : exo(it.exId).name) + ' : reporté.', () => {
        const now = L.active(D.sessions);
        if (!now || now.id !== s.id) return;
        // Rien fait entre-temps : le chrono reprend comme si de rien n'était.
        const same = (now.log || []).length === seen;
        if (same) ui.rest = was;
        show(it.id, (c) => { flag(c, false); if (same) c.log = copy(log); else goTo(c, c.items.find((x) => x.id === it.id)); });
      });
    },
    'place': () => {
      const s = L.active(D.sessions);
      askName('Où es-tu ?', { label: 'Autre lieu', hint: 'Par exemple : Basic-Fit', now: s.place, lists: [['', L.placesIn(D.sessions)]], none: 'Ne pas préciser' },
        (v) => keepDraft(() => change('sessions', L.active(D.sessions), (c) => L.setPlace(c, v))));
    },
    // Sur une série qu'on corrige, le choix ne vaut que pour elle.
    'machine': () => {
      const s = L.active(D.sessions), it = current(s), k = ui.edit && ui.edit.i === it.id && it.sets[ui.edit.k] ? ui.edit.k : -1;
      const was = k < 0 ? machine(it) : it.sets[k].m || '', { mine, others } = L.machinesIn(D.sessions, s, k < 0 ? it.exId : it.sets[k].x);
      askName('Quelle machine ?', { label: 'Autre machine', hint: 'Par exemple : poulie du fond', now: was, none: 'Ne pas préciser',
        say: 'Chaque machine garde ses propres poids. Elle te sera proposée d’office la prochaine fois.',
        lists: [['', mine], [mine.length ? 'Utilisées pour d’autres exercices' : '', others]] }, (v) => {
        ui.open = it.id;
        keepDraft(() => editLive((i) => { if (k < 0) L.setMachine(i, v, was); else if (v) i.sets[k].m = v; else delete i.sets[k].m; }));
        if (k < 0 && was && it.sets.length && !L.alike(was, v)) toast('Changé pour la suite. Touche une série pour corriger les précédentes.');
      });
    },
    'name-pick': (b) => { const f = onName; sheet.close(); f(b.dataset.n); },
    'name-ok': () => { const v = L.readName($('#n-name').value, nameKnown); if (!v) return $('#n-name').classList.add('bad'); const f = onName; sheet.close(); f(v); },
    'swap': () => {
      const s = L.active(D.sessions), it = current(s);
      pick('Remplacer ' + exo(it.exId).name, { first: [it.planned, ...it.alts].filter((x) => x !== it.exId), muscle: exo(it.planned).muscles[0], not: [it.exId] }, (x) => {
        ui.open = it.id; ui.edit = null; ui.draft = null;
        const to = (fn) => editLive((i) => { fn(i); L.touch(i, Date.now()); });
        editLive((i, c) => { L.swapTo(i, x, exo(x).unit); L.touch(i, Date.now()); seek(c, i); });
        toast('Remplacé par ' + exo(x).name + '.', () => { ui.draft = null; ui.open = it.id;
          to((i) => { for (const k of ['exId', 'unit', 'repMin', 'repMax', 'back', 'mini', 'orig']) if (it[k] === undefined) delete i[k]; else i[k] = copy(it[k]); }); });
      });
    },
    'item-open': (b) => { ui.item = ui.item === b.dataset.x ? null : b.dataset.x; render(); },
    'live-add': () => pick('Ajouter un exercice', {}, (x) => {
      const i = L.toSessionItem(newItem(x)); L.touch(i, Date.now()); ui.open = i.id; ui.edit = null;
      change('sessions', L.active(D.sessions), (c) => { c.items.push(i); goTo(c, i); });
    }),
    'live-del': () => { 
      const it = current(L.active(D.sessions)), k = L.active(D.sessions).items.indexOf(it);
      editLive((i, c) => { L.dropItem(c, i, Date.now()); ui.open = null; if (ui.rest && ui.rest.find) ui.rest = { ...ui.rest, s: '' }; goTo(c, current(c)); });
      toast('Exercice retiré de la séance.', () => { const s = L.active(D.sessions); if (s) change('sessions', s, (c) => L.backItem(c, it, k, Date.now())); });
    },
    'finish': () => {
      const s = L.active(D.sessions), t = L.stats(s), miss = s.items.filter((i) => !L.isFull(i)).length;
      openSheet(`<h2>Terminer la séance ?</h2><p style="margin:10px 0">${t.sets ? plural(t.sets, 'série') + ' notées.' : "Aucune série notée : la séance ne sera pas gardée."}
        ${t.sets && miss ? `Il reste des séries prévues sur ${plural(miss, 'exercice')}.` : ''}</p>
        ${t.sets ? `<label>Commentaire<textarea id="s-note" rows="2">${esc(s.note)}</textarea></label>` : ''}
        <div class="stack" style="margin-top:14px"><button class="pri big" data-act="finish-ok">Terminer</button>
        <div class="row"><button data-act="close" class="grow">Continuer la séance</button>${t.sets ? '<button class="txt" data-act="abandon">Supprimer la séance</button>' : ''}</div></div>`);
    },
    'finish-ok': () => {
      const s = L.active(D.sessions), note = $('#s-note'); sheet.close(); ui.rest = null; toastEl.hidden = true;
      if (!L.stats(s).sets) { if (s.team) T.quit(s.team.code); S.del('sessions', s.id); return render(); }
      change('sessions', s, (c) => { c.items.forEach(L.closeSet); c.status = 'done'; c.endedAt = c.endedAt || Date.now(); c.note = note.value.trim(); }, true);
      location.hash = 'seance-' + s.id;
    },
    'abandon': () => { const s = L.active(D.sessions); sheet.close(); ui.rest = null; if (s.team) T.quit(s.team.code); S.del('sessions', s.id); render(); toast('Séance supprimée.', restore('sessions', s)); },
    'reopen': (b) => {
      if (L.active(D.sessions)) return toast("Termine d'abord la séance en cours.");
      ui = { open: null, edit: null, draft: null, rest: null };
      change('sessions', D.sessions[b.dataset.s], (c) => { c.status = 'active'; delete c.team; }, true); location.hash = 'seance';
    },
    'sess-del': (b) => { const s = D.sessions[b.dataset.s]; S.del('sessions', s.id); location.hash = 'historique'; toast('Séance supprimée.', restore('sessions', s)); },
    'more': () => { ui.more = (ui.more || 60) + 60; render(); },

    'prog-new': () => openSheet(`<div class="row"><h2 class="grow">Quel rythme te convient ?</h2><button data-act="close">Fermer</button></div>
      ${TEMPLATES.map((t) => `<button class="pick" data-act="prog-tpl" data-t="${t.id}"><b>${esc(t.name)}</b><span>${esc(t.when)}</span></button>`).join('')}
      <button class="pick" data-act="prog-empty"><b>Composer le mien</b><span>Partir d'une page vide</span></button>
      <button class="pick" data-act="code"><b>J’ai un code</b><span>Recevoir le programme de quelqu’un</span></button>`),
    'code': () => { openSheet(`<div class="row"><h2 class="grow">Recevoir un programme</h2><button data-act="close">Fermer</button></div>
      <label style="margin-top:14px">Code du programme<input id="t-code" class="code" maxlength="9" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <p id="t-err" role="alert"></p>
      <button class="pri big" data-act="code-ok" style="margin-top:14px">Ajouter à mes programmes</button>`); $('#t-code').focus(); },
    'code-ok': (b) => withCode(b, receive),
    'share': async (b) => {
      const p = prog();
      if (!L.exosIn(p).length) return toast('Ajoute d’abord un exercice à ce programme.');
      b.disabled = true;
      try {
        const code = await publish(p), now = D.programs[p.id];
        if (!now) return C.shares.del(code).catch(() => {});
        if (now.share !== code) change('programs', now, (c) => { c.share = code; });
        openSheet(`<div class="row"><h2 class="grow">Partager ce programme</h2><button data-act="close">Fermer</button></div>
          <p class="soft" style="margin-top:10px">Dans Encore Une, l’autre personne ouvre « Programmes », touche « Nouveau programme », puis « J’ai un code » :</p>
          <p class="code">${esc(code)}</p>
          <button class="pri big" data-act="share-send" data-p="${esc(p.id)}">Envoyer le code</button>
          <p class="soft sm" style="margin-top:14px">Elle reçoit sa propre copie, avec tes commentaires. Tes séances et tes charges restent privées. Si tu changes le programme, touche à nouveau « Partager » pour mettre le code à jour.</p>
          <button class="txt" data-act="share-stop" data-p="${esc(p.id)}" style="margin-top:8px">Désactiver ce code</button>`);
      } catch (e) { toast(shareError(e)); } finally { b.disabled = false; }
    },
    'share-send': (b) => { const { name, share } = D.programs[b.dataset.p]; return send(`Voici mon programme « ${name} » sur Encore Une, code ${share} :`, link('partage-' + share), share); },
    'share-stop': async (b) => {
      const p = D.programs[b.dataset.p]; b.disabled = true;
      try { online(); await C.shares.del(p.share); } catch (e) { b.disabled = false; sheet.close(); return toast(shareError(e)); }
      sheet.close(); change('programs', D.programs[p.id], (c) => { delete c.share; }); toast('Ce code ne marche plus.');
    },
    'prog-tpl': (b) => {
      const p = L.fromTemplate(TEMPLATES.find((t) => t.id === b.dataset.t), Date.now());
      for (const d of p.days) for (const i of d.items) { keep(i.exId); i.alts.forEach(keep); }
      const first = !Object.keys(D.programs).length;
      S.put('programs', p); sheet.close();
      if (first) { location.hash = 'seance'; render(); toast('Ton programme est prêt.'); } else location.hash = 'programme-' + p.id;
    },
    'prog-empty': () => { const p = L.newProgram('Mon programme', Date.now()); S.put('programs', p); sheet.close(); location.hash = 'programme-' + p.id; },
    'prog-copy': (b) => {
      const p = copy(D.programs[b.dataset.p]);
      Object.assign(p, { id: L.uid(), name: p.name + ' (copie)', order: Date.now() }); delete p.share;
      for (const d of p.days) { d.id = L.uid(); for (const i of d.items) i.id = L.uid(); }
      S.put('programs', p); location.hash = 'programme-' + p.id;
    },
    'prog-del': () => { const p = prog(); if (p.share) C.shares.del(p.share).catch(() => {}); S.del('programs', p.id); location.hash = 'programmes'; toast('Programme supprimé.', restore('programs', p)); },
    'day-add': () => change('programs', prog(), (p) => p.days.push({ id: L.uid(), name: 'Séance ' + String.fromCharCode(65 + p.days.length % 26), items: [] })),
    'day-up': (b) => { const { d } = at(b); change('programs', prog(), (p) => swap(p.days, d, d - 1)); },
    'day-del': (b) => { const p = prog(), { d } = at(b); change('programs', p, (c) => c.days.splice(d, 1)); toast('Séance supprimée du programme.', restore('programs', p)); },
    'item-add': (b) => { const { d } = at(b); pick('Ajouter un exercice', {}, (x) => { const i = newItem(x); ui.item = i.id; change('programs', prog(), (p) => p.days[d].items.push(i)); }); },
    'item-up': (b) => { const { d, i } = at(b); change('programs', prog(), (p) => L.move(p.days[d].items, i, -1)); },
    'item-down': (b) => { const { d, i } = at(b); change('programs', prog(), (p) => L.move(p.days[d].items, i, 1)); },
    'item-del': (b) => { const p = prog(), { d, i } = at(b); change('programs', p, (c) => { const list = c.days[d].items; L.unpair(list, list[i]); list.splice(i, 1); }); toast('Exercice retiré.', restore('programs', p)); },
    'item-change': (b) => { const { d, i } = at(b); pick("Changer d'exercice", {}, (x) => change('programs', prog(), (p) => { const t = p.days[d].items[i]; t.exId = x; L.setUnit(t, exo(x).unit); t.alts = t.alts.filter((a) => a !== x); })); },
    'alt-add': (b) => {
      const { d, i } = at(b), t = prog().days[d].items[i];
      pick('Ajouter un remplacement', { muscle: exo(t.exId).muscles[0], not: [t.exId, ...t.alts] }, (x) => change('programs', prog(), (p) => p.days[d].items[i].alts.push(x)));
    },
    'alt-del': (b) => { const { d, i } = at(b); change('programs', prog(), (p) => p.days[d].items[i].alts.splice(+b.dataset.k, 1)); },

    'exo-edit': (b) => {
      const e = exo(b.dataset.x); sel = [...e.muscles];
      openSheet(`<h2>Modifier l'exercice</h2><div class="stack" style="margin-top:12px"><label>Nom<input id="e-name" value="${esc(e.name)}"></label>
        <label>Pas des boutons + et −, en kg<select id="e-step">${[0.5, 1, 1.25, 2, 2.5, 5, 10].map((n) => `<option value="${n}" ${n === e.step ? 'selected' : ''}>${fmt(n)}</option>`).join('')}</select></label>
        <div><span class="soft sm">Muscles travaillés</span>${chips()}</div>
        <div class="row"><button class="pri" data-act="exo-save" data-x="${esc(e.id)}">Enregistrer</button><button data-act="close">Annuler</button></div></div>`);
    },
    'exo-save': (b) => {
      const name = $('#e-name').value.trim(); if (!name) return $('#e-name').classList.add('bad');
      change('exercises', exo(b.dataset.x), (e) => Object.assign(e, { name, muscles: [...sel], step: +$('#e-step').value }), true); sheet.close(); render();
    },
    'chip': (b) => { const m = b.dataset.m; sel = sel.includes(m) ? sel.filter((x) => x !== m) : [...sel, m]; b.setAttribute('aria-pressed', sel.includes(m)); },
    'pick': (b) => { const f = onPick; sheet.close(); f(keep(b.dataset.x)); },
    'create': () => { const e = { id: L.uid(), name: $('#q').value.trim(), muscles: [...sel], step: 2.5 }; S.put('exercises', e); const f = onPick; sheet.close(); f(e.id); },
    'close': () => sheet.close(),
    'undo': () => { toastEl.hidden = true; if (undoFn) undoFn(); },
    'rest-add': () => { const r = ui.rest; r.end = Math.max(r.end, Date.now()) + 30000; r.total = Math.max(r.total, (r.end - Date.now()) / 1000); r.rung = false; saveUi();
      change('sessions', L.active(D.sessions), (c) => { const p = (c.log || [])[(c.log || []).length - 1]; if (p && p.until) p.until = r.end; }, true); tick(); },
    // « J'y suis », « Passer » ou « Je commence » : passe à l'étape suivante.
    'rest-stop': () => {
      const r = ui.rest, now = Date.now(); unlock();
      change('sessions', L.active(D.sessions), (c) => {
        const i = current(c), warm = L.isNew(c.items, i) && L.warmOf(i);
        if (r.find && warm) return count(c, 'warm', i, warm);
        if (r.find && r.left > now) return count(c, 'rest', i, (r.left - now) / 1000, r.left);
        ui.rest = null; L.startSet(c, i, now);
      }, true);
      saveUi(); if (r.find) render(); tick();
    },
  };
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) acts[b.dataset.act](b); });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

  const LIMITS = { sets: [1, 20], backs: [1, 19], repMin: [1, 100], repMax: [1, 100], mini: [1, 100], rest: [0, 900], warm: [0, 900], pause: [5, 120], pct: [5, 60], dropn: [0, 5], dropeach: [0, 1] };
  const setField = (o, path, v) => { const ks = path.split('.'), k = ks.pop(); ks.reduce((x, y) => x[y], o)[k] = v; };
  // Ces choix changent les réglages affichés.
  const amrap = (o, v) => { if (v) o.amrap = true; else delete o.amrap; };
  const SHAPE = {
    amrap, 'back.amrap': (i, v) => amrap(i.back, v),
    // Dans un bi-set, le nombre de séries et le repos restent ceux des deux exercices.
    unit: (i, v) => { L.setUnit(i, v); learnUnit(i.exId, v); },
    type: (i, v, items) => { const { sets, rest } = i; L.setType(i, v); if (L.partner(items, i)) { Object.assign(i, { sets, rest }); L.even(items, i); } },
    duo: (i, v, items) => { if (v) L.pair(items, i, items.find((x) => x.id === v)); else L.unpair(items, i); },
    dropn: (i, v) => { if (v) i.drop = { pct: 20, each: false, ...i.drop, n: v }; else delete i.drop; },
  };
  // Remet à jour les résumés d'une séance sans toucher au champ en cours de frappe.
  const sums = (el, d) => {
    const day = prog().days[d];
    for (const box of el.closest('.day').querySelectorAll('.item')) $('.sum', box).textContent = sum(day, day.items[+box.dataset.i]);
    for (const tag of el.closest('.day').querySelectorAll('.duo-tag')) tag.textContent = duoTag(day.items[+$('.item', tag.parentElement).dataset.i]);
  };
  document.addEventListener('input', (e) => {
    const el = e.target, f = el.dataset.f;
    if (f === 'q') return found();
    if (f === 'draft') { ui.draft.typed = true; ui.draft[el.id] = el.value; el.classList.remove('bad'); relabel(); return saveUi(); }
    if (f === 'unit') {
      const w = ui.draft.w, it = current(L.active(D.sessions));
      ui.draft = null; ui.open = it.id; learnUnit(it.exId, el.value);
      editLive((i) => { L.setUnit(i, el.value); L.touch(i, Date.now()); });
      if (w) { $('#w').value = ui.draft.w = w; relabel(); saveUi(); }
      return;
    }
    if (!f || !prog()) return;
    const k = f[0], name = f.slice(2), { d, i } = at(el), field = name.split('.').pop();
    const lim = /^(rep|mini)/.test(field) && L.unitOf(prog().days[d].items[i]) ? [1, 9999] : LIMITS[field];
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (lim) {
      v = L.parseNum(v);
      const ok = Number.isInteger(v) && v >= lim[0] && v <= lim[1];
      el.classList.toggle('bad', !ok); if (!ok) return;
    }
    if (name === 'duo' && v === '+') {
      render(); // remet le choix précédent si la fenêtre est fermée sans rien choisir
      return pick('Enchaîner avec', {}, (x) => change('programs', prog(), (p) => { const list = p.days[d].items; L.pair(list, list[i], newItem(x)); }));
    }
    if (SHAPE[name]) return change('programs', prog(), (p) => { const list = p.days[d].items; SHAPE[name](list[i], v, list); });
    change('programs', prog(), (p) => {
      const o = k === 'p' ? p : k === 'd' ? p.days[d] : p.days[d].items[i];
      if (name === 'backs') o.sets = v + 1; else if (name === 'dropeach') o.drop.each = !!v; else setField(o, name, v);
      if (k === 'i') L.even(p.days[d].items, o);
    }, true);
    if (k === 'i') sums(el, d);
  });
  // En quittant un champ : une valeur refusée reprend l'ancienne, et min ≤ max.
  document.addEventListener('change', async (e) => {
    if (e.target.id === 'import' && e.target.files[0]) {
      try { const n = S.load(JSON.parse(await e.target.files[0].text())); sheet.close(); render(); toast(n ? plural(n, 'élément') + ' importés.' : 'Tout était déjà là.'); }
      catch { toast("Ce fichier n'est pas une sauvegarde d’Encore Une."); }
      return;
    }
    const el = e.target, name = (el.dataset.f || '').slice(2);
    if (el.tagName !== 'INPUT' || !/^(sets|backs|mini|(back\.)?rep(Min|Max))$/.test(name) || !prog()) return;
    const { d, i } = at(el), path = name.startsWith('back.') ? 'back' : null, side = (it) => (path ? it.back : it);
    const t = side(prog().days[d].items[i]);
    if (t.repMin > t.repMax) change('programs', prog(), (p) => { const x = side(p.days[d].items[i]); if (name.endsWith('repMin')) x.repMax = x.repMin; else x.repMin = x.repMax; }, true);
    const it = prog().days[d].items[i], box = el.closest('.item');
    for (const inp of box.querySelectorAll('input[data-f][inputmode]')) {
      const f = inp.dataset.f.slice(2);
      inp.value = f === 'backs' ? it.sets - 1 : f.split('.').reduce((o, k) => o[k], it); inp.classList.remove('bad');
    }
    sums(el, d);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 't-code') return $('[data-act=join-ok],[data-act=code-ok]').click();
    if (e.key === 'Enter' && e.target.id === 'n-name') return $('[data-act=name-ok]').click();
    if (e.key !== 'Enter' || e.target.dataset.f !== 'draft') return;
    e.preventDefault(); if (e.target.id === 'w') { $('#r').focus(); $('#r').select(); } else $('[data-act=validate]').click();
  });
  main.addEventListener('focusin', (e) => { if (e.target.dataset.f === 'draft') e.target.select(); });
  addEventListener('hashchange', render);

  const status = ({ state, pending, durable }) => {
    const el = $('#sync'), calm = state === 'ok' || state === 'loading';
    const n = pending ? plural(pending, 'modification') + ' à envoyer' : '';
    syncText = state === 'refused' ? 'Synchro refusée' + (n ? ', ' + n : '')
      : state === 'offline' ? 'Hors ligne' + (n ? ', ' + n : '') + (durable ? '' : ', garde la page ouverte')
        : state === 'loading' ? 'Connexion…' : n ? 'Envoi…' : 'Synchronisé';
    el.textContent = calm ? '' : state === 'refused' ? 'Synchro refusée' : 'Hors ligne'; el.dataset.state = syncText;
    $('#account').setAttribute('aria-label', 'Mon compte, ' + syncText);
  };
  C.watch((user) => {
    known = true;
    if (me) { if (!user || user.uid !== me.uid) location.reload(); return; }
    if (user) {
      me = user; $('#who').textContent = (user.displayName || user.email || '?')[0].toUpperCase(); UI = 'muscu.ui.' + user.uid;
      try { Object.assign(ui, JSON.parse(localStorage.getItem(UI))); } catch { /* sans stockage */ }
      T.init({ uid: user.uid, name: (user.displayName || '').trim().split(/\s+/)[0].slice(0, 30) || 'Partenaire', exo, known: (id) => D.exercises[id] || byId[id],
        busy: typing, change: remote,
        joined: (names) => toast(names.join(', ') + (names.length > 1 ? ' ont' : ' a') + ' rejoint la séance.'),
        news: (n) => toast(n.unit ? `${exo(n.unit).name} : compté en ${L.UNITS[n.to].name.toLowerCase()} pour l’équipe.` : n.to ? `${exo(n.from).name} : remplacé par ${exo(n.to).name}.` : n.on ? `Ajouté pour l’équipe : ${exo(n.on).name}.` : `Retiré pour l’équipe : ${exo(n.off).name}.`) });
      S.init({ key: 'muscu.v1.' + user.uid, connect: () => C.open(user.uid), change: remote, status });
    }
    render();
  });
  render(); N.ready();
  N.onBack(() => {
    if (sheet.open) sheet.close(); else if (me && route() !== 'seance') location.hash = 'seance'; else return false;
    return true;
  });
  // Android garde l'appli ouverte des jours : on cherche aussi une mise à jour à chaque retour.
  checkUpdate();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  // Demande au navigateur de ne pas purger la copie locale, et garde l'appli hors ligne.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if (!N.on && 'serviceWorker' in navigator) {
    // Une nouvelle version prend la place d'une ancienne : la page ouverte est à recharger.
    if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => { upd = {}; showUpdate(); });
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}
