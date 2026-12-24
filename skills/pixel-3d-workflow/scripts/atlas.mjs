/** Validate rectangular, exclusive UV charts. Never invent an island's color. */
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const req=(v,s)=>{if(!v)throw Error(s)}
export function inspect(data,repair=false){
 const {charts,coverage,palette,pixels,uv}=data
 const w=data.width??data.size,h=data.height??data.size
 const int=Number.isInteger
 req(int(w)&&int(h)&&w>0&&h>0&&w*h<=16777216,'invalid width/height')
 req(Array.isArray(charts)&&charts.length>0&&palette&&typeof palette==='object','missing palette or charts')
 const N=w*h
 req([coverage,pixels].every(a=>Array.isArray(a)&&a.length===N),'mask or pixel count')
 const owner=new Int32Array(N).fill(-1),ink=pixels.slice(),active=new Set(),q=[],seen=new Set()
 for(let [i,{id,x,y,w:a,h:b,pad=0}] of charts.entries()){
  req(typeof id==='string'&&id.length&&!seen.has(id),'missing or duplicate chart id')
  seen.add(id)
  req([x,y,a,b,pad].every(int)&&a>0&&b>0&&pad>=0&&x>=pad&&y>=pad&&x+a+pad<=w&&y+b+pad<=h,'bounds '+id)
  for(let j=y-pad;j<y+b+pad;j++)for(let k=x-pad;k<x+a+pad;k++){
   let n=k+j*w
   req(owner[n]===-1,'overlap at '+n+' in '+id)
   owner[n]=i
   if(coverage[n])req(j>=y&&j<y+b&&k>=x&&k<x+a,'padding marked as covered at '+n)
  }
 }
 let covered=0,holes=0,fixed=0
 const colors=new Set()
 for(let i=0;i<N;i++){
  req(coverage[i]===0||coverage[i]===1,'coverage must be 0 or 1')
  if(ink[i]!==null){
    req(typeof ink[i]==='string'&&Object.hasOwn(palette,ink[i])&&/^#[a-f0-9]{6}$/i.test(palette[ink[i]]),'bad color at '+i)
    colors.add(palette[ink[i]].toLowerCase())
  }
  if(data.mask)req(data.mask.length===N&&data.mask[i]===owner[i],'ownership mismatch '+i)
  if(!coverage[i])continue
  covered++
  req(owner[i]>=0,'unowned texel '+i)
  active.add(owner[i])
  if(ink[i]===null)holes++
  else q.push(i)
 }
 req(covered>0,'empty coverage')
 // Breadth-first fill is confined to connected covered texels of one chart.
 if(repair)for(let j=0;j<q.length;j++){
   const k=q[j]
   for(const n of [k-1,k+1,k-w,k+w]){
    if(n<0||n>=N||!coverage[n]||owner[n]!==owner[k]||ink[n]!==null||Math.abs(k%w-n%w)+Math.abs(Math.floor(k/w)-Math.floor(n/w))!==1)continue
    ink[n]=ink[k];fixed++;q.push(n)
   }
 }
 let missed=0,crossing=0,samples=0
 if(uv!==undefined){
  req(Array.isArray(uv)&&uv.length>0&&uv.length%6===0&&uv.every(x=>Number.isFinite(x)&&x>=0&&x<=1),'invalid triangle UV')
  for(let i=0;i<uv.length;i+=6){
    const [u,v,s,t,a,b]=uv.slice(i,i+6)
    req(Math.abs((s-u)*(b-v)-(t-v)*(a-u))>1e-12,'zero area UV triangle '+i/6)
    let chart=null
    for(let m=0;m<=10;m++)for(let n=0;n<=10-m;n++){
      const x=Math.min(w-1,Math.floor(w*(u+(s-u)*m/10+(a-u)*n/10)))
      const y=Math.min(h-1,Math.floor(h*(1-v-(t-v)*m/10-(b-v)*n/10)))
      const k=x+y*w
      if(owner[k]<0||ink[k]===null)missed++
      if(chart===null)chart=owner[k]
      if(chart!==owner[k])crossing++
      samples++
    }
  }
 }
 const summary={ok:holes===fixed&&!missed&&!crossing,charts:charts.length,withoutCenters:charts.length-active.size,colors:colors.size,covered,holes,fixed,unresolved:holes-fixed,samples,missed,crossing}
 return {summary,pixels:ink}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [input,out]=process.argv.slice(2)
  const d=JSON.parse(fs.readFileSync(input||0,'utf8'))
  const result=inspect(d,!!out)
  console.log(JSON.stringify(result.summary,null,2))
  if(!result.summary.ok)process.exitCode=1
  else if(out){
   const {map,stats,...base}=d
   fs.writeFileSync(out,JSON.stringify({...base,pixels:result.pixels}),{flag:'wx'})
  }
 }catch(e){console.error('INPUT: '+e.message);process.exitCode=2}
}
