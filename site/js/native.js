// Pont vers l'appli Android (android/…/CompanionPlugin.java). Sur le site, tout est sans effet.
(function (root) {
  const cap = root.Capacitor;
  const on = !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  const P = on ? cap.Plugins : {};
  const RELEASES = 'https://api.github.com/repos/borisdavid/gym-app/releases/latest';
  const call = (name, args) => { if (on) P.Companion[name](args || {}).catch(() => {}); };
  let rest = '', awake = false;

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

  // Lien de téléchargement si une version plus récente existe, sinon null.
  const update = async () => {
    if (!on) return null;
    try {
      const mine = +(await P.App.getInfo()).build;
      const r = await (await fetch(RELEASES)).json();
      const last = +(/^android-(\d+)$/.exec(r.tag_name) || [])[1];
      return last > mine ? 'https://github.com/borisdavid/gym-app/releases/latest/download/encore-une.apk' : null;
    } catch { return null; }
  };
  const onBack = (fn) => { if (on) P.App.addListener('backButton', () => { if (!fn()) P.App.minimizeApp(); }); };

  root.GymNative = { on, follow, askNotifications: () => call('askNotifications'), signIn, signOut, save, update, onBack };
})(this);
