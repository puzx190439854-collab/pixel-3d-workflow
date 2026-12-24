// Receive THREE from the host. No duplicate library or WebGL context.
export function snapshot(T,nodes,frame=null){
 const root=new T.Matrix4(),m=new T.Matrix4(),p=new T.Vector3()
 if(frame){
  frame.updateWorldMatrix(true,false)
  if(Math.abs(frame.matrixWorld.determinant())<1e-15)throw Error('singular frame')
  root.copy(frame.matrixWorld).invert()
 }
 const parts=Object.create(null)
 for(const [key,node] of Object.entries(nodes)){
  node.updateWorldMatrix(true,true)
  let triangles=parts[key]=[]
  node.traverse(o=>{
   if(!o.isMesh)return
   if(o.isInstancedMesh||o.isSkinnedMesh||o.isBatchedMesh||o.morphTargetInfluences?.some(Boolean))throw Error('bake pose first: '+key)
   const g=o.geometry,a=g.getAttribute('position'),idx=g.getIndex(),r=g.drawRange
   const end=Math.min(idx?idx.count:a.count,r.start+r.count)
   if(r.start%3||end%3)throw Error('incomplete triangle list: '+key)
   m.multiplyMatrices(root,o.matrixWorld)
   function point(i){return p.fromBufferAttribute(a,idx?idx.getX(i):i).applyMatrix4(m).toArray()}
   for(let j=r.start;j<end;j+=3)triangles.push([point(j),point(j+1),point(j+2)])
  })
  if(!triangles.length)throw Error('no triangles: '+key)
 }
 return parts
}
export function orbit(T,target,radius,pose,aspect=1){
 const [yaw,pitch]=pose.map(a=>a*Math.PI/180)
 const w=radius*2.2*Math.max(1,aspect),h=w/aspect
 const cam=new T.OrthographicCamera(-w/2,w/2,h/2,-h/2,radius*.01,radius*9)
 cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(radius*4).add(target)
 cam.up.set(-Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),-Math.cos(yaw)*Math.sin(pitch))
 cam.lookAt(target);cam.updateMatrixWorld()
 return cam
}
export const views=[[0,17],[-32,21],[32,21],[90,10],[180,17],[0,65],[0,-12]]
export function capture(T,renderer,scene,target,radius,poses=views){
 if(!(radius>0)||renderer.getRenderTarget())throw Error('use positive radius and screen output')
 const {width,height}=renderer.domElement
 return poses.map(pose=>{
  const camera=orbit(T,target,radius,pose,width/height)
  renderer.render(scene,camera)
  const png=renderer.domElement.toDataURL('image/png')
  if(!png.startsWith('data:image/png;base64,'))throw Error('missing frame')
  return {pose,png}
 })
}
// Cut a closed ring strip at index zero. Return side wall triangles, UVs and size in art units.
export function unwrapStrip(rings){
 const m=rings.length,n=rings[0]?.length
 if(m<2||!(n>=3)||rings.some(row=>row.length!==n||row.some(v=>v.length!==3||!v.every(Number.isFinite))))throw Error('invalid rings')
 function lengths(k,count,f){
  const L=[0]
  for(let i=0;i<k;i++){
   let d=0
   for(let j=0;j<count;j++){
    const [a,b]=f(i,j),l=Math.hypot(...a.map((x,t)=>x-b[t]))
    if(!(l>1e-10))throw Error('collapsed segment')
    d+=l/count
   }
   L.push(L.at(-1)+d)
  }
  return L
 }
 const u=lengths(m-1,n,(i,j)=>[rings[i][j],rings[i+1][j]])
 const v=lengths(n,m,(j,i)=>[rings[i][j],rings[i][(j+1)%n]])
 const size=[u.at(-1),v.at(-1)],positions=[],uv=[]
 for(let i=0;i<m-1;i++)for(let j=0;j<n;j++){
  for(let [x,y] of [[i,j],[i+1,j],[i+1,j+1],[i,j],[i+1,j+1],[i,j+1]]){
   positions.push(...rings[x][y%n]);uv.push(u[x]/size[0],v[y]/size[1])
  }
 }
 return {size,positions,uv}
}
export function packUV(uv,{x,y,w,h},W,H=W){
 if(![x,y,w,h,W,H].every(Number.isInteger)||x<0||y<0||w<1||h<1||x+w>W||y+h>H||uv.length%6||!uv.every(a=>a>=0&&a<=1))throw Error('bad atlas rectangle or UV')
 return uv.map((a,i)=>i%2?1-(y+.1+a*(h-.2))/H:(x+.1+a*(w-.2))/W)
}
