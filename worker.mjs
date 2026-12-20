import {encodeLoafBundle,decodeLoafText,bytesToBase64} from './binary-formats.mjs';
import {Hono} from 'hono';
import {HTTPFacilitatorClient} from '@x402/core/server';
import {paymentMiddleware,x402ResourceServer} from '@x402/hono';
import {ExactEvmScheme} from '@x402/evm/exact/server';
import {plan,validate,timeline,exportsFor,compare,report} from './core.mjs';
const wallet='0x8CDcbCAC0453b1e94aFf0DDB552d409fea6b7F9F';
const json=(v,status=200)=>Response.json(v,{status,headers:{'cache-control':'no-store'}});
const server=new x402ResourceServer(new HTTPFacilitatorClient({url:'https://facilitator.payai.network'})).register('eip155:8453',new ExactEvmScheme());
const paid=new Hono();
paid.onError(()=>json({error:'Payment service unavailable'},503));
paid.use('/v1/atlas-report',paymentMiddleware({'POST /v1/atlas-report':{accepts:{scheme:'exact',network:'eip155:8453',price:'$3.00',payTo:wallet},description:'Motion atlas handoff report',mimeType:'application/json'}},server));
paid.post('/v1/atlas-report',c=>c.json(report(c.env.input)));


const str={type:'string'},num={type:'integer'},obj=(properties,required=[])=>({type:'object',properties,required});
const frame=obj({name:str,width:num,height:num,duration:num},['name','width','height']);
const frames={type:'array',items:frame,maxItems:8};
const atlas=obj({width:num,height:num,frames:{type:'array',items:obj({...frame.properties,x:num,y:num},['name','width','height','duration','x','y'])}},['width','height','frames']);
const optionsSchema=obj({width:num,padding:num,powerOfTwo:{type:'boolean'}});
const tools=[
 ['plan_atlas','Plan an ordered sprite atlas for up to eight frames.',obj({frames,options:optionsSchema},['frames'])],
 ['validate_atlas','Check atlas boundaries, overlaps and duplicate names.',obj({atlas},['atlas'])],
 ['build_timeline','Compute frame start and end times.',obj({atlas},['atlas'])],
 ['export_metadata','Produce Phaser JSON, CSS and timeline metadata.',obj({atlas},['atlas'])],
 ['compare_atlases','Compare two atlas revisions by frame name.',obj({before:atlas,after:atlas},['before','after'])],
 ['preview_report','Generate a free metadata report for up to eight frames.',obj({frames,options:optionsSchema},['frames'])],
 ['encode_loaf_metadata','Encode validated atlas metadata as a LoaF archive.',obj({atlas},['atlas'])],
 ['verify_loaf','Verify a LoaF archive and list file hashes.',obj({content:str},['content'])],
 ['purchase_options','Describe paid batch reports and payment options.',obj({})]
].map(([name,description,inputSchema])=>({name,description,inputSchema}));
const options=origin=>({priceUsd:3,report:origin+'/v1/atlas-report',checkout:origin+'/v1/checkout',network:'eip155:8453',asset:'USDC',payTo:wallet,manual:{bitcoin:'bc1q7x4n86m5u8lkekzlqjwqnx2fdjdzm0elgwuud5',evm:wallet,interac:'jeremy@jeremycarter.ca',paypal:'jeremy@jeremycarter.ca'},manualTerms:'Arrange delivery manually.'});


