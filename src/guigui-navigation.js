import * as T from 'three';
import {Octree} from 'three/addons/math/Octree.js';
import {Capsule} from 'three/addons/math/Capsule.js';
// One local-space navigation model; sphere clearance covers chassis and folded arms.
export function createGuiguiNavigation({world,rock,mouth,outward,radius=.30,boxes=[],extraBlocked=()=>false}){
 const tree=new Octree(),baked=new T.Group(),inv=new T.Matrix4();world.updateMatrixWorld(true);inv.copy(world.matrixWorld).invert();
 rock?.traverse(o=>{if(!o.isMesh||o.userData.isOutline)return;const g=o.geometry.clone();g.applyMatrix4(new T.Matrix4().copy(inv).multiply(o.matrixWorld));baked.add(new T.Mesh(g,new T.MeshBasicMaterial()));});
 const rockBounds=new T.Box3().setFromObject(baked);
 const sweep=new Capsule(),sweepBounds=new T.Box3();
 if(baked.children.length)tree.fromGraphNode(baked);baked.children.forEach(o=>{o.geometry.dispose();o.material.dispose();});
 const sphere=new T.Sphere(new T.Vector3(),radius+.025),ray=new T.Ray(),p=new T.Vector3(),dir=new T.Vector3(),expanded=boxes.map(b=>b.clone().expandByScalar(radius));
 const isTunnel=q=>{const d=q.clone().sub(mouth),depth=d.dot(outward);return depth>-.45&&depth<1.1&&d.addScaledVector(outward,-depth).length()<.055;};
 function free(q){
  if(!Number.isFinite(q.x+q.y+q.z))return false;
  if(expanded.some(b=>b.containsPoint(q)))return false;
  if(isTunnel(q))return true;
  const r=Math.hypot(q.x,q.z);
  if(r<1.84+radius&&q.y<.24+Math.min(radius,.23)&&q.y>-.10-Math.min(radius,.23))return false;
  if(rockBounds.isEmpty()||rockBounds.distanceToPoint(q)>radius)return true;
  sphere.center.copy(q);if(tree.sphereIntersect(sphere))return false;
  if(r<.001)return false;
  dir.set(-q.x/r,0,-q.z/r);ray.set(p.set(q.x/r*3,q.y,q.z/r*3),dir);
  const hit=tree.rayIntersect(ray);if(hit&&r<Math.hypot(hit.position.x,hit.position.z))return false;
  return true;
 }
 function clear(a,b){
  if(isTunnel(a)&&isTunnel(b))return true;if(extraBlocked(a,b))return false;
  // Test the full flight segment against narrow protruding slate edges.
  sweepBounds.makeEmpty().expandByPoint(a).expandByPoint(b).expandByScalar(radius);
  if(sweepBounds.intersectsBox(rockBounds)){
   sweep.start.copy(a);sweep.end.copy(b);sweep.radius=radius;
   if(tree.capsuleIntersect(sweep))return false;
  }
  const n=Math.max(1,Math.ceil(a.distanceTo(b)/.07));
  for(let i=0;i<=n;i++)if(!free(p.clone().lerpVectors(a,b,i/n)))return false;
  return true;
 }
 function nearest(q){if(free(q))return q.clone();let best=null,dist=Infinity;
  for(const d of [.10,.20,.32,.48,.68])for(let i=0;i<16;i++)for(const y of [0,.15,.32]){
   const a=i*Math.PI/8,c=q.clone().add(new T.Vector3(Math.sin(a)*d,y,Math.cos(a)*d));
   if(free(c)&&c.distanceToSquared(q)<dist){best=c;dist=c.distanceToSquared(q);}
  }return best;
 }
 function route(from,target){
  const to=nearest(target);if(!to)return [from.clone()];if(clear(from,to))return [from.clone(),to];
  const nodes=[from.clone(),to],ys=[from.y,to.y,.53,1.15,2.58,3.72].filter((y,i,a)=>a.findIndex(z=>Math.abs(z-y)<.08)===i);
  for(const y of ys)for(let i=0;i<16;i++){const a=i*Math.PI/8,q=new T.Vector3(Math.sin(a)*2.28,y,Math.cos(a)*2.28);if(free(q))nodes.push(q);}
  for(const y of [.55,1.15,1.8,2.58,3.72])for(const x of [-1.4,-.5,.7,1.35])for(const z of [1.05,1.55]){const q=new T.Vector3(x,y,z);if(free(q))nodes.push(q);}
  const costs=nodes.map(()=>Infinity),prev=nodes.map(()=>-1),done=new Set(),cache=new Map();costs[0]=0;
  for(let k=0;k<nodes.length;k++){
   let u=-1;for(let j=0;j<nodes.length;j++)if(!done.has(j)&&(u<0||costs[j]<costs[u]))u=j;
   if(u<0||!Number.isFinite(costs[u]))break;if(u===1)break;done.add(u);
   const near=nodes.map((q,j)=>({j,d:q.distanceTo(nodes[u])})).filter(o=>o.j!==u&&!done.has(o.j)).sort((a,b)=>a.d-b.d).slice(0,18);
   if(!near.some(o=>o.j===1))near.push({j:1,d:nodes[u].distanceTo(to)});
   for(const {j,d}of near){if(costs[u]+d>=costs[j])continue;const key=u<j?u+':'+j:j+':'+u;let ok=cache.get(key);if(ok===undefined){ok=clear(nodes[u],nodes[j]);cache.set(key,ok);}if(ok){costs[j]=costs[u]+d;prev[j]=u;}}
  }
  if(prev[1]<0)return [from.clone()];const result=[];for(let j=1;j>=0;j=prev[j])result.unshift(nodes[j]);
  // Remove redundant bends only if the whole swept segment remains clear.
  const simple=[result[0]];for(let i=0;i<result.length-1;){let j=result.length-1;while(j>i+1&&!clear(result[i],result[j]))j--;simple.push(result[j]);i=j;}return simple;
 }
 return {free,clear,nearest,route,get radius(){return radius},setRadius(value){radius=value;sphere.radius=value+.025;expanded.forEach((b,i)=>b.copy(boxes[i]).expandByScalar(value));}};
}
export function sampleRoute(points,u,out=new T.Vector3()){
 const lengths=points.slice(1).map((p,i)=>p.distanceTo(points[i])),total=lengths.reduce((a,b)=>a+b,0);let left=u*total;
 for(let i=0;i<lengths.length;i++){if(left<=lengths[i]||i===lengths.length-1)return out.lerpVectors(points[i],points[i+1],lengths[i]?Math.min(1,left/lengths[i]):1);left-=lengths[i];}return out.copy(points[0]);
}
