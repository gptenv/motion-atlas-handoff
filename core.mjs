const integer=(v,n,min,max)=>{if(!Number.isInteger(v)||v<min||v>max)throw Error(n+' must be an integer from '+min+' to '+max);return v};
const nextPower=n=>2**Math.ceil(Math.log2(n));
export function plan(frames,options={}){
 if(!Array.isArray(frames)||!frames.length||frames.length>128)throw Error('Provide 1 to 128 frames');
 const width=integer(options.width??1024,'width',16,4096),padding=integer(options.padding??2,'padding',0,32);
 let x=padding,y=padding,row=0,used=0;const names=new Set(),rects=[];
 for(const f of frames){
  if(!f||typeof f.name!=='string'||!f.name||f.name.length>200||names.has(f.name))throw Error('Frame names must be unique nonempty strings');
  names.add(f.name);
  const w=integer(f.width,'frame width',1,4096),h=integer(f.height,'frame height',1,4096),duration=integer(f.duration??100,'duration',10,60000);
  if(w+2*padding>width)throw Error('Frame exceeds atlas width: '+f.name);
  if(x+w+padding>width){x=padding;y+=row+2*padding;row=0}
  rects.push({name:f.name,x,y,width:w,height:h,duration});
  x+=w+2*padding;row=Math.max(row,h);used=Math.max(used,x-padding);
 }
 const height=y+row+padding,finalHeight=options.powerOfTwo?nextPower(height):height;
 if(finalHeight>4096||width*finalHeight>16777216)throw Error('Atlas exceeds 4096 height or 16 megapixels');
 return {version:1,width,height:finalHeight,padding,frames:rects,durationMs:rects.reduce((a,f)=>a+f.duration,0),utilization:Number((rects.reduce((a,f)=>a+f.width*f.height,0)/(width*finalHeight)).toFixed(4))};
}
export function validate(atlas){
 if(!atlas||!Array.isArray(atlas.frames)||!atlas.frames.length||atlas.frames.length>128)throw Error('Invalid atlas frames');
 const width=integer(atlas.width,'width',1,4096),height=integer(atlas.height,'height',1,4096);
 const issues=[],names=new Set();
 for(let i=0;i<atlas.frames.length;i++){
  const f=atlas.frames[i];
  if(!f||typeof f.name!=='string'||!f.name)throw Error('Invalid frame name');
  integer(f.x,'x',0,4096);integer(f.y,'y',0,4096);integer(f.width,'width',1,4096);integer(f.height,'height',1,4096);integer(f.duration,'duration',10,60000);
  if(names.has(f.name))issues.push({code:'duplicate_name',frame:f.name});names.add(f.name);
  if(f.x+f.width>width||f.y+f.height>height)issues.push({code:'out_of_bounds',frame:f.name});
  for(const g of atlas.frames.slice(0,i))if(f.x<g.x+g.width&&f.x+f.width>g.x&&f.y<g.y+g.height&&f.y+f.height>g.y)issues.push({code:'overlap',frames:[g.name,f.name]});
 }
 return {valid:!issues.length,issues};
}
export function timeline(atlas){
 validate(atlas);let time=0;
 return atlas.frames.map(f=>{const item={name:f.name,startMs:time,endMs:time+f.duration};time+=f.duration;return item});
}
export function exportsFor(atlas){
 if(!validate(atlas).valid)throw Error('Invalid atlas');
 const frames=Object.fromEntries(atlas.frames.map(f=>[f.name,{frame:{x:f.x,y:f.y,w:f.width,h:f.height},rotated:false,trimmed:false,spriteSourceSize:{x:0,y:0,w:f.width,h:f.height},sourceSize:{w:f.width,h:f.height},duration:f.duration}]));
 const phaser={frames,meta:{image:'atlas.png',size:{w:atlas.width,h:atlas.height},scale:'1'}};
 const css=atlas.frames.map((f,i)=>'.sprite-'+i+'{width:'+f.width+'px;height:'+f.height+'px;background-image:url("atlas.png");background-position:-'+f.x+'px -'+f.y+'px}').join('\n');
 return {phaser,css,timeline:timeline(atlas)};
}
export function compare(before,after){
 validate(before);validate(after);
 const a=new Map(before.frames.map(f=>[f.name,f])),b=new Map(after.frames.map(f=>[f.name,f]));
 return {added:[...b.keys()].filter(k=>!a.has(k)),removed:[...a.keys()].filter(k=>!b.has(k)),changed:[...b].filter(([k,f])=>a.has(k)&&['x','y','width','height','duration'].some(p=>a.get(k)[p]!==f[p])).map(([k])=>k)};
}
export function report(input,max=128){
 if(!input||!Array.isArray(input.frames)||input.frames.length>max)throw Error('This tier supports up to '+max+' frames');
 const atlas=plan(input.frames,input.options??{});return {atlas,validation:validate(atlas),...exportsFor(atlas)};
}
