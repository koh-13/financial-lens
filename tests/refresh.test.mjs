import test from 'node:test';
import assert from 'node:assert/strict';
import {SignJWT} from 'jose';
import {zipSync,strToU8} from 'fflate';
import {readFileSync} from 'node:fs';
import worker from '../server/worker.mjs';
const origin='https://example.test',path='/api/analyses/aaaa/refresh';
test('refresh requires authentication and same origin',async()=>{assert.equal((await worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:origin}}),{})).status,401);assert.equal((await worker.fetch(new Request(origin+path,{method:'POST',headers:{Origin:'https://other.test'}}),{})).status,403)});
test('refresh replaces the existing owner record only after successful parsing',async()=>{
 const secret='test-only-secret-not-for-production-123456789';
 const token=await new SignJWT({kind:'session',sub:'alice'}).setProtectedHeader({alg:'HS256'}).setExpirationTime('5m').sign(new TextEncoder().encode(secret));
 const headers={Origin:origin,Cookie:`fl_session=${token}`};
 const original={id:'aaaa',code:'7453',name:'良品計画',docId:'S100ZIZT',period:'2026-08-31',createdAt:'2026-12-03T04:29:22.350Z',years:[]};
 let ownerMatches=true,updates=[],fetched=0,fail=false;
 const DB={prepare(sql){return{bind(...args){return{first:async()=>{assert.equal(sql,'SELECT data FROM analyses WHERE id=? AND user_id=?');assert.deepEqual(args,['aaaa','alice']);return ownerMatches?{data:JSON.stringify(original)}:null},run:async()=>{assert.equal(sql,'UPDATE analyses SET data=? WHERE id=? AND user_id=?');updates.push(args);return{success:true}}}}}}};
 const env={SESSION_SECRET:secret,EDINET_API_KEY:'test',DB,BUCKET:{}};
 const zipped=zipSync({'source.csv':strToU8(readFileSync(new URL('./fixtures/muji-S100ZIZT.tsv',import.meta.url),'utf8'))});
 const oldFetch=globalThis.fetch;
 globalThis.fetch=async url=>{fetched++;const u=new URL(url);assert.equal(u.pathname,'/api/v2/documents/S100ZIZT');assert.equal(u.searchParams.get('type'),'5');return fail?new Response('{}',{headers:{'Content-Type':'application/json'}}):new Response(zipped)};
 try{
 const result=await worker.fetch(new Request(origin+path,{method:'POST',headers}),env);assert.equal(result.status,200);const {analysis}=await result.json();assert.equal(analysis.id,original.id);assert.equal(analysis.createdAt,original.createdAt);assert.ok(analysis.refreshedAt);assert.deepEqual(analysis.years.map(y=>y.revenue),[496171,581412,661677,784629,923592]);assert.equal(updates.length,1);assert.deepEqual(updates[0].slice(1),['aaaa','alice']);
 fail=true;assert.equal((await worker.fetch(new Request(origin+path,{method:'POST',headers}),env)).status,502);assert.equal(updates.length,1);
 ownerMatches=false;assert.equal((await worker.fetch(new Request(origin+path,{method:'POST',headers}),env)).status,404);assert.equal(fetched,2);assert.equal(updates.length,1);
 }finally{globalThis.fetch=oldFetch}
});
