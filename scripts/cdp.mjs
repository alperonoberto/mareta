// Evalúa una expresión dentro de la app abierta en el emulador: node scripts/cdp.mjs "document.title"
const pages = await (await fetch('http://127.0.0.1:9222/json')).json(), page = pages.find((p) => p.url.startsWith('https://localhost'));
if (!page) { console.error('No encuentro el juego'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const res = await new Promise((r) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) r(d.result); }; ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2], awaitPromise: true, returnByValue: true } })); });
ws.close(); console.log(res.result?.value); process.exit(0);
