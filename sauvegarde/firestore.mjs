const project = process.env.PROJECT || 'gym-app-cb8d4';
const host = process.env.FIRESTORE_EMULATOR_HOST;
const token = host ? 'owner' : process.env.TOKEN;
if (!token) throw new Error('TOKEN manque.');
export const root = `projects/${project}/databases/(default)/documents`;

export async function api(method, body) {
  const r = await fetch(`${host ? 'http://' + host : 'https://firestore.googleapis.com'}/v1/${root}:${method}`, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300000),
  });
  if (!r.ok) throw new Error(`Firestore ${method} : HTTP ${r.status}`);
  return r.json();
}
