// cdp-peek.js PORT URLPART [CHARS]: print the end of the visible text of the matching browser tabs; read only
const [port, part, chars = '1500'] = process.argv.slice(2);
if(!part) {
  console.error('usage: bun cdp-peek.js CDPPORT URLPART [CHARS]');
  process.exit(2);
}
const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
for(const tab of list.filter(t => t.type === 'page' && t.url.includes(part))) {
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((ws.onopen = resolve), (ws.onerror = reject)));
  const reply = await new Promise(resolve => {
    ws.onmessage = e => resolve(JSON.parse(e.data));
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: 'document.body.innerText', returnByValue: true } }));
  });
  console.log(`=== ${tab.url}\n${String(reply.result?.result?.value).slice(-Number(chars))}`);
  ws.close();
}
