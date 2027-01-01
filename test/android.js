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
  let pid = await until('le processus', () => adb(`shell pidof ${APP}`).trim());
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
  const v = await until('la dernière version publiée', () => js('GymNative.update()'), 60000).catch(async (e) => {
    for (const u of ['https://api.github.com/', 'https://borisdavid.github.io/gym-app/', 'https://www.gstatic.com/generate_204']) {
      console.log('DIAG', u, await js(`fetch('${u}', { mode: 'no-cors' }).then((r) => 'joint', (x) => String(x))`));
    }
    console.log('DIAG', adb('shell "ping -c1 -W3 8.8.8.8; ping -c1 -W3 api.github.com; true"').replace(/\n/g, ' | '));
    throw e;
  });
  assert.ok(v.apk > 1, 'dernière version publiée : ' + JSON.stringify(v));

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

  // De nouveaux écrans s'appliquent sans quitter l'appli, et restent après fermeture
  const top = () => adb('shell dumpsys activity activities').match(/ResumedActivity.*/)[0];
  const zip = (id, change) => {
    fs.rmSync('tmp-web', { recursive: true, force: true }); fs.cpSync('site', 'tmp-web', { recursive: true });
    fs.writeFileSync('tmp-web/version.txt', id); change('tmp-web/js/app.js');
    execSync(`cd tmp-web && zip -qr ../${id}.zip .`);
  };
  const B = 'b'.repeat(40), C = 'c'.repeat(40);
  zip(B, () => {}); zip(C, (f) => fs.writeFileSync(f, 'throw new Error("écrans cassés")'));
  const APK = 'android/app/build/outputs/apk/debug/app-debug.apk';
  const server = require('node:http').createServer((q, r) => {
    const f = q.url === '/encore-une.apk' ? APK : q.url.slice(1);
    if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.end(fs.readFileSync(f));
  }).listen(8765);
  adb('reverse tcp:8765 tcp:8765');
  const install = (id) => js(`GymNative.install({ web: '${id}', url: 'http://127.0.0.1:8765/${id}.zip' }).then(() => 1)`);
  const version = () => js(`fetch('version.txt').then((r) => r.text()).then((t) => t.trim())`);
  const restart = async () => {
    ws.close(); adb(`shell am force-stop ${APP}`); adb(`shell am start -W -n ${APP}/.MainActivity`);
    pid = await until('le processus', () => adb(`shell pidof ${APP}`).trim()); await connect();
  };
  const started = () => js(`!!document.querySelector('[data-act=login]')`);
  const bundled = await version(); assert.match(bundled, /^[0-9a-f]{40}$/);
  adb('shell wm dismiss-keyguard'); await until("l'appli au premier plan", () => top().includes(APP));
  await assert.rejects(install('d'.repeat(40)), /HTTP 404/); assert.equal(await version(), bundled, 'un échec ne change rien');
  await js('window.avant = true'); await install(B);
  await until('les nouveaux écrans', async () => await js('!window.avant') && await version() === B && await started());
  assert.ok(top().includes(APP), "toujours dans l'appli"); await sleep(1500); shot('4-nouveaux-ecrans');
  await restart(); await until('les nouveaux écrans après fermeture', async () => await version() === B && await started());
  // Des écrans qui ne démarrent pas : retour à ceux de l'APK à l'ouverture suivante
  await js('window.avant = true'); await install(C); await until('les écrans cassés', async () => await js('!window.avant') && await version() === C);
  await sleep(1500); await restart(); await until("les écrans de l'APK", async () => await version() === bundled && await started());

  // Un APK : la fenêtre d'installation d'Android s'ouvre, sans navigateur
  adb(`shell appops set ${APP} REQUEST_INSTALL_PACKAGES allow`);
  await js(`GymNative.install({ apk: 2, url: 'http://127.0.0.1:8765/encore-une.apk' }).then(() => 1)`);
  await until("l'installation par Android", () => /packageinstaller/i.test(top())); await sleep(3000); shot('5-installation');
  server.close();

  assert.doesNotMatch(adb('logcat -d -b crash'), new RegExp(APP));
  console.log('Essai Android : OK');
  process.exit(0);
})().catch((e) => { console.error(e); try { console.error(adb('logcat -d -t 200 *:E')); } catch { /* émulateur perdu */ } process.exit(1); });
