// Compte Google et base Firestore. Tout ce qui dépend de Firebase est ici.
(function (root) {
  const test = root.__GYM_EMULATOR; // défini seulement par test/e2e.js
  const config = test ? { apiKey: 'test', projectId: 'demo-gym', authDomain: 'localhost' } : root.GymConfig;
  let auth = null, store = null;
  if (config) {
    firebase.initializeApp(config);
    auth = firebase.auth(); store = firebase.firestore();
    if (test) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); store.useEmulator('127.0.0.1', 8080); }
  }
  const watch = (cb) => (auth ? auth.onAuthStateChanged(cb) : setTimeout(cb, 0, null));
  const signIn = async () => {
    // Google refuse sa fenêtre web dans une appli : Android fournit le compte.
    if (GymNative.on) return auth.signInWithCredential(firebase.auth.GoogleAuthProvider.credential(await GymNative.signIn(config.webClientId)));
    const p = new firebase.auth.GoogleAuthProvider();
    p.setCustomParameters({ prompt: 'select_account' });
    return auth.signInWithPopup(p);
  };
  // La base vue par store.js : seulement le carnet de cette personne.
  const open = (uid) => ({
    doc: (path) => store.doc('users/' + uid + '/' + path),
    collection: (name) => store.collection('users/' + uid + '/' + name),
  });
  // Séances en équipe : un document partagé par code d'invitation.
  const teams = {
    doc: (code) => store.doc('teams/' + code),
    transaction: (fn) => store.runTransaction(fn),
    now: () => firebase.firestore.FieldValue.serverTimestamp(),
    gone: () => firebase.firestore.FieldValue.delete(),
  };
  root.GymCloud = { teams, ready: !!config, watch, signIn, signOut: () => GymNative.signOut().then(() => auth.signOut()), open };
})(this);
