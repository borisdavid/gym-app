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
    ['Curl poulie', B], ['Curl machine', B], ['Curl poignets', V],
    ['Extension triceps poulie', R], ['Extension triceps corde', R], ['Extension triceps nuque', R],
    ['Barre au front', R], ['Développé couché prise serrée', R, P], ['Kickback triceps', R],
    ['Squat barre', Q, F, L], ['Squat avant', Q, F], ['Squat Smith', Q, F], ['Hack squat', Q, F],
    ['Squat gobelet', Q, F], ['Presse à cuisses', Q, F], ['Leg extension', Q], ['Fentes haltères', Q, F],
    ['Squat bulgare', Q, F], ['Soulevé de terre roumain', I, F, L], ['Leg curl allongé', I], ['Leg curl assis', I],
    ['Hip thrust', F, I], ['Machine abducteurs', F], ['Machine adducteurs', U],
    ['Mollets debout', M], ['Mollets assis', M], ['Mollets à la presse', M],
    ['Crunch', A], ['Crunch poulie', A], ['Relevé de jambes', A], ['Gainage lesté', A], ['Roue abdominale', A],
  ];
  const slug = (s) => 'c-' + s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const CATALOG = LIST.map(([name, ...muscles]) => ({ id: slug(name), name, muscles, step: 2.5 }));
  const api = { MUSCLES, CATALOG };
  if (typeof module !== 'undefined') module.exports = api; else root.GymCatalog = api;
})(this);
