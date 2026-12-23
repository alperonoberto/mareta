// Pregunta a Firebase desde dentro de la app abierta (por las herramientas de desarrollo del WebView).
// Con una identidad inventada, lo correcto es que Firebase conteste y la rechace; lo malo es que no conteste.
const pages = await (await fetch('http://127.0.0.1:9222/json')).json(), page = pages.find((p) => p.url.startsWith('https://localhost'));
if (!page) { console.error('No encuentro el juego', pages.map((p) => p.url)); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const { firebaseConfig: c } = await import('../src/cloud/config.js');
const code = `(async () => {
  const out = { origen: location.origin, agente: navigator.userAgent, enLinea: navigator.onLine };
  const ask = async (name, url, init) => { try { const r = await fetch(url, init); out[name] = r.status + ' ' + (await r.text()).replace(/\\s+/g, ' ').slice(0, 260); } catch (e) { out[name] = 'SIN RESPUESTA ' + e; } };
  await ask('acceso', 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${c.apiKey}', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Version': 'Chrome/JsCore/12/FirebaseCore-web', 'X-Firebase-gmpid': '${c.appId}', 'X-Firebase-Locale': 'es' }, referrerPolicy: 'strict-origin-when-cross-origin', body: JSON.stringify({ postBody: 'id_token=prueba&providerId=google.com', requestUri: 'http://localhost', returnIdpCredential: true, returnSecureToken: true }) });
  await ask('partidas', 'https://firestore.googleapis.com/v1/projects/${c.projectId}/databases/(default)/documents:batchGet?key=${c.apiKey}', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ documents: ['projects/${c.projectId}/databases/(default)/documents/partidas/prueba'] }) });
  return JSON.stringify(out, null, 1);
})()`;
const res = await new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: code, awaitPromise: true, returnByValue: true } })); });
ws.close(); console.log(res.result.value || JSON.stringify(res)); process.exit(/SIN RESPUESTA/.test(res.result.value || 'SIN RESPUESTA') ? 1 : 0);
