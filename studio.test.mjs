import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,validate,timeline,exportsFor,compare,report} from './core.mjs';
import worker from './worker.mjs';
const frames=[{name:'idle',width:20,height:20,duration:100},{name:'run',width:30,height:16,duration:150}];
test('plan, validate and export ordered frames',()=>{
 const a=plan(frames,{width:64,padding:2,powerOfTwo:true});
 assert.equal(a.height,32);assert.equal(validate(a).valid,true);
 assert.deepEqual(timeline(a).map(x=>[x.startMs,x.endMs]),[[0,100],[100,250]]);
 assert.equal(exportsFor(a).phaser.frames.run.frame.w,30);
});
test('detect overlaps, boundaries and changes',()=>{
 const a=plan(frames,{width:64}),b=structuredClone(a);b.frames[1].x=0;b.frames[1].y=0;
 assert.equal(validate(b).valid,false);assert.deepEqual(compare(a,b).changed,['run']);
 b.frames[1].x=4096;assert.ok(validate(b).issues.some(i=>i.code==='out_of_bounds'));
});
test('reject invalid and oversize data',()=>{
 assert.throws(()=>plan([...frames,frames[0]]));assert.throws(()=>plan([{name:'x',width:4096,height:4096}],{width:256}));
 assert.throws(()=>report({frames:Array(9).fill(frames[0])},8));
});
const request=(p,v)=>worker.fetch(new Request('https://example.test'+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(v)}),{});
test('MCP and payment boundaries',async()=>{
 let r=await request('/mcp',{jsonrpc:'2.0',id:1,method:'tools/list'});assert.equal((await r.json()).result.tools.length,9);
 r=await request('/v1/preview',{frames});assert.equal(r.status,200);
 r=await request('/v1/atlas-report',{frames});assert.equal(r.status,402);
 r=await request('/v1/checkout',{frames});assert.equal(r.status,503);
});
test('MCP produces and verifies LoaF metadata',async()=>{
 const atlas=plan(frames,{width:64});
 const invoke=async(name,arguments_)=>{
  const r=await request('/mcp',{jsonrpc:'2.0',id:2,method:'tools/call',params:{name,arguments:arguments_}});
  const result=(await r.json()).result;assert.ok(!result.isError,JSON.stringify(result));return JSON.parse(result.content[0].text);
 };
 const encoded=await invoke('encode_loaf_metadata',{atlas});
 const decoded=await invoke('verify_loaf',{content:encoded.text});
 assert.equal(decoded.checksumValid,true);assert.equal(decoded.files.length,3);
});
