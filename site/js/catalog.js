// Exercices proposés à la recherche. Un exercice n'est enregistré dans les
// données qu'une fois choisi. Ne pas renommer une entrée : son id vient du nom.
(function (root) {
  const MUSCLES = ['Pectoraux', 'Dos', 'Trapèzes', 'Épaules', 'Biceps', 'Triceps', 'Avant-bras',
    'Abdominaux', 'Lombaires', 'Quadriceps', 'Ischios', 'Fessiers', 'Adducteurs', 'Mollets'];
  const P = 'Pectoraux', D = 'Dos', T = 'Trapèzes', E = 'Épaules', B = 'Biceps', R = 'Triceps',
    V = 'Avant-bras', A = 'Abdominaux', L = 'Lombaires', Q = 'Quadriceps', I = 'Ischios',
    F = 'Fessiers', U = 'Adducteurs', M = 'Mollets';
  const LIST = [
    ['Développé couché barre', P, R, E], ['Développé couché haltères', P, R, E],
    ['Développé incliné barre', P, E, R], ['Développé incliné haltères', P, E, R],
    ['Développé décliné', P, R], ['Développé couché machine', P, R, E], ['Développé couché Smith', P, R, E],
    ['Écarté couché haltères', P], ['Écarté à la poulie', P], ['Pec deck', P],
    ['Dips', P, R, E], ['Pompes', P, R, E],
    ['Tractions pronation', D, B], ['Tractions supination', D, B], ['Tirage vertical', D, B],
    ['Tirage vertical prise serrée', D, B], ['Tirage horizontal poulie', D, B], ['Rowing barre', D, B, L],
    ['Rowing haltère', D, B], ['Rowing machine', D, B], ['Rowing T-bar', D, B], ['Pull-over poulie', D],
    ['Soulevé de terre', D, L, F, I], ['Extension lombaire', L, F, I],
    ['Shrugs barre', T], ['Shrugs haltères', T],
    ['Développé militaire barre', E, R], ['Développé épaules haltères', E, R], ['Développé épaules machine', E, R],
    ['Élévations latérales haltères', E], ['Élévations latérales poulie', E], ['Élévations latérales machine', E],
    ['Oiseau haltères', E, D], ['Oiseau machine', E, D], ['Face pull', E, T], ['Rowing menton', E, T],
    ['Curl barre', B], ['Curl haltères', B], ['Curl incliné', B], ['Curl marteau', B, V], ['Curl pupitre', B],
    ['Curl poulie', B], ['Curl machine', B], ['Curl poignets', V], ['Farmers walk', V, T, A],
    ['Extension triceps poulie', R], ['Extension triceps corde', R], ['Extension triceps nuque', R],
    ['Barre au front', R], ['Développé couché prise serrée', R, P], ['Kickback triceps', R],
    ['Squat barre', Q, F, L], ['Squat avant', Q, F], ['Squat Smith', Q, F], ['Hack squat', Q, F],
    ['Squat gobelet', Q, F], ['Presse à cuisses', Q, F], ['Leg extension', Q], ['Fentes haltères', Q, F],
    ['Squat bulgare', Q, F], ['Soulevé de terre roumain', I, F, L], ['Leg curl allongé', I], ['Leg curl assis', I],
    ['Hip thrust', F, I], ['Machine abducteurs', F], ['Machine adducteurs', U],
    ['Mollets debout', M], ['Mollets assis', M], ['Mollets à la presse', M],
    ['Crunch', A], ['Crunch poulie', A], ['Relevé de jambes', A], ['Gainage', A], ['Gainage lesté', A], ['Roue abdominale', A],
  ];
  const slug = (s) => 'c-' + s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  // Ceux qui ne se comptent pas en reps : m = mètres, s = secondes (UNITS dans logic.js).
  const UNIT = { 'Farmers walk': 'm', 'Gainage': 's', 'Gainage lesté': 's' };
  const CATALOG = LIST.map(([name, ...muscles]) => ({ id: slug(name), name, muscles, step: 2.5, ...(UNIT[name] && { unit: UNIT[name] }) }));

  // Programmes prêts à l'emploi : [exercice, séries, reps min, reps max, repos (s), remplacements].
  const T1 = ['Presse à cuisses', 3, 8, 12, 120, ['Hack squat', 'Squat gobelet']],
    T2 = ['Développé couché machine', 3, 8, 12, 120, ['Développé couché haltères', 'Pompes']],
    T3 = ['Tirage vertical', 3, 8, 12, 120, ['Tirage vertical prise serrée', 'Tractions pronation']],
    T4 = ['Leg curl assis', 3, 10, 15, 90, ['Leg curl allongé', 'Soulevé de terre roumain']],
    T5 = ['Rowing machine', 3, 8, 12, 120, ['Tirage horizontal poulie', 'Rowing haltère']],
    T6 = ['Développé épaules machine', 3, 8, 12, 120, ['Développé épaules haltères']],
    T7 = ['Élévations latérales haltères', 3, 12, 15, 60, ['Élévations latérales poulie', 'Élévations latérales machine']],
    T8 = ['Curl haltères', 3, 10, 12, 60, ['Curl poulie', 'Curl machine']],
    T9 = ['Extension triceps corde', 3, 10, 12, 60, ['Extension triceps poulie']],
    T10 = ['Leg extension', 3, 10, 15, 90, ['Fentes haltères']],
    T11 = ['Mollets debout', 3, 10, 15, 60, ['Mollets assis', 'Mollets à la presse']],
    T12 = ['Crunch poulie', 3, 10, 15, 60, ['Crunch', 'Relevé de jambes']],
    T13 = ['Développé incliné haltères', 3, 8, 12, 120, ['Développé incliné barre']],
    T14 = ['Hip thrust', 3, 8, 12, 120, ['Soulevé de terre roumain']],
    T15 = ['Oiseau machine', 3, 12, 15, 60, ['Oiseau haltères', 'Face pull']];
  const TEMPLATES = [
    { id: 'full', name: 'Corps entier', when: '1 à 3 fois par semaine', days: [
      ['Corps entier A', [T1, T2, T3, T4, T7, T12]], ['Corps entier B', [T14, T13, T5, T10, T8, T9]]] },
    { id: 'half', name: 'Haut et bas du corps', when: '2 à 4 fois par semaine', days: [
      ['Haut du corps', [T2, T3, T6, T5, T8, T9]], ['Bas du corps', [T1, T4, T14, T10, T11, T12]]] },
    { id: 'ppl', name: 'Pousser, tirer, jambes', when: '3 à 6 fois par semaine', days: [
      ['Pousser', [T2, T13, T6, T7, T9]], ['Tirer', [T3, T5, T15, T8]], ['Jambes', [T1, T4, T10, T14, T11]]] },
  ].map((t) => ({ ...t, days: t.days.map(([name, items]) => ({ name, items: items.map(([ex, sets, repMin, repMax, rest, alts]) =>
    ({ exId: slug(ex), sets, repMin, repMax, rest, note: '', alts: alts.map(slug) })) })) }));

  const api = { MUSCLES, CATALOG, TEMPLATES };
  if (typeof module !== 'undefined') module.exports = api; else root.GymCatalog = api;
})(this);
