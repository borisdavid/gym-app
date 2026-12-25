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
  const target = await until('la page', async () => {
    adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
    return (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page');
  });
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, no) => { ws.onopen = r; ws.onerror = no; });
  let id = 0; const wait = {};
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (wait[d.id]) wait[d.id](d); };
  const js = (expression) => new Promise((r, no) => {
    wait[++id] = (d) => (d.result.exceptionDetails ? no(new Error(JSON.stringify(d.result.exceptionDetails))) : r(d.result.result.value));
    ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
  });

  await until("l'écran de connexion", () => js(`!!document.querySelector('[data-act=login]')`));
  assert.equal(await js('GymNative.on'), true);
  assert.equal(await js('Capacitor.Plugins.App.getInfo().then((i) => i.build)'), '1');
  console.log('marges système', await js(`getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')`));
  await sleep(1500); shot('1-connexion');

  // Séance : écran allumé
  const kept = () => {
    const w = adb('shell dumpsys window windows').split(/Window #\d+ /).find((x) => x.includes(APP + '/') && x.includes('mAttrs'));
    return /KEEP_SCREEN_ON/.test(w.match(/ fl=.*/)[0]);
  };
  const fl = () => adb('shell dumpsys window windows').split(/Window #\d+ /).filter((x) => /KEEP_SCREEN_ON/.test(x)).map((x) => x.split('\n').filter((l) => /^Window| fl=|vsysui|pfl/.test(l)).join(' ')).join('\n') || 'aucune';
  console.log('DIAG départ', fl());
  console.log('DIAG off', JSON.stringify(await js('Capacitor.Plugins.Companion.awake({ on: false }).then((x) => x || 1, (e) => e.message)'))); await sleep(1500); console.log('DIAG après off', fl());
  console.log('DIAG hold', adb('shell dumpsys power | grep -iE "wake_lock|stay" || true'));
  adb('shell am start -W -a android.settings.SETTINGS'); await sleep(2500); console.log('DIAG réglages', fl(), adb('shell dumpsys window | grep -i mHoldScreen || true'));
  adb(`shell am start -W -n ${APP}/.MainActivity`); await sleep(1500);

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

  assert.doesNotMatch(adb('logcat -d -b crash'), new RegExp(APP));
  console.log('Essai Android : OK');
  process.exit(0);
})().catch((e) => { console.error(e); try { console.error(adb('logcat -d -t 200 *:E')); } catch { /* émulateur perdu */ } process.exit(1); });
