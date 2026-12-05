import * as THREE from 'three';
const clamp=THREE.MathUtils.clamp;
const smooth=(a,b,t)=>{const k=clamp((t-a)/(b-a),0,1);return k*k*(3-2*k);};
const out=k=>1-Math.pow(1-k,4);
// Each pose is a reversible function of progress. The same meshes survive travel.
export function createOpening(hero,kind){
 hero.updateWorldMatrix(true,true);
 const parts=[];hero.traverse(o=>{if(o.isMesh&&!o.userData.isOutline)parts.push(o);});
 const labels=parts.filter(o=>o.userData.isWorkLabel),rigs=[];
 const matrix=o=>new THREE.Matrix4().copy(hero.matrixWorld).invert().multiply(o.matrixWorld);
 const box=o=>{o.updateWorldMatrix(true,false);o.geometry.computeBoundingBox();return o.geometry.boundingBox.clone().applyMatrix4(matrix(o));};
 const action=a=>parts.filter(o=>o.userData.utopiaAction===a);
 const hinge=(o,fallback)=>o.userData.utopiaHinge?new THREE.Vector3().fromArray(o.userData.utopiaHinge).applyMatrix4(matrix(o)):fallback;
 function pivot(objects,point,axis,angle,start,end,scale=false){
  if(!objects.length)return;
  const g=new THREE.Group();hero.add(g);g.position.copy(point);g.updateWorldMatrix(true,false);objects.forEach(o=>g.attach(o));
  rigs.push({g,objects,axis,angle,start,end,scale});
 }
 const x=new THREE.Vector3(1,0,0),y=new THREE.Vector3(0,1,0),z=new THREE.Vector3(0,0,1);
 if(kind==='book'){
  const cover=action('book-cover'),b=new THREE.Box3();cover.forEach(o=>b.union(box(o)));
  if(cover.length)pivot(cover,hinge(cover[0],new THREE.Vector3(b.max.x,b.min.y,b.max.z)),y,2.78,.18,.48);
  // Multi-material leaves share one authored hinge and turn as one sheet.
  const leaves=new Map();for(const o of action('book-page')){const i=o.userData.utopiaIndex||0;if(!leaves.has(i))leaves.set(i,[]);leaves.get(i).push(o);}
  for(const [i,leaf] of leaves){const b=box(leaf[0]);pivot(leaf,hinge(leaf[0],new THREE.Vector3(b.max.x,b.min.y,b.max.z)),y,2.63-i*.018,.36+i*.045,.55+i*.045);}
 }else if(kind==='tape'){
  const spools=parts.filter(o=>/S3 ivory spool/.test(o.name));
  for(const spool of spools){const c=box(spool).getCenter(new THREE.Vector3());const members=parts.filter(o=>/S3 (ivory spool|wound magnetic tape|spindle tooth|spindle aperture)/.test(o.name)&&spools.every(other=>box(o).getCenter(new THREE.Vector3()).distanceToSquared(c)<=box(o).getCenter(new THREE.Vector3()).distanceToSquared(box(other).getCenter(new THREE.Vector3()))+1e-10));pivot(members,c,z,Math.PI*8,0,1);}
 }else if(kind==='can'){
  // Blender-authored morph bends only the free loop; the rivet stays fixed.
  for(const o of action('can-bend')){const index=o.morphTargetDictionary?.Tab_Bend;if(index!==undefined)rigs.push({morph:o,index,start:.32,end:.9});}
 }else if(kind==='pouch'){
  const body=parts.filter(o=>!o.userData.isWorkLabel);const b=new THREE.Box3();body.forEach(o=>b.union(box(o)));pivot(body,b.getCenter(new THREE.Vector3()),z,0,.06,.9,true);
 }else if(kind==='capsule'){
  const top=action('capsule-top'),dome=top.find(o=>/clear capsule dome/.test(o.name));if(dome){const b=box(dome);pivot(top,new THREE.Vector3((b.min.x+b.max.x)/2,b.min.y,b.min.z),x,-1.85,0,1);}
 }
 const api={duration:kind==='book'?1.65:kind==='can'?1.35:1.1,progress:0,count:rigs.length,
  tick(t){api.progress=clamp(t,0,1);for(const label of labels)label.visible=t<.015;
   for(const r of rigs){if(r.morph){r.morph.morphTargetInfluences[r.index]=smooth(r.start,r.end,t);continue;}const k=kind==='capsule'?out(clamp(t,0,1)):smooth(r.start,r.end,t);r.g.quaternion.setFromAxisAngle(r.axis,r.angle*k);r.g.scale.set(1,1,r.scale?1-.78*k:1);for(const o of r.objects)if(o.userData.utopiaAction==='book-page')o.visible=t>.01;}
  },reset(){api.tick(0);},
  facing(t,mix=0){const k=smooth(0,.25,t);return {weight:k,yaw:kind==='book'?Math.PI/4:kind==='can'?0:null,pitch:kind==='can'?.48*(1-mix):kind==='book'?.04:null};}
 };return api;
}
