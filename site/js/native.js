// Pont vers l'appli Android (android/…/CompanionPlugin.java). Sur le site, tout est sans effet.
(function (root) {
  const cap = root.Capacitor;
  const on = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const P = on ? cap.Plugins : {};
  const RELEASES = 'https://api.github.com/repos/borisdavid/gym-app/releases/latest';
  const SITE = 'https://borisdavid.github.io/gym-app/';
  const call = (name, args) => { if (on) P.Companion[name](args || {}).catch(() => {}); };
  let rest = '', awake = null;

  // Appelé à chaque instant : n'agit que si quelque chose a changé.
  // want : { end, title, text } pendant un repos, sinon null.
  const follow = (live, want) => {
    if (!on) return;
    if (live !== awake) { awake = live; call('awake', { on: live }); }
    if (want && rest && want.end <= Date.now()) return; // l'alerte de fin reste affichée
    const key = want ? JSON.stringify(want) : '';
    if (key === rest) return;
    rest = key;
    if (want) call('rest', want); else call('stopRest');
  };
  const signIn = async (clientId) => (await P.Companion.signIn({ clientId })).idToken;
  const signOut = () => (on ? P.Companion.signOut().catch(() => {}) : Promise.resolve());
  const save = (name, text) => P.Companion.save({ name, text });

  // Ce qu'il y a de plus récent que cette appli : un APK { apk, url }, des écrans { web, url }, ou rien.
  // Les écrans du site s'appliquent sur place ; ils attendent l'APK quand ils en demandent un plus récent.
  const update = async () => {
    const mine = +(await P.App.getInfo()).build;
    const last = +(/^android-(\d+)$/.exec((await (await fetch(RELEASES)).json()).tag_name) || [])[1];
    if (!last) throw new Error('version inconnue');
    if (last > mine) return { apk: last, url: 'https://github.com/borisdavid/gym-app/releases/latest/download/encore-une.apk' };
    const site = await (await fetch(SITE + 'appli.json', { cache: 'no-store' })).json();
    const here = (await (await fetch('version.txt')).text()).trim();
    return site.apk <= mine && site.web !== here ? { web: site.web, url: SITE + 'appli-' + site.web + '.zip' } : null;
  };
  // Des écrans : la page se recharge. Un APK : Android demande confirmation par-dessus l'appli.
  const install = (u) => (u.apk ? P.Companion.updateApk({ url: u.url }) : P.Companion.updateWeb({ url: u.url, id: u.web }));
  const onBack = (fn) => { if (on) P.App.addListener('backButton', () => { if (!fn()) P.App.minimizeApp(); }); };

  root.GymNative = { on, follow, askNotifications: () => call('askNotifications'), signIn, signOut, save, update, install, ready: () => call('ready'), onBack };
})(this);
