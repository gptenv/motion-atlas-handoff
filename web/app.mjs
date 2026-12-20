import {encodeLoafBundle,encodeLoafVisualBase64,decodeLoafText,decodeLoafVisualBase64,bytesToBase64} from '../binary-formats.mjs';
import {plan,exportsFor,validate} from '../core.mjs';
import {GIFEncoder,quantize,applyPalette} from 'gifenc';
import {zipSync,unzipSync,strToU8,strFromU8} from 'fflate';
const $=id=>document.getElementById(id);
let frames=[],atlas=null,playing=true,index=0,last=0,gifBytes=null,unlocked=false;
const status=s=>$('status').textContent=s;
const invalidate=()=>{atlas=null;gifBytes=null;unlocked=false;$('unlock-panel').hidden=true;$('checkout-link').hidden=true;$('zip').disabled=true;$('gif').disabled=true;$('play').disabled=true;$('details').textContent='';};
function render(){
 $('frames').replaceChildren();
 frames.forEach((f,i)=>{
  const row=document.createElement('div');row.className='frame';
  const img=document.createElement('img');img.src=f.url;img.alt='';
  const name=document.createElement('span');name.textContent=f.name+' · '+f.width+' × '+f.height;
  const dur=document.createElement('input');dur.type='number';dur.min=10;dur.max=60000;dur.value=f.duration;dur.setAttribute('aria-label','Duration in milliseconds');dur.onchange=()=>{f.duration=Number(dur.value);invalidate()};
  const move=document.createElement('button');move.textContent='↑';move.disabled=i===0;move.onclick=()=>{[frames[i-1],frames[i]]=[frames[i],frames[i-1]];invalidate();render()};
  const del=document.createElement('button');del.textContent='Remove';del.onclick=()=>{URL.revokeObjectURL(f.url);frames.splice(i,1);invalidate();render()};
  row.append(img,name,dur,move,del);$('frames').append(row);
 });
}
function clear(){for(const f of frames)URL.revokeObjectURL(f.url);frames=[];invalidate();render();$('atlas').width=1;status('Load frames to begin.')}
async function add(file,name){
 if(frames.length>=128)throw Error('Maximum 128 frames');
 const bitmap=await createImageBitmap(file);
 if(frames.reduce((n,f)=>n+f.width*f.height,0)+bitmap.width*bitmap.height>16777216){bitmap.close();throw Error('Sources exceed 16 megapixels')}
 if(bitmap.width>4096||bitmap.height>4096){bitmap.close();throw Error('Frame exceeds 4096 pixels')}
 const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;canvas.getContext('2d').drawImage(bitmap,0,0);bitmap.close();
 const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));if(!blob)throw Error('Image conversion failed');
 let unique=name,n=2;while(frames.some(f=>f.name===unique))unique=name+'-'+n++;
 frames.push({name:unique,width:canvas.width,height:canvas.height,duration:100,canvas,url:URL.createObjectURL(blob)});
}
$('files').onchange=async e=>{try{const files=[...e.target.files].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));if(files.reduce((n,f)=>n+f.size,0)>32*1024*1024)throw Error('Selection exceeds 32 MiB');for(const f of files)await add(f,f.name);invalidate();render();status(frames.length+' frames loaded.')}catch(e){invalidate();render();status(e.message)}e.target.value=''};
$('clear').onclick=clear;
$('demo').onclick=async()=>{clear();try{for(let i=0;i<8;i++){
 const c=document.createElement('canvas');c.width=96;c.height=96;const x=c.getContext('2d'),a=i*Math.PI/4;
 x.translate(48,48);x.rotate(a);const g=x.createLinearGradient(-30,-30,30,30);g.addColorStop(0,'#8df4d4');g.addColorStop(1,'#7658eb');x.fillStyle=g;x.beginPath();x.moveTo(0,-38);x.lineTo(27,18);x.lineTo(0,32);x.lineTo(-27,18);x.closePath();x.fill();
 const blob=await new Promise(r=>c.toBlob(r));await add(blob,'orbit-'+i+'.png');
 }render();status('Sample loaded. Build the atlas to preview.')}catch(e){status(e.message)}};
for(const id of ['width','padding','pot'])$(id).onchange=invalidate;
$('build').onclick=()=>{try{
 if(!frames.length)throw Error('Choose source frames first');
 const p=plan(frames,{width:Number($('width').value),padding:Number($('padding').value),powerOfTwo:$('pot').checked});
 const c=$('atlas');c.width=p.width;c.height=p.height;const ctx=c.getContext('2d');
 p.frames.forEach((f,i)=>ctx.drawImage(frames[i].canvas,f.x,f.y));
 atlas=p;gifBytes=null;index=0;last=0;playing=true;$('play').disabled=false;$('zip').disabled=frames.length>8;$('gif').disabled=frames.length>8;$('unlock-panel').hidden=frames.length<=8;
 $('details').textContent=JSON.stringify({width:p.width,height:p.height,frames:p.frames.length,durationMs:p.durationMs,utilization:p.utilization,validation:validate(p)},null,2);
 status(frames.length>8?'Atlas built. Verify payment to enable batch exports.':'Atlas built. Export a ZIP or GIF preview.');
 }catch(e){invalidate();status(e.message)}};
$('play').onclick=()=>{playing=!playing;$('play').textContent=playing?'Pause':'Play'};
function animate(t){if(atlas&&frames.length){
 const f=frames[index]??frames[0];if(playing&&(!last||t-last>=f.duration)){if(last)index=(index+1)%frames.length;last=t}
 const p=$('preview'),ctx=p.getContext('2d'),current=frames[index]??frames[0];
 const ratio=Math.min(1,360/Math.max(current.width,current.height));p.width=Math.max(1,Math.round(current.width*ratio));p.height=Math.max(1,Math.round(current.height*ratio));ctx.drawImage(current.canvas,0,0,p.width,p.height);
 }requestAnimationFrame(animate)}
