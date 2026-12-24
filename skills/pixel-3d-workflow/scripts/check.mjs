/** A snapshot must be triangulated in one Y-up frame. Units are those of the input. */
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
const finite=Number.isFinite, int=Number.isInteger
const vec=v=>Array.isArray(v)&&v.length===3&&v.every(finite)
function need(x,why){if(!x)throw Error(why)}
const length=v=>Math.hypot(...v)
const minus=(a,b)=>a.map((x,i)=>x-b[i])
const mix=(a,b,t)=>a.map((x,i)=>x+t*(b[i]-x))
function area2(a,b,c){
 const [i,j,k]=minus(b,a),[u,v,w]=minus(c,a)
 return Math.hypot(j*w-k*v,k*u-i*w,i*v-j*u)
}
function validate(mesh,name){
 need(Array.isArray(mesh)&&mesh.length,'missing/empty part '+name)
 for(const [i,t] of mesh.entries())need(Array.isArray(t)&&t.length===3&&t.every(vec)&&area2(...t)>1e-12,'invalid or degenerate triangle '+name+' #'+i)
 return mesh
}
// Sutherland-Hodgman in 3D. A triangle can cross the box with all three vertices outside.
function clip(poly,k,b,s){
 const out=[]
 for(let i=0;i<poly.length;i++){
  const a=poly[i],p=poly[(i+1)%poly.length],aIn=s*(a[k]-b)>=0,pIn=s*(p[k]-b)>=0
  if(aIn)out.push(a)
  if(aIn!==pIn)out.push(mix(a,p,(b-a[k])/(p[k]-a[k])))
 }
 return out
}
function noEntry(tris,c,tol){
 let {min:lo,max:hi}=c
 need(vec(lo)&&vec(hi)&&lo.every((n,i)=>hi[i]-n>2*tol),'bad clearance bounds')
 const hits=[]
 for(const [index,t] of tris.entries()){
  let p=t
  for(let k=0;k<3&&p.length;k++){
   p=clip(p,k,lo[k]+tol,1)
   p=clip(p,k,hi[k]-tol,-1)
  }
  if(p.length>2&&p.slice(2).some((v,j)=>area2(p[0],p[j+1],v)>1e-12)){
   const witness=p[0].map((_,k)=>p.reduce((s,v)=>s+v[k],0)/p.length)
   if(witness.every((x,k)=>x>lo[k]+tol&&x<hi[k]-tol))hits.push({index,witness})
  }
 }
 return {ok:!hits.length,triangles:tris.length,intrusions:hits.length,first:hits[0]}
}
function height(tris,x,z,top){
 let y=top?-Infinity:Infinity
 for(let [[a,b,d],[u,v,w],[p,q,r]] of tris){
  const det=(u-a)*(r-d)-(p-a)*(w-d)
  if(Math.abs(det)<1e-12)continue
  const m=((x-a)*(r-d)-(p-a)*(z-d))/det,n=((u-a)*(z-d)-(x-a)*(w-d))/det
  if(m>=-1e-8&&n>=-1e-8&&m+n<=1+1e-8)y=(top?Math.max:Math.min)(y,b+(v-b)*m+(q-b)*n)
 }
 return y
}
function support(foot,base,c,tol){
 const {xz,embed=0}=c
 need(finite(embed)&&embed>=0&&Array.isArray(xz)&&xz.length,'need samples and nonnegative embed')
 const gaps=[],faults=[]
 for(let v of xz){
  need(Array.isArray(v)&&v.length===2&&v.every(finite),'invalid support probe')
  const a=height(foot,...v,false),b=height(base,...v,true),gap=a-b
  if(!finite(a)||!finite(b))faults.push({xz:v,reason:!finite(a)?'no foot':'no bearing'})
  else{
   gaps.push(gap)
   if(gap>tol||gap< -embed-tol)faults.push({xz:v,reason:gap>tol?'floating':'sunk',gap})
  }
 }
 return {ok:!faults.length,probes:xz.length,range:gaps.length?[Math.min(...gaps),Math.max(...gaps)]:null,failures:faults.length,first:faults[0]}
}
// Build the geometric edge graph after welding UV splits. Keep only actual rims.
function topology(tris,c,eps){
 const points=[],bins=new Map(),edges=new Map(),neighbors=new Map(),rims=new Map()
 const add=(m,a,b)=>{if(!m.has(a))m.set(a,new Set());m.get(a).add(b)}
 function weld(p){
  const [x,y,z]=p.map(v=>Math.floor(v/eps))
  for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)for(let k=z-1;k<=z+1;k++){
   for(const q of bins.get([i,j,k].join())||[])if(length(minus(points[q],p))<=eps)return q
  }
  const id=points.push(p)-1;add(bins,[x,y,z].join(),id);return id
 }
 let collapsed=0
 for(const t of tris){
  const ids=t.map(weld)
  if(new Set(ids).size!==3){collapsed++;continue}
  for(let i=0;i<3;i++){
   const a=ids[i],b=ids[(i+1)%3],key=a<b?a+'_'+b:b+'_'+a
   if(!edges.has(key))edges.set(key,[])
   edges.get(key).push([a,b]);add(neighbors,a,b);add(neighbors,b,a)
  }
 }
 let nonManifold=0,winding=0,open=0
 for(const pairs of edges.values()){
  const [a,b]=pairs[0]
  if(pairs.length===1){open++;add(rims,a,b);add(rims,b,a)}
  else if(pairs.length>2)nonManifold++
  else if(a===pairs[1][0])winding++
 }
 function groups(m){
  const seen=new Set(),parts=[]
  for(const key of m.keys())if(!seen.has(key)){
   const queue=[key];seen.add(key)
   for(const v of queue)for(const u of m.get(v))if(!seen.has(u)){queue.push(u);seen.add(u)}
   parts.push(queue)
  }
  return parts
 }
 const comps=groups(neighbors).length,loops=groups(rims),branched=[...rims.values()].filter(s=>s.size!==2).length
 const sizes=loops.map(l=>l.length).sort((a,b)=>a-b)
 need(int(c.loops)&&c.loops>=0&&int(c.components??1)&&(c.components??1)>0,'set expected loops/components')
 if(c.sizes!==undefined)need(Array.isArray(c.sizes)&&c.sizes.length===c.loops&&c.sizes.every(i=>int(i)&&i>=3),'bad rim sizes')
 const match=!c.sizes||[...c.sizes].sort((a,b)=>a-b).join()===sizes.join()
 return {ok:!collapsed&&!nonManifold&&!branched&&!winding&&match&&loops.length===c.loops&&comps===(c.components??1),components:comps,loops:loops.length,sizes,open,nonManifold,winding,collapsed,branched}
}
export function audit({parts,checks}){
 need(parts&&typeof parts==='object'&&Array.isArray(checks)&&checks.length,'missing parts or checks')
 const names=new Set(),used=new Set()
 function get(n){
  need(typeof n==='string'&&Object.hasOwn(parts,n),'unknown part '+n)
  if(!used.has(n)){validate(parts[n],n);used.add(n)}
  return parts[n]
 }
 const results=checks.map(c=>{
  const {id,kind,part,tolerance:tol}=c
  need(typeof id==='string'&&id.trim()&&!names.has(id),'missing or duplicate check id')
  names.add(id);need(finite(tol)&&tol>=0,'set tolerance for '+id)
  const tri=get(part)
  let result
  if(kind==='exclude')result=noEntry(tri,c,tol)
  else if(kind==='support'){need(part!==c.base,'foot equals base');result=support(tri,get(c.base),c,tol)}
  else if(kind==='topology'){need(tol>0,'positive weld tolerance required');result=topology(tri,c,tol)}
  else throw Error('unsupported check '+kind)
  return {id,kind,part,...result}
 })
 return {ok:results.every(r=>r.ok),unchecked:Object.keys(parts).filter(n=>!used.has(n)),results}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const report=audit(JSON.parse(readFileSync(process.argv[2]||0,'utf8')))
  console.log(JSON.stringify(report,null,2));process.exitCode=report.ok?0:1
 }catch(e){console.error('INPUT: '+e.message);process.exitCode=2}
}
