import * as THREE from 'three';
// Use the original flat top outline instead of the ray grid's stair-step edge.
export function smoothGroundSnowBoundary(source,worldInverse,base,edgeVertices){
 const points=[],p=new THREE.Vector3();let top=-Infinity;
 source.traverse(o=>{
  if(!o.isMesh||o.userData.isOutline||!o.geometry?.attributes.position)return;
  const pos=o.geometry.attributes.position;
  for(let i=0;i<pos.count;i++){p.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).applyMatrix4(worldInverse);top=Math.max(top,p.y);points.push([p.x,p.y,p.z]);}
 });
 const unique=new Map();for(const [x,y,z] of points)if(y>top-.008)unique.set(x.toFixed(5)+','+z.toFixed(5),[x,z]);
 const list=[...unique.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);if(list.length<3)return;
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const half=arr=>{const h=[];for(const a of arr){while(h.length>=2&&cross(h.at(-2),h.at(-1),a)<=0)h.pop();h.push(a);}return h;};
 const lower=half(list),upper=half([...list].reverse());lower.pop();upper.pop();const hull=lower.concat(upper);
 for(const i of edgeVertices){
  const x=base[i*3],z=base[i*3+2];let best=Infinity,bx=x,bz=z;
  for(let j=0;j<hull.length;j++){
   const a=hull[j],b=hull[(j+1)%hull.length],dx=b[0]-a[0],dz=b[1]-a[1];
   const t=THREE.MathUtils.clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1),0,1),px=a[0]+t*dx,pz=a[1]+t*dz,d=(px-x)**2+(pz-z)**2;
   if(d<best){best=d;bx=px;bz=pz;}
  }
  base[i*3]=bx;base[i*3+2]=bz;
 }
}