requestAnimationFrame(animate);
function download(bytes,name,type){const url=URL.createObjectURL(new Blob([bytes],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}
function makeGif(){
 if(!atlas)throw Error('Build atlas first');
 const maxW=Math.max(...frames.map(f=>f.width)),maxH=Math.max(...frames.map(f=>f.height));
 const scale=Math.min(1,512/Math.max(maxW,maxH));
 const w=Math.max(1,Math.round(maxW*scale)),h=Math.max(1,Math.round(maxH*scale));
 if(w*h*frames.length>16777216)throw Error('GIF preview exceeds pixel limit');
 const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true}),gif=GIFEncoder();
 for(const f of frames){ctx.fillStyle='white';ctx.fillRect(0,0,w,h);ctx.drawImage(f.canvas,0,0,Math.round(f.width*scale),Math.round(f.height*scale));
  const data=ctx.getImageData(0,0,w,h).data,palette=quantize(data,256),pixels=applyPalette(data,palette);
  gif.writeFrame(pixels,w,h,{palette,delay:f.duration,repeat:0});
 }gif.finish();return gif.bytes();
}
$('gif').onclick=()=>{try{gifBytes??=makeGif();download(gifBytes,'animation.gif','image/gif')}catch(e){status(e.message)}};
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
$('zip').onclick=async()=>{try{
 if(!atlas)throw Error('Build atlas first');$('zip').disabled=true;
 const png=await new Promise(r=>$('atlas').toBlob(r,'image/png'));if(!png)throw Error('PNG export failed');
 const ex=exportsFor(atlas),files={'atlas.png':new Uint8Array(await png.arrayBuffer()),'atlas.json':strToU8(JSON.stringify(ex.phaser,null,2)),'sprites.css':strToU8(ex.css),'timeline.json':strToU8(JSON.stringify(ex.timeline,null,2))};
 const bundle=await encodeLoafBundle(['atlas.json','sprites.css','timeline.json'].map(path=>({path,dataBase64:bytesToBase64(files[path])})));
 files['handoff.loaf']=strToU8(bundle.text);
 const pngCarrier=await encodeLoafVisualBase64(bundle.text,'pngspeak');files['handoff.pngspeak.png']=pngCarrier.bytes;
 if(files['handoff.loaf'].length<=8192){const gifCarrier=await encodeLoafVisualBase64(bundle.text,'gptgif');files['handoff.gptgif.gif']=gifCarrier.bytes}
 const manifest={version:1,atlas,files:{}};
 for(const [name,bytes] of Object.entries(files))manifest.files[name]={size:bytes.length,sha256:await sha(bytes)};
 files['manifest.json']=strToU8(JSON.stringify(manifest,null,2));
 download(zipSync(files),'motion-atlas.zip','application/zip');status('ZIP exported with SHA-256 manifest.');
 }catch(e){status(e.message)}finally{$('zip').disabled=!atlas}};
$('verify').onchange=async e=>{try{
 const file=e.target.files[0];if(!file)return;if(file.size>64*1024*1024)throw Error('ZIP exceeds 64 MiB');
 let total=0;const unpack=unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:entry=>{total+=entry.originalSize;if(total>64*1024*1024||entry.originalSize>32*1024*1024)throw Error('Expanded ZIP exceeds limit');return true}});
 if(!unpack['manifest.json'])throw Error('Manifest missing');const m=JSON.parse(strFromU8(unpack['manifest.json']));
 if(m.version!==1||!m.files||!validate(m.atlas).valid)throw Error('Invalid manifest');
 for(const [name,info] of Object.entries(m.files)){const bytes=unpack[name];if(!bytes||bytes.length!==info.size||await sha(bytes)!==info.sha256)throw Error('Hash mismatch: '+name)}
 if(!['atlas.png','atlas.json','sprites.css','timeline.json','handoff.loaf','handoff.pngspeak.png'].every(n=>m.files[n]))throw Error('Required files missing');
 const loaf=strFromU8(unpack['handoff.loaf']);await decodeLoafText(loaf);
 for(const [name,format] of [['handoff.pngspeak.png','pngspeak'],['handoff.gptgif.gif','gptgif']]){
  if(unpack[name]){const decoded=await decodeLoafVisualBase64(bytesToBase64(unpack[name]),format);if(decoded.content!==loaf)throw Error('Carrier mismatch: '+name)}
 }
 status('Verified '+Object.keys(m.files).length+' files against the supplied manifest.');
 }catch(e){status(e.message)}e.target.value=''};

function metadata(){return {frames:frames.map(({name,width,height,duration})=>({name,width,height,duration})),options:{width:Number($('width').value),padding:Number($('padding').value),powerOfTwo:$('pot').checked}}}
async function post(path,headers={}){const r=await fetch(path,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(metadata())});const data=await r.json();if(!r.ok)throw Error(data.error||'Request failed');return data}
$('checkout').onclick=async()=>{try{if(!atlas)throw Error('Build atlas first');const r=await post('/v1/checkout');const a=$('checkout-link');a.href=r.checkoutUrl;a.hidden=false;$('session').value=r.sessionId;status('Open checkout, complete payment, then verify the session here.')}catch(e){status(e.message)}};
$('confirm').onclick=async()=>{try{if(!atlas)throw Error('Build atlas first');await post('/v1/stripe-report',{'stripe-checkout-session':$('session').value.trim()});unlocked=true;$('zip').disabled=false;$('gif').disabled=false;$('unlock-panel').hidden=true;status('Payment verified. Batch exports enabled for this atlas.')}catch(e){status(e.message)}};
