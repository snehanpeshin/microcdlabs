// Serve only packaged public assets; keep server credentials outside the web root.
import http from "node:http";
import path from "node:path";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {handler} from "./handler.mjs";
const root = fileURLToPath(new URL("../../dist/",import.meta.url));
const port = Number(process.env.PORT || 4175);
const host = "127.0.0.1:"+port;
const types={".html":"text/html",".js":"text/javascript",".css":"text/css",".wasm":"application/wasm",".svg":"image/svg+xml",".json":"application/json",".png":"image/png",".webp":"image/webp"};
http.createServer(async(req,res)=>{
  try {
    if(req.headers.host!==host) {res.writeHead(403).end();return;}
    const pathname=new URL(req.url,"http://"+host).pathname;
    if(pathname==="/api/modeler/design"){
      if(req.method==="GET"){res.writeHead(200,{"content-type":"application/json","cache-control":"no-store"}).end(JSON.stringify({service:"microcd-modeler-ai",available:Boolean(process.env.OPENAI_API_KEY)}));return;}
      if(req.method!=="POST" || req.headers.origin!=="http://"+host || req.headers["content-type"]!=="application/json"){res.writeHead(403).end();return;}
      let body="";
      for await(const chunk of req){body+=chunk;if(body.length>64000){res.writeHead(413).end();return;}}
      const result=await handler({requestContext:{http:{method:"POST"}},body});
      res.writeHead(result.statusCode,result.headers).end(result.body);return;
    }
    if(req.method!=="GET"){res.writeHead(405).end();return;}
    const file=path.resolve(root,"."+decodeURIComponent(pathname)+(pathname.endsWith("/")?"index.html":""));
    if(!file.startsWith(root)){res.writeHead(403).end();return;}
    const data=await readFile(file);
    res.writeHead(200,{"content-type":types[path.extname(file)] || "application/octet-stream"}).end(data);
  } catch {res.writeHead(404).end();}
}).listen(port,"127.0.0.1",()=>console.log("Modeler ready at http://"+host+"/modeler/#solid"));
