/** A real file-watching app: edits publish WebSocket updates to the browser. */
export function previewAppSource(identity: string) {
  return `
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const identity = ${JSON.stringify(identity)};
const file = '/tmp/abra-preview-version';
fs.writeFileSync(file, 'original');
const sockets = new Set();
function frame(text) { const data = Buffer.from(text); return Buffer.concat([Buffer.from([0x81, data.length]), data]); }
fs.watchFile(file, {interval:100}, () => { for (const socket of sockets) socket.write(frame(fs.readFileSync(file, 'utf8'))); });
const script = "localStorage.setItem('identity'," + JSON.stringify(identity) + ");document.cookie='identity=" + identity + "; Path=/; SameSite=None; Secure; Partitioned';try{parent.parent.document.body;document.body.dataset.parent='allowed'}catch{document.body.dataset.parent='denied'};const ws=new WebSocket('ws://'+location.host+'/hmr');ws.onopen=()=>document.body.dataset.ws='open';ws.onclose=()=>document.body.dataset.ws='closed';ws.onmessage=e=>document.getElementById('version').textContent=e.data;";
const server = http.createServer((req,res) => {
  if(req.url === '/app.js') {res.setHeader('content-type','text/javascript');res.end(script);return;}
  if(req.url === '/headers') {res.setHeader('content-type','application/json');res.end(JSON.stringify(req.headers));return;}
  if(req.url === '/stream') {res.write('first\\n');setTimeout(()=>res.end('last\\n'),150);return;}
  if(req.url === '/submit') {let body='';req.on('data',d=>body+=d);req.on('end',()=>res.end('submitted '+body));return;}
  res.setHeader('content-type','text/html');
  res.end('<!doctype html><title>'+identity+'</title><h1>'+identity+'</h1><output id="version">'+fs.readFileSync(file,'utf8')+'</output><form method="post" action="/submit"><label>Value<input name="value"></label><button>Submit app form</button></form><script src="/app.js"></script>');
});
server.on('upgrade',(req,socket)=>{
  const accept=crypto.createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: '+accept+'\\r\\n\\r\\n');
  sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>sockets.delete(socket));
});
server.listen(3000,'0.0.0.0');
`;
}
