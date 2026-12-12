(()=>{
const X0=164,Y0=268,X1=608,Y1=606;
const round=x=>Math.round(x*1000)/1000;
const key=p=>p.join(',');
const bound=(p,q)=>[(p[0]===X0&&q[0]===X0)||(p[0]===X1&&q[0]===X1),(p[1]===Y0&&q[1]===Y0)||(p[1]===Y1&&q[1]===Y1)].some(Boolean);
function clipHex(col,row) {
  // The lattice points use exact integer keys before conversion to native SVG units.
  let poly=[[2,0],[1,1],[-1,1],[-2,0],[-1,-1],[1,-1]].map(([u,v])=>[8+(3*col+2+u)*3,4+(2*row+(col&1)+1+v)*3*Math.sqrt(3)]);
  for(const [i,b,sgn] of [[0,X0,1],[0,X1,-1],[1,Y0,1],[1,Y1,-1]]) {
    const next=[];
    for(let n=0;n<poly.length;n++){
      const p=poly[n],q=poly[(n+1)%poly.length];
      const inside=(p[i]-b)*sgn>=0;
      if(inside)next.push(p);
      if(inside!==((q[i]-b)*sgn>=0)){
        const t=(b-p[i])/(q[i]-p[i]),out=p.map((a,k)=>a+(q[k]-a)*t);out[i]=b;next.push(out);
      }
    }
    poly=next;
  }
  return poly.map(p=>p.map(round)).filter((p,n,a)=>key(p)!==key(a[(n+1)%a.length]));
}
function distance(p,a,b) {
  const x=b[0]-a[0],y=b[1]-a[1],t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)));
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y);
}
function simplify(v,tol) {
  if(v.length<3)return v;
  let i=0,dist=0;
  for(let n=1;n<v.length-1;n++){const d=distance(v[n],v[0],v.at(-1));if(d>dist){dist=d;i=n}}
  if(dist<=tol)return [v[0],v.at(-1)];
  return [...simplify(v.slice(0,i+1),tol).slice(0,-1),...simplify(v.slice(i),tol)];
}
const mix=(a,b,t)=>a.map((x,i)=>round(x+(b[i]-x)*t));
function smoothed(points,wall) {
  if(wall)return points.filter((p,i)=>!i||i===points.length-1||p[0]===X0&&p[1]===Y0||p[0]===X1&&p[1]===Y0||p[0]===X0&&p[1]===Y1||p[0]===X1&&p[1]===Y1);
  let p=simplify(points,2.1);
  // Cut corners on the common arc before either owner's ring is created.
  for(let n=0;n<2;n++){
    const s=[p[0]];
    for(let i=1;i<p.length;i++)s.push(mix(p[i-1],p[i],.23),mix(p[i-1],p[i],.77));
    s.push(p.at(-1));p=s;
  }
  return simplify(p,.18);
}
function geometry(cells) {
  const mesh=new Map();
  for(const [k,owner] of Object.entries(cells)){
    const [col,row]=k.split(',').map(Number);
    if(col<15||col>68||row<23||row>60)continue;
    const poly=clipHex(col,row);
    if(poly.length<3)continue;
    for(let i=0;i<poly.length;i++){
      const u=poly[i],v=poly[(i+1)%poly.length],a=key(u),b=key(v);
      const id=a<b?a+';'+b:b+';'+a,prior=mesh.get(id);
      if(prior){


        if(prior.left===owner)mesh.delete(id);else prior.right=owner;
      }else mesh.set(id,{u,v,left:owner,right:''});
    }
  }
  const groups=new Map(),arcs=[];
  for(const edge of mesh.values()){
    if(edge.right && edge.right<edge.left){
      [edge.left,edge.right]=[edge.right,edge.left];[edge.u,edge.v]=[edge.v,edge.u];
    }
    const wall=bound(edge.u,edge.v),k=edge.left+';'+edge.right+';'+wall;
    if(!groups.has(k))groups.set(k,{a:edge.left,b:edge.right,wall,edges:[]});
    groups.get(k).edges.push(edge);
  }
  for(const {a,b,wall,edges} of groups.values()){
    const from=new Map(edges.map(e=>[key(e.u),e])),ends=new Set(edges.map(e=>key(e.v)));

    function trace(e){
      const poly=[e.u];
      while(e && from.delete(key(e.u))){poly.push(e.v);e=from.get(key(e.v))}
      arcs.push({a,b,p:smoothed(poly,wall)});
    }
    for(const e of edges)if(!ends.has(key(e.u)))trace(e);
    while(from.size)trace(from.values().next().value);
  }
  const rings=new Map(),edges=[];
  const str=(p)=>p.map(v=>v.map(round).join(',')).join(' ');
  for(const arc of arcs){
    const {a,b,p}=arc;
    for(const [owner,v] of [[a,p],[b,[...p].reverse()]]){
      if(!owner)continue;
      if(!rings.has(owner))rings.set(owner,new Map());
      const map=rings.get(owner);map.set(key(v[0]),v);
    }
    if(b)edges.push({a,b,d:'M'+str(p)});
  }
  const domains=[];
  for(const [id,pool] of rings){
    const d=[];
    while(pool.size){
      const start=pool.keys().next().value,pts=[];let p=pool.get(start);
      while(p){pool.delete(key(p[0]));pts.push(...p.slice(0,-1));const end=key(p.at(-1));if(end===start)break;p=pool.get(end)}
      d.push('M'+str(pts)+'Z');
    }
    domains.push({id,d:d.join('')});
  }
  return {domains,edges};
}

const cache=new WeakMap();
window.JING_FROM_TERRITORY=territory=>{if(!cache.has(territory)){const ids=Object.fromEntries(Object.entries(territory).map(([k,v])=>[k,v.cityId]));cache.set(territory,geometry(ids));}return cache.get(territory)};
})();
