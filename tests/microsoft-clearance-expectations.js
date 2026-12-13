// Resolve a source footprint through the preserved pre-refit record identity.
// Independent byte decoding keeps this check separate from the runtime reader.
export async function clearanceExpectations({ added, box }) {
  const base='/data/surface/baked/',meta=await(await fetch(base+'meta.json')).json();
  if(!meta.rectangleClearance)return{added,refitted:0};
  // Ground-conditioned v2 keeps v1's UGB2 identity and bounded-record format.
  if(![1,2].includes(meta.rectangleClearance.version))throw Error('Unsupported clearance reference');
  const buffers=await Promise.all(['outline-preview/buildings.bin','buildings.bin'].map(async name=>{
    const r=await fetch(base+name);if(!r.ok)throw Error('Missing identity payload '+name);return r.arrayBuffer();
  }));
  const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
  if(await hash(buffers[0])!==meta.rectangleClearance.referenceSha256||await hash(buffers[1])!==meta.payloadSha256)throw Error('Payload identity checksum differs');
  const views=buffers.map(b=>new DataView(b)),[ref,active]=views;
  if(ref.getUint32(0,true)!==0x32424755||active.getUint32(0,true)!==0x32424755)throw Error('Refits need UGB2');
  const nt=ref.getUint16(6,true),header=12+nt*16,a=new Uint8Array(buffers[0]),b=new Uint8Array(buffers[1]);
  if(a.length!==b.length||a.subarray(0,header).some((v,i)=>v!==b[i]))throw Error('Refit changed population or record directory');
  const decode=(v,o,minX,minZ)=>{const n=v.getUint16(o+6,true),area=n<32768?n/2:2**(14+(n-32768)/2048),aspect=2**((v.getUint16(o+10,true)-32768)/2048);return{x:minX+v.getUint16(o,true)*.1,z:minZ+v.getUint16(o+2,true)*.1,h:v.getUint16(o+4,true)*.1,width:Math.sqrt(area*aspect),depth:Math.sqrt(area/aspect),angle:v.getUint16(o+12,true)/65536*Math.PI/2,area,offset:o}};
  const map=new Map();
  for(let tile=0;tile<nt;tile++){
    const d=12+tile*16,minX=ref.getInt32(d,true),minZ=ref.getInt32(d+4,true),off=ref.getUint32(d+8,true),count=ref.getUint32(d+12,true);
    if(minX>box.maxX||minZ>box.maxZ||minX+6553.5<box.minX||minZ+6553.5<box.minZ)continue;
    for(let i=0;i<count;i++){
      const o=off+i*14,x=decode(ref,o,minX,minZ);if(x.x<box.minX||x.x>box.maxX||x.z<box.minZ||x.z>box.maxZ)continue;
      if(ref.getUint16(o+4,true)!==active.getUint16(o+4,true)||ref.getInt16(o+8,true)!==active.getInt16(o+8,true))throw Error('Refit changed a vertical field');
      const key=Math.round(x.x)+','+Math.round(x.z);if(!map.has(key))map.set(key,[]);map.get(key).push({old:x,current:decode(active,o,minX,minZ),changed:a.subarray(o,o+14).some((v,i)=>v!==b[o+i])});
    }
  }
  const angleError=a=>Math.abs(Math.atan2(Math.sin(2*a),Math.cos(2*a)))/2;
  const sourceMatch=(r,s)=>{const shape=(w,d,a)=>Math.abs(r.width/w-1)<=.0031&&Math.abs(r.depth/d-1)<=.0031&&angleError(r.angle-a)<=Math.PI/180;return Math.abs(r.x-s.cx)<=.06&&Math.abs(r.z-s.cz)<=.06&&Math.abs(r.h-s.height)<=.06&&Math.abs(r.area/s.area-1)<=.01&&(shape(s.width,s.depth,s.angle)||shape(s.depth,s.width,s.angle+Math.PI/2))};
  const contains=(ring,x,z)=>{let inside=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i],dx=b[0]-a[0],dz=b[1]-a[1],len=dx*dx+dz*dz,t=len?Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/len)):0;
    if(Math.hypot(x-a[0]-t*dx,z-a[1]-t*dz)<=.06)return true;
    if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])inside=!inside;
  }return inside;};
  let refitted=0;
  const resolved=added.map(s=>{
    let match;
    for(let dx=-1;dx<=1&&!match;dx++)for(let dz=-1;dz<=1&&!match;dz++)match=(map.get((Math.round(s.cx)+dx)+','+(Math.round(s.cz)+dz))||[]).find(r=>sourceMatch(r.old,s));
    if(!match){if(s.mayDrop)return s;throw Error('Source record missing from the preserved reference '+s.h);}
    if(!match.changed)return s;
    const r=match.current;
    if(Math.abs(r.area/s.area-1)>.01||Math.min(angleError(r.angle-s.angle),angleError(r.angle-s.angle-Math.PI/2))>Math.PI/180||r.width<match.old.width*.5||r.depth<match.old.depth*.5||!contains(s.footprint,r.x,r.z))throw Error('Unbounded Microsoft refit '+s.h);
    refitted++;
    return{...s,cx:r.x,cz:r.z,width:r.width,depth:r.depth,angle:r.angle,sourceRectangle:{cx:s.cx,cz:s.cz,width:s.width,depth:s.depth,angle:s.angle},payloadOffset:r.offset};
  });
  return{added:resolved,refitted};
}
