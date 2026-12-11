// OSM splits a continuous street into separate ways at side roads and tag
// changes. Give a compatible pair the same miter cross-section at that node,
// otherwise their independently normalised end rails leave a step or wedge.
// Widths/tags and the centreline remain unchanged. This is offline only.
export function joinRoadEnds(roads) {
  const nodes=new Map(),key=p=>p[0]+','+p[1];
  for(const r of roads){delete r.endNormals;if(r.tunnel||r.p.length<2)continue;
    for(const end of [0,1]){
      const i=end?r.p.length-1:0,p=r.p[i],q=r.p[end?i-1:1],l=Math.hypot(q[0]-p[0],q[1]-p[1]);if(l<1e-6)continue;
      const k=key(p),entry={r,end,dx:(q[0]-p[0])/l,dz:(q[1]-p[1])/l};
      if(!nodes.has(k))nodes.set(k,[]);nodes.get(k).push(entry);
    }
  }
  let joined=0;
  for(const ends of nodes.values()){
    const choices=new Map();
    for(const a of ends){let best=null,score=-Infinity;
      for(const b of ends){
        if(a===b||a.r===b.r||a.r.layer!==b.r.layer||a.r.bridge!==b.r.bridge||a.r.cls!==b.r.cls)continue;
        const dot=a.dx*b.dx+a.dz*b.dz;if(dot>-.5)continue;
        // A reversed source direction swaps the physical pavement sides.
        const reversed=a.end===b.end;
        if(Math.abs(a.r.width-b.r.width)>.001||Math.abs(a.r.left-b.r[reversed?'right':'left'])>.001||Math.abs(a.r.right-b.r[reversed?'left':'right'])>.001)continue;
        const same=(a.r.name&&a.r.name===b.r.name)||(a.r.ref&&a.r.ref===b.r.ref),s=-dot+(same?2:0);
        if(s>score){score=s;best=b;}
      }
      if(best)choices.set(a,best);
    }
    for(const [a,b] of choices)if(choices.get(b)===a){
      // a's forward tangent and the continuation's forward tangent.
      const sign=a.end?-1:1,tx=(a.dx-b.dx)*sign,tz=(a.dz-b.dz)*sign,l=Math.hypot(tx,tz),nx=-tz/l,nz=tx/l;
      const dot=nx*(-a.dz*sign)+nz*(a.dx*sign);
      if(dot<.5)continue; // bound pathological miters to twice the half-width
      (a.r.endNormals??=[null,null])[a.end]=[nx/dot,nz/dot];joined++;
    }
  }
  return joined/2;
}
export function roadNormal(r,p,a,b) {
  if(r.endNormals){for(const end of [0,1]){const q=r.p[end?r.p.length-1:0];if(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6&&r.endNormals[end])return r.endNormals[end];}}
  const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return[-dz/l,dx/l];
}