async function call(name,a,origin){
 if(name==='purchase_options')return options(origin);
 if(name==='encode_loaf_metadata'){
  if(a.atlas?.frames?.length>8)throw Error('Free encoding supports eight frames');
  const e=exportsFor(a.atlas),enc=new TextEncoder();
  return encodeLoafBundle([{path:'atlas.json',dataBase64:bytesToBase64(enc.encode(JSON.stringify(e.phaser)))},{path:'sprites.css',dataBase64:bytesToBase64(enc.encode(e.css))},{path:'timeline.json',dataBase64:bytesToBase64(enc.encode(JSON.stringify(e.timeline)))}]);
 }
 if(name==='verify_loaf'){const r=await decodeLoafText(a.content);return {checksumValid:r.checksumValid,files:r.files.map(({path,sourceBytes,sha256})=>({path,sourceBytes,sha256}))}}

 if(name==='plan_atlas'){if(a.frames?.length>8)throw Error('Free planning supports eight frames');return plan(a.frames,a.options)}
 if(name==='validate_atlas')return validate(a.atlas);
 if(name==='build_timeline')return timeline(a.atlas);
 if(name==='export_metadata')return exportsFor(a.atlas);
 if(name==='compare_atlases')return compare(a.before,a.after);
 if(name==='preview_report')return report(a,8);
 throw Error('Unknown tool');
}
async function mcp(m,origin){
 if(!m||m.jsonrpc!=='2.0'||typeof m.method!=='string')return json({jsonrpc:'2.0',id:m?.id??null,error:{code:-32600,message:'Invalid request'}});
 if(m.id===undefined)return new Response(null,{status:202});
 const reply=result=>json({jsonrpc:'2.0',id:m.id,result});
 if(m.method==='initialize')return reply({protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'motion-atlas-handoff',version:'1.0.1'}});
 if(m.method==='ping')return reply({});
 if(m.method==='tools/list')return reply({tools});
 if(m.method==='tools/call')try{return reply({content:[{type:'text',text:JSON.stringify(await call(m.params?.name,m.params?.arguments||{},origin))}]})}catch(e){return reply({isError:true,content:[{type:'text',text:e.message}]})}
 return json({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
}
async function body(req){const reader=req.body?.getReader();if(!reader)throw Error('Body required');let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>262144){await reader.cancel();throw Error('Body exceeds 256 KiB')}parts.push(value)}const b=new Uint8Array(n);let i=0;for(const p of parts){b.set(p,i);i+=p.length}return JSON.parse(new TextDecoder().decode(b))}
async function hash(v){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('')}
function quote(u){const q={x402Version:2,error:'Payment required',resource:{url:u.origin+u.pathname,description:'Motion atlas handoff report',mimeType:'application/json'},accepts:[{scheme:'exact',network:'eip155:8453',amount:'3000000',asset:'0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',payTo:wallet,maxTimeoutSeconds:300,extra:{name:'USD Coin',version:'2'}}]};return Response.json(q,{status:402,headers:{'payment-required':btoa(JSON.stringify(q)),'cache-control':'no-store'}})}
async function stripe(path,input,req,env,origin){
 if(!env.STUDIO_STRIPE_SECRET_KEY)return json({error:'Stripe checkout not configured'},503);
 report(input);const fingerprint=await hash(input),headers={authorization:'Bearer '+env.STUDIO_STRIPE_SECRET_KEY};
 if(path==='/v1/checkout'){const body=new URLSearchParams({mode:'payment',success_url:origin+'/payments?session_id={CHECKOUT_SESSION_ID}',cancel_url:origin+'/payments','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'300','line_items[0][price_data][product_data][name]':'Motion atlas handoff report','line_items[0][quantity]':'1','metadata[product]':'motion-atlas-handoff','metadata[request_hash]':fingerprint});
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers,body});const s=await r.json();return r.ok&&s.url?json({checkoutUrl:s.url,sessionId:s.id}):json({error:'Checkout failed'},502)}
 const id=req.headers.get('stripe-checkout-session');if(!/^cs_[A-Za-z0-9_]+$/.test(id||''))return json({error:'Session required'},400);
 const r=await fetch('https://api.stripe.com/v1/checkout/sessions/'+encodeURIComponent(id),{headers}),s=await r.json();
 if(!r.ok||s.payment_status!=='paid'||s.amount_total!==300||s.currency!=='usd'||s.metadata?.product!=='motion-atlas-handoff'||s.metadata?.request_hash!==fingerprint)return json({error:'Payment does not match request'},402);
 return json(report(input));
}


export default {async fetch(req,env={}){const u=new URL(req.url),p=u.pathname;
 if(p==='/payments'&&req.method==='GET')return json(options(u.origin));
 if(req.method!=='POST'||!['/mcp','/v1/preview','/v1/atlas-report','/v1/checkout','/v1/stripe-report'].includes(p))return json({error:'Not found'},404);
 let input;try{input=await body(req)}catch(e){return json({error:e.message},400)}
 try{
 if(p==='/mcp')return await mcp(input,u.origin);
 if(p==='/v1/preview')return json(report(input,8));
 if(p==='/v1/checkout'||p==='/v1/stripe-report')return await stripe(p,input,req,env,u.origin);
 report(input);if(!req.headers.has('payment-signature'))return quote(u);
 const r=await paid.fetch(req,{input});if(r.status===402&&r.headers.has('payment-required')){const h=new Headers(r.headers);h.set('content-type','application/json');return new Response(atob(h.get('payment-required')),{status:402,headers:h})}return r;
 }catch(e){return json({error:e.message},400)}
}};
