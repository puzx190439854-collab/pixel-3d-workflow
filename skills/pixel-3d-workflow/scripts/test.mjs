import assert from 'node:assert/strict'
import {audit} from './check.mjs'
import {inspect} from './atlas.mjs'
import {unwrapStrip,packUV} from './three-tools.mjs'
const plane=(a,b,y)=>[[[a,y,a],[a,y,b],[b,y,b]],[[a,y,a],[b,y,b],[b,y,a]]]
const roof=[]
const corner=([x,z],k)=>[x*k,2-k*.4,z*k]
const v=[[-1,-1],[1,-1],[1,1],[-1,1]]
for(let i=0;i<4;i++){
 let a=v[i],b=v[(i+1)%4]
 const [p,q,r,s]=[corner(a,2),corner(b,2),corner(b,1),corner(a,1)]
 roof.push([p,q,r],[p,r,s])
}
const safe={tile:roof,beam:plane(-1,1,1.6),foot:plane(-.6,.6,1.6)}
const checks=[
 {id:'room',kind:'exclude',part:'tile',min:[-.9,1.61,-.9],max:[.9,3,.9],tolerance:.001},
 {id:'hips',kind:'topology',part:'tile',loops:2,sizes:[4,4],tolerance:1e-5},
 {id:'seat',kind:'support',part:'foot',base:'beam',xz:[[0,0],[.2,.2]],embed:.01,tolerance:.001}]
const run=extra=>audit({parts:{...safe,...extra},checks})
assert.equal(run().ok,true)
const clash=run({tile:[...roof,[[-3,1.8,-3],[3,1.8,-3],[0,1.8,3]]]})
assert.equal(clash.results[0].intrusions,1)
assert.equal(run({tile:roof.slice(1)}).results[1].ok,false)
assert.equal(run({tile:[...roof,roof[1]]}).results[1].ok,false)
assert.equal(run({tile:[roof[0].slice().reverse(),...roof.slice(1)]}).results[1].ok,false)
for(const h of [1.55,1.65])assert.equal(run({foot:plane(-.4,.4,h)}).results[2].ok,false)
assert.equal(run({base:[],beam:plane(-.1,.1,1.6)}).results[2].ok,false)
assert.throws(()=>run({tile:[]}))
assert.throws(()=>audit({parts:safe,checks:[]}))
const atlas={width:4,height:1,palette:{a:'#ff00ff',b:'#00ffff'},coverage:[1,1,1,1],pixels:['a',null,null,'b'],
 charts:[{id:'l',x:0,y:0,w:2,h:1},{id:'r',x:2,y:0,w:2,h:1}]}
assert.equal(inspect(atlas).summary.holes,2)
assert.deepEqual(inspect(atlas,true).pixels,['a','a','b','b'])
assert.equal(inspect({...atlas,pixels:['a',null,null,null]},true).summary.ok,false)
assert.throws(()=>inspect({...atlas,charts:[atlas.charts[0],{...atlas.charts[1],x:1}]}))
assert.throws(()=>inspect({...atlas,uv:[0,0,0,0,1,1]}))
const diagonal={...atlas,width:2,height:2,charts:[{id:'single',x:0,y:0,w:2,h:2}],coverage:[0,1,1,0],pixels:[null,'a',null,null]}
assert.equal(inspect(diagonal,true).summary.unresolved,1)
const rings=[0,2].map(y=>v.map(([x,z])=>[x,y,z]))
const strip=unwrapStrip(rings)
assert.deepEqual(strip.size,[2,8])
assert.equal(strip.positions.length,72)
const uv=packUV(strip.uv,{x:1,y:1,w:2,h:8},10)
assert.ok(uv.every(a=>a>0&&a<1))
if(!process.argv.includes('--example'))console.log('OK  roof, supports, topology, UV islands and loft strip')
if(process.argv.includes('--example'))console.log(JSON.stringify({parts:safe,checks},null,2))
