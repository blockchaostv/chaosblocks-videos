import http from 'http'; import fs from 'fs'; import path from 'path';
const root=path.dirname(new URL(import.meta.url).pathname);
const types={'.js':'text/javascript','.mjs':'text/javascript','.html':'text/html','.json':'application/json','.png':'image/png'};
export function serve(extra={}){return new Promise(res=>{const srv=http.createServer((q,r)=>{const u=decodeURIComponent(q.url.split('?')[0]);
 let f = extra[u] || path.join(root,u); if(!fs.existsSync(f)){r.writeHead(404);r.end();return;}
 r.writeHead(200,{'Content-Type':types[path.extname(f)]||'application/octet-stream'}); fs.createReadStream(f).pipe(r);}).listen(0,()=>res(srv));});}
