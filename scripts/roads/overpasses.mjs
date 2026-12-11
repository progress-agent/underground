// OSM layer supplies ordering, not elevation. Only a source-mapped road crossing
// needs the highway clearance fallback. Rail constraints use the drawn rail profile;
// canals retain their terrain chord and curated Thames decks retain their own datum.
export function roadOverpassConstraints(roads, ground, rails=[]) {
  const cells=new Map(), cell=200, out=new Map();
  for(const r of roads)if(!r.bridge&&!r.tunnel)for(let i=1;i<r.p.length;i++){
    const a=r.p[i-1],b=r.p[i];
    for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)
      for(let z=Math.floor(Math.min(a[1],b[1])/cell);z<=Math.floor(Math.max(a[1],b[1])/cell);z++){
        const key=x+','+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push({r,a,b});
      }
  }
  // Rail segments use the same spatial index. A railway above a road is
  // excluded by ordering before any height is considered.
  for(const rail of rails){const s={rail,a:rail.a,b:rail.b};
    for(let x=Math.floor(Math.min(s.a[0],s.b[0])/cell);x<=Math.floor(Math.max(s.a[0],s.b[0])/cell);x++)
      for(let z=Math.floor(Math.min(s.a[1],s.b[1])/cell);z<=Math.floor(Math.max(s.a[1],s.b[1])/cell);z++){
        const key=x+','+z;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(s);
      }
  }
  for(const r of roads)if((r.bridge||r.layer>0)&&!r.tunnel){
    const lengths=[0];for(let i=1;i<r.p.length;i++)lengths.push(lengths.at(-1)+Math.hypot(r.p[i][0]-r.p[i-1][0],r.p[i][1]-r.p[i-1][1]));
    const total=lengths.at(-1),hits=[];
    if(!total)continue;
    for(let i=1;i<r.p.length;i++){
      const a=r.p[i-1],b=r.p[i],dx=b[0]-a[0],dz=b[1]-a[1],seen=new Set();
      for(let x=Math.floor(Math.min(a[0],b[0])/cell);x<=Math.floor(Math.max(a[0],b[0])/cell);x++)
        for(let z=Math.floor(Math.min(a[1],b[1])/cell);z<=Math.floor(Math.max(a[1],b[1])/cell);z++)
          for(const s of cells.get(x+','+z)??[]){
            if(seen.has(s))continue;seen.add(s);
            if(s.rail ? (r.layer<s.rail.layer || (r.layer===s.rail.layer&&(r.layer!==0||!r.bridge))) : (!r.bridge||s.r.layer>=r.layer))continue;
            const ex=s.b[0]-s.a[0],ez=s.b[1]-s.a[1],den=dx*ez-dz*ex;
            if(Math.abs(den)<1e-8)continue;
            const ax=s.a[0]-a[0],az=s.a[1]-a[1],t=(ax*ez-az*ex)/den,u=(ax*dz-az*dx)/den;
            if(t<0||t>1||u<0||u>1)continue;
            const along=(lengths[i-1]+t*(lengths[i]-lengths[i-1]))/total;
            // Shared endpoints are a landing/junction, not a grade-separated crossing.
            if(along*total<3||(1-along)*total<3)continue;
            const px=a[0]+dx*t,pz=a[1]+dz*t;
            // Informed estimate: DMRB's 5.30m headroom + 0.70m deck depth.
            if(s.rail){
              // Informed estimate: 5.1m rail headroom (UK Parliament HL118,
              // 28 June 2017, citing NR/L2/TRK/2049) + the existing 0.7m deck
              // allowance. This is a model estimate, not a bridge survey.
              const y=s.rail.ya+(s.rail.yb-s.rail.ya)*u+5.8*5;
              const sine=Math.abs(den)/(Math.hypot(dx,dz)*Math.hypot(ex,ez));
              // Keep the clearance across the entire bed, including the
              // oblique carriageway footprint and one 6m bake sampling step.
              const cosine=Math.abs(dx*ex+dz*ez)/(Math.hypot(dx,dz)*Math.hypot(ex,ez));
              const span=(s.rail.halfWidth+(r.width+r.left+r.right)/2*cosine)/Math.max(sine,.05)+6;
              // Keep a metre for each landing, so a short mapped span cannot
              // quantise its high deck onto the same X/Z row as its ground end.
              const landing=1/total;
              hits.push({t:along,y,span:[Math.max(landing,along-span/total),Math.min(1-landing,along+span/total)],lowerRail:s.rail.id,point:[px,pz]});
            }else hits.push({t:along,y:ground(px,pz)+6*5,lowerWay:s.r.id});
          }
    }
    if(hits.length)out.set(r,hits);
  }
  return out;
}

// Profile changes must survive the bake's otherwise-uniform 6m sampling.
// In particular, an intersection 3m from a landing can fall between samples.
export function roadSegmentStops(start,length,total,step,constraints=[]) {
  const n=Math.max(1,Math.ceil(length/step)),stops=Array.from({length:n},(_,j)=>j/n);
  for(const c of constraints)if(c.lowerRail)for(const t of [c.t,...(c.span||[])]){
    const distance=t*total;
    if(distance>=start&&distance<start+length)stops.push((distance-start)/length);
  }
  return stops.sort((a,b)=>a-b).filter((t,i,a)=>!i||t-a[i-1]>1e-10);
}

export function overpassDatum(t,a,b,constraints=[]) {
  const chord=a+(b-a)*t;
  const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
  let y=chord;
  for(const c of constraints){
    if(c.lowerRail&&c.span){
      const [start,end]=c.span;
      const ramp=t<start?smooth(t/start):t>end?smooth((1-t)/(1-end)):1;
      y=Math.max(y,chord+Math.max(0,c.y-chord)*ramp);
      continue;
    }
    const extra=Math.max(0,c.y-(a+(b-a)*c.t));
    const ramp=Math.min(smooth(t/c.t),smooth((1-t)/(1-c.t)));
    y=Math.max(y,chord+extra*ramp);
  }
  return y;
}
