// Run the complete app locally with Node 22.13+ or Node 24 LTS.
import {createServer} from 'node:http';
import {readFileSync,statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,sep,extname} from 'node:path';
import {database} from './lib/local.mjs';
import {vault} from './lib/vault.mjs';
const db=database(fileURLToPath(new URL('./toneleaf.sqlite',import.meta.url)));
const root=fileURLToPath(new URL('./public/',import.meta.url));
const html='<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Toneleaf</title><link rel="icon" href="/assets/logo.svg"><link rel="stylesheet" href="/style.css"><script type="module" src="/app.mjs"></script></head><body>'+readFileSync(new URL('./app/screen.html',import.meta.url),'utf8')+'</body></html>';
const types={'.mjs':'text/javascript','.json':'application/json','.css':'text/css','.svg':'image/svg+xml','.csv':'text/csv; charset=utf-8','.woff2':'font/woff2','.zip':'application/zip','.txt':'text/plain'};
createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://127.0.0.1:8000');
    res.setHeader('X-Content-Type-Options','nosniff');
    if(req.method==='POST'&&url.pathname==='/api/vault'){
      const headers=new Headers(req.headers);
      headers.delete('cf-connecting-ip');
      const response=await vault(new Request(url,{method:'POST',headers,body:req,duplex:'half'}),db);
      res.writeHead(response.status,Object.fromEntries(response.headers.entries()));
      res.end(Buffer.from(await response.arrayBuffer()));return;
    }
    if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
    if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html);return;}
    const path=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(!path.startsWith(resolve(root)+sep)||!Object.hasOwn(types,extname(path)))throw Error();
    if(!statSync(path).isFile())throw Error();
    res.setHeader('Content-Type',types[extname(path)]);
    res.end(readFileSync(path));
  }catch{res.writeHead(404);res.end('File unavailable.');}
}).listen(8000,'127.0.0.1',()=>console.log('Open http://127.0.0.1:8000/ in your browser. Press Ctrl+C to stop.'));
