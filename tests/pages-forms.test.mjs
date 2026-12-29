import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {onRequestPost} from '../functions/api/enquiries.js';
globalThis.window=globalThis;
globalThis.location=new URL('https://example.org');
await import('../assets/inquiry-config.js');
await import('../assets/inquiry-delivery.js');
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('../db/enquiries.sql',import.meta.url),'utf8'));
const env={ENQUIRIES:{prepare:sql=>({bind:(...args)=>({run:()=>({success:true,meta:db.prepare(sql).run(...args)})})})}};
const dispatch=(origin=location.origin,bindings=env)=>async(url,opts)=>{
 const request=new Request(url,{...opts,headers:{...opts.headers,Origin:origin,'Content-Length':String(opts.body.length)}});
 return onRequestPost({request,env:bindings});
};
const data={name:"Test O'Neil",email:'test@example.org',description:'Quantity: 4 & 2 µL',context:'Reference 1',projectType:'Test'};
const send=(kind,fetcher=dispatch(),overrides={})=>MicroCDInquiryDelivery.deliver(microcdInquiryConfig.endpoint,{...data,...overrides},fetcher,kind);
for(const kind of ['consultation','quote']){
 const saved=await send(kind);
 const row=db.prepare('SELECT * FROM enquiries WHERE id=?').get(saved.id);
 assert.equal(row.kind,kind);
 assert.equal(JSON.parse(row.details).description,data.description);
 await assert.rejects(send(kind,dispatch('https://other.invalid')));
 await assert.rejects(send(kind,dispatch(location.origin,{})));
 await assert.rejects(send(kind,dispatch(),{email:'bad'}));
 await assert.rejects(send(kind,dispatch(),{website:'spam'}));
 await assert.rejects(send(kind,async()=>new Response('Homepage')));
}
assert.equal(db.prepare('SELECT count(*) AS n FROM enquiries').get().n,2);
