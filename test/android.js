// Essai de l'APK de test sur un émulateur Android (lancé par .github/workflows/apk.yml).
const { execSync } = require('node:child_process');
const fs = require('node:fs'), assert = require('node:assert/strict');
const APP = 'io.github.borisdavid.encoreune';
const adb = (c) => execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 1e8 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('shots', { recursive: true });
const shot = (n) => fs.writeFileSync(`shots/${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 1e8 }));
const until = async (what, f, ms = 40000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) { try { const v = await f(); if (v) return v; } catch { /* pas encore */ } }
  shot('echec'); throw new Error('Attendu en vain : ' + what);
};

(async () => {
  adb('shell settings put global hide_error_dialogs 1');
  adb('install -r android/app/build/outputs/apk/debug/app-debug.apk');
  adb(`shell pm grant ${APP} android.permission.POST_NOTIFICATIONS`);
  adb(`shell am start -W -n ${APP}/.MainActivity`);
  const pid = await until('le processus', () => adb(`shell pidof ${APP}`).trim());
  let ws = null;
  const connect = async () => {
    const target = await until('la page', async () => {
      adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
      return (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page');
    });
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
    ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) wait[d.id](d); };
  };
  let id = 0; const wait = {};
  await connect();
  const js = (expression) => new Promise((r, no) => {
    wait[++id] = (d) => (d.result.exceptionDetails ? no(new Error(JSON.stringify(d.result.exceptionDetails))) : r(d.result.result.value));
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });

  await until("l'écran de connexion", () => js(`!!document.querySelector('[data-act=login]')`));
  assert.equal(await js('GymNative.on'), true);
  assert.equal(await js('Capacitor.Plugins.App.getInfo().then((i) => i.build)'), '1');
  console.log('marges système', await js(`getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')`));
  await sleep(1500); shot('1-connexion');
  // Le réseau de l'émulateur arrive parfois après l'appli
  const v = await until('la dernière version publiée', () => js('GymNative.versions()'), 60000).catch(async (e) => {
    for (const u of ['https://api.github.com/', 'https://borisdavid.github.io/gym-app/', 'https://www.gstatic.com/generate_204']) {
      console.log('DIAG', u, await js(`fetch('${u}', { mode: 'no-cors' }).then((r) => 'joint', (x) => String(x))`));
    }
    console.log('DIAG', adb('shell "ping -c1 -W3 8.8.8.8; ping -c1 -W3 api.github.com; true"').replace(/\n/g, ' | '));
    throw e;
  });
  assert.ok(v.mine === 1 && v.last > 1, 'dernière version publiée : ' + JSON.stringify(v));

  // Séance : écran allumé
  const kept = () => {
    const w = adb('shell dumpsys window windows').split(/Window #\d+ /).find((x) => x.includes(APP + '/') && x.includes('mAttrs'));
    return /KEEP_SCREEN_ON/.test(w.match(/ fl=.*/)[0]);
  };
  // Le débogage à distance garde lui-même l'écran allumé : on se débranche pour mesurer.
  const check = async (what, want) => {
    ws.close(); await until(what, () => kept() === want); await connect();
  };
  await check('écran libre hors séance', false);
  await js('Capacitor.Plugins.Companion.awake({ on: true })'); await check('écran gardé allumé', true);
  await js('Capacitor.Plugins.Companion.awake({ on: false })'); await check('écran libéré', false);

  // Repos : compte à rebours, puis alerte alors que l'écran est verrouillé
  const notes = () => adb('shell dumpsys notification --noredact');
  const has = (channel) => new RegExp(`NotificationRecord\\(.*pkg=${APP}[^]*?channel=${channel}`).test(notes().split('mArchive')[0]);
  const rest = (s) => js(`Capacitor.Plugins.Companion.rest({ end: Date.now() + ${s * 1000}, title: 'Repos', text: 'Presse à cuisses, série 2 sur 3 : 60 kg × 10' }).then(() => 1)`);
  await rest(60); await until('compte à rebours', () => has('countdown'));
  await js('Capacitor.Plugins.Companion.stopRest().then(() => 1)'); await until('repos annulé', () => !has('countdown'));
  await rest(25); await until('compte à rebours', () => has('countdown'));
  adb('shell cmd statusbar expand-notifications'); await sleep(2000); shot('2-repos'); adb('shell cmd statusbar collapse');
  adb('shell input keyevent KEYCODE_SLEEP');
  await sleep(12000); assert.equal(has('alert'), false, 'pas avant la fin');
  await until('alerte de fin', () => has('alert'), 25000);
  adb('shell input keyevent KEYCODE_WAKEUP'); await sleep(1500); shot('3-verrouille');
  assert.equal(has('countdown'), false);

  // Le lien de mise à jour s'ouvre dans le navigateur, qui télécharge l'APK
  await js(`{ const a = document.createElement('a'); a.href = ${JSON.stringify(v.url)}; document.body.append(a); setTimeout(() => a.click(), 200); } 1`);
  await until('le navigateur', () => { const top = adb('shell dumpsys activity activities').match(/ResumedActivity.*/)[0]; return !top.includes(APP) && top; });
  await sleep(3000); shot('4-mise-a-jour');

  assert.doesNotMatch(adb('logcat -d -b crash'), new RegExp(APP));
  console.log('Essai Android : OK');
  process.exit(0);
})().catch((e) => { console.error(e); try { console.error(adb('logcat -d -t 200 *:E')); } catch { /* émulateur perdu */ } process.exit(1); });
