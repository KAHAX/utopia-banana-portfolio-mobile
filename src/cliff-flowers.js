import * as THREE from 'three';
import {createFlowerStroke} from './flower-stroke.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const loadCliffFlowerAsset=()=>new GLTFLoader().loadAsync(new URL('models/cliff-bloom-v125.glb',document.baseURI).href);
const UP=new THREE.Vector3(0,1,0);
// Coordinated outer / inner / corona colours: no candy-pink monochrome rosette.
const PALETTES=[
 [0x818be1,0xb8d5ec,0xdde9b0], // periwinkle / glacier / chartreuse
 [0x64b9af,0xc5dfb4,0xeee4ad], // jade / celadon / parchment
 [0xc58a78,0xe8c7aa,0x9ba9d6], // muted copper / apricot / lilac
 [0xd6ddae,0xf1e8c7,0x79b8bf], // citron / ivory / teal
 [0xa48dce,0xd1bcd9,0xaddbd4], // iris / mauve / sea glass
];
const smooth=(a,b,x)=>THREE.MathUtils.smoothstep(x,a,b);

// Original interaction implementation: fixed rock anchor + recorded pointer stroke + growing stem.
// Petals, their morph poses, foliage and stem topology are authored in Blender.
export function createCliffFlowers({world,asset,mobile=false,onActivity=()=>{},onChange=()=>{}}){
 const root=new THREE.Group();root.name='Cliff garden';world.add(root);
 const rocks=[],occluders=[];
 world.traverse(o=>{
  if(!o.isMesh||o.userData.isOutline)return;
  const mats=Array.isArray(o.material)?o.material:[o.material];
  if(mats.some(m=>m?.name==='V4 rock - triplanar AI texture'))rocks.push(o);
  if(!mats.every(m=>m?.transparent&&m.opacity<.15))occluders.push(o);
 });
 const templates={};asset.scene.updateMatrixWorld(true);
 asset.scene.traverse(o=>{if(!o.isMesh)return;
  const g=o.geometry.clone(),linear=new THREE.Matrix3().setFromMatrix4(o.matrixWorld),normal=new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
  for(const [kind,arrays] of Object.entries(g.morphAttributes))for(const a of arrays){
   const v=new THREE.Vector3();for(let i=0;i<a.count;i++){
    v.fromBufferAttribute(a,i);if(kind==='position'){if(g.morphTargetsRelative)v.applyMatrix3(linear);else v.applyMatrix4(o.matrixWorld);}else v.applyMatrix3(normal).normalize();a.setXYZ(i,v.x,v.y,v.z);
   }
  }
  g.applyMatrix4(o.matrixWorld);templates[o.name]={geometry:g,material:o.material};
 });
 const sharedGreen=new THREE.MeshStandardMaterial({color:0x529b8b,roughness:.55,side:THREE.DoubleSide,vertexColors:true});
 const sharedStem=sharedGreen.clone();sharedStem.vertexColors=false;
 const sharedGold=new THREE.MeshStandardMaterial({color:0xe2e5b4,roughness:.5,emissive:0x98baa8,emissiveIntensity:.08});
 let serial=0,time=0,shadowTime=0,activityTime=0,active=null,dragPlane=new THREE.Plane(),grabOffset=new THREE.Vector3();
 const flowers=[],limit=mobile?5:8;
 const tmp=new THREE.Vector3(),normalMatrix=new THREE.Matrix3();
 const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
 const localPoint=p=>world.worldToLocal(p.clone());

 function pick(ray){
  world.updateWorldMatrix(true,true);
  const heads=flowers.filter(f=>!f.dying).flatMap(f=>f.head.children.filter(o=>o.isMesh));
  const fh=ray.intersectObjects(heads,false)[0];
  const rh=ray.intersectObjects(rocks.filter(visible),false)[0];
  const h=fh&&(!rh||fh.distance<rh.distance)?fh:rh;if(!h)return null;
  // Respect the pipe, snow edge, machines and animals in front of the rock.
  const near=ray.intersectObjects(occluders.filter(visible),false).find(x=>!x.object.userData.isOutline);
  if(near&&near.distance<h.distance-.015)return null;
  if(fh===h)return {flower:h.object.userData.flower,point:h.point};
  normalMatrix.getNormalMatrix(h.object.matrixWorld);const n=h.face.normal.clone().applyMatrix3(normalMatrix).normalize();
  const inv=world.matrixWorld.clone().invert();n.transformDirection(inv);
  // Prefer the outward rock normal, rejecting the island underside.
  if(n.y<-.72)return null;
  return {point:h.point,anchor:localPoint(h.point),normal:n};
 }
 function makeMesh(name,material){const t=templates[name];if(!t)throw new Error('Missing flower part: '+name);return new THREE.Mesh(t.geometry,material);}
 function create(anchor,normal){
  if(flowers.filter(f=>!f.dying).length>=limit){const old=flowers.find(f=>!f.dying);old.dying=true;old.fade=1;}
  const group=new THREE.Group();root.add(group);const head=new THREE.Group();group.add(head);
  const palette=PALETTES[serial++%PALETTES.length],materials=[];
  for(let i=0;i<3;i++){
   const color=new THREE.Color(palette[i]);
   const m=new THREE.MeshPhysicalMaterial({color,vertexColors:true,roughness:.48,metalness:0,sheen:.45,sheenColor:new THREE.Color(0xd7e2e6),side:THREE.DoubleSide,emissive:color,emissiveIntensity:.035});materials.push(m);
   const p=makeMesh('Petals_'+i,m);p.userData.layer=i;p.scale.set(1+(serial%3-1)*.07,1,1+(serial%2)*.07);head.add(p);
  }
  head.add(makeMesh('Calyx',sharedStem));const pollen=makeMesh('Pollen',sharedGold);head.add(pollen);
  const stem=makeMesh('Stem',sharedStem);stem.geometry=stem.geometry.clone();group.add(stem);
  const stemBase=stem.geometry.attributes.position.array.slice();
  const leaves=[];for(let i=0;i<(mobile?8:12);i++){const l=makeMesh('Leaf',sharedGreen);group.add(l);leaves.push(l);}
  const rest=anchor.clone().addScaledVector(normal,.24).add(new THREE.Vector3(0,.24,0));
  const tip=anchor.clone().addScaledVector(normal,.025);
  const stroke=createFlowerStroke(anchor);stroke.append(tip);
  const ringCount=97,ringPoints=Array.from({length:ringCount},()=>new THREE.Vector3()),ringRot=Array.from({length:ringCount},()=>new THREE.Quaternion());
  const f={group,head,stem,stemBase,leaves,pollen,materials,stroke,ringPoints,ringRot,visibleLength:0,anchor:anchor.clone(),normal:normal.clone(),tip,target:rest.clone(),rest,
   petalPose:[0,0,0],petalVelocity:[0,0,0],open:0,openWant:0,age:0,phase:Math.random()*6.28,dying:false,fade:1,moved:0,existing:false};
  head.traverse(o=>{if(o.isMesh){o.userData.flower=f;o.userData.noOutline=true;o.castShadow=true;o.receiveShadow=true;}});
  stem.castShadow=true;stem.receiveShadow=true;stem.frustumCulled=false;
  leaves.forEach(l=>{l.castShadow=true;l.receiveShadow=true;});
  flowers.push(f);return f;
 }
 function safeTarget(f,p,ray){
  const d=p.clone().sub(f.anchor);const side=d.dot(f.normal);
  if(side<.09){
   // Push toward the viewer along this same ray: preserve the pointer's screen position.
   const toward=ray.ray.direction.clone().negate().transformDirection(world.matrixWorld.clone().invert());
   const outward=toward.dot(f.normal);
   if(outward>.08)d.addScaledVector(toward,(.09-side)/outward);
  }
  d.clampLength(.02,3.2);const q=f.anchor.clone().add(d);
  // Broad reach limit only: do not flatten the drawn route to street height.
  return q;
 }
 function begin(ray,camera){
  const hit=pick(ray);if(!hit)return false;
  active=hit.flower||create(hit.anchor,hit.normal);active.existing=!!hit.flower;active.moved=0;
  const w=world.localToWorld(active.tip.clone());
  dragPlane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()),w);
  const at=ray.ray.intersectPlane(dragPlane,new THREE.Vector3());
  grabOffset.copy(at?w.clone().sub(at):new THREE.Vector3());
  active.target.copy(active.tip);active.grabStart=active.tip.clone();onActivity();return true;
 }
 function move(ray){
  if(!active)return;
  const p=ray.ray.intersectPlane(dragPlane,tmp);if(!p)return;
  const q=safeTarget(active,localPoint(p.clone().add(grabOffset)),ray);
  active.moved=Math.max(active.moved,q.distanceTo(active.grabStart));active.target.copy(q);
  active.stroke.append(q);onActivity();
 }
 function release(cancel=false){
  if(!active)return;const f=active;active=null;
  if(cancel){if(!f.existing)f.dying=true;return;}
  if(!f.existing&&f.moved<.17){f.dying=true;return;}
  f.rest.copy(f.target);f.openWant=f.existing&&f.moved<.17?(f.openWant>.5?0:1):1;
  onActivity();
 }
 function curve(f,t,out){
  const length=f.visibleLength*(f.dying?f.fade:1);
  f.stroke.point(t*length,out);
  // Wind moves the whole existing route gently; it never straightens the bends.
  const weight=Math.sin(t*Math.PI*.5)*(active===f?.15:1);
  out.addScaledVector(f.normal,Math.sin(time*1.5-t*2+f.phase)*.007*weight);
  return out;
 }
 function pose(f){
  const pos=f.stem.geometry.attributes.position,norm=f.stem.geometry.attributes.normal;
  const tangent=new THREE.Vector3(),previous=new THREE.Vector3(),q=new THREE.Quaternion(),offset=new THREE.Vector3();
  const leafX=new THREE.Vector3(),leafY=new THREE.Vector3(),leafZ=new THREE.Vector3(),leafFrame=new THREE.Matrix4();
  const rings=f.ringPoints,rot=f.ringRot;
  for(let r=0;r<rings.length;r++)curve(f,r/(rings.length-1),rings[r]);
  // Parallel transport keeps the tube and foliage from flipping at a tight turn.
  for(let r=0;r<rings.length;r++){
   tangent.subVectors(rings[Math.min(r+1,rings.length-1)],rings[Math.max(0,r-1)]);
   if(tangent.lengthSq()<1e-10)tangent.copy(r?previous:f.normal);tangent.normalize();
   if(!r)rot[r].setFromUnitVectors(UP,tangent);
   else {q.setFromUnitVectors(previous,tangent);rot[r].copy(rot[r-1]).premultiply(q);}
   previous.copy(tangent);
  }
  for(let i=0;i<pos.count;i++){
   const r=Math.round(f.stemBase[i*3+1]*(rings.length-1)),p=rings[r];
   offset.set(f.stemBase[i*3],0,f.stemBase[i*3+2]).applyQuaternion(rot[r]).multiplyScalar(f.fade*1.8);
   pos.setXYZ(i,p.x+offset.x,p.y+offset.y,p.z+offset.z);
   offset.normalize();if(norm)norm.setXYZ(i,offset.x,offset.y,offset.z);
  }
  pos.needsUpdate=true;if(norm)norm.needsUpdate=true;
  f.tip.copy(rings[rings.length-1]);f.head.position.copy(f.tip);
  // Let the growing tip steer the bloom, with a gentle outward bias for readability.
  const facing=previous.multiplyScalar(.35).addScaledVector(f.normal,.8).addScaledVector(UP,.45).normalize();
  q.setFromUnitVectors(UP,facing);q.multiply(new THREE.Quaternion().setFromAxisAngle(UP,Math.sin(time*1.15+f.phase)*.045*f.open));f.head.quaternion.slerp(q,f.poseBlend??1);
  f.head.scale.setScalar((.20+.80*smooth(.025,.30,f.visibleLength))*f.fade*1.45);
  for(const o of f.head.children)if(o.morphTargetInfluences){
   const i=o.userData.layer??-1;
   if(i<0){o.morphTargetInfluences[0]=smooth(0,.4,f.open);continue;}
   const v=f.petalPose[i],p=THREE.MathUtils.clamp(v,0,1);
   o.morphTargetInfluences[0]=v;
   o.morphTargetInfluences[1]=4*p*(1-p);
   o.morphTargetInfluences[2]=Math.sin(time*1.8+f.phase+i*1.4)*.065*p;
   // Counter-rotating whorls release from a twisted bud, then settle.
   o.rotation.y=(1-p)*(i===1?-.24:.18)+Math.sin(time*.85+f.phase+i)*.012*p;
  }
  f.pollen.scale.setScalar(.12+.88*smooth(.20,.85,f.open));
  f.leaves.forEach((l,i)=>{
   const distance=.13+i*.29,length=f.visibleLength*(f.dying?f.fade:1);
   l.visible=length>distance;if(!l.visible)return;
   const t=distance/Math.max(.001,length);curve(f,t,l.position);
   const j=Math.min(95,Math.round(t*95));
   tangent.subVectors(rings[j+1],rings[j]).normalize();
   leafX.crossVectors(tangent,f.normal);if(leafX.lengthSq()<.001)leafX.set(1,0,0);
   leafX.normalize().multiplyScalar(i%2?1:-1).addScaledVector(tangent,.32).normalize();
   leafZ.crossVectors(leafX,f.normal).normalize();leafY.crossVectors(leafZ,leafX).normalize();
   leafFrame.makeBasis(leafX,leafY,leafZ);l.quaternion.setFromRotationMatrix(leafFrame);
   l.rotateX(Math.sin(time*1.6-i*.7+f.phase)*.09);
   const grown=smooth(distance,distance+.20,length);
   l.scale.setScalar(grown*(1.0+(i%3)*.13)*f.fade);
   l.morphTargetInfluences[0]=1-grown+.035*Math.sin(time*1.4-i+f.phase)*grown;
  });
 }
 function remove(f){f.group.removeFromParent();f.stem.geometry.dispose();f.materials.forEach(m=>m.dispose());flowers.splice(flowers.indexOf(f),1);onChange();}
 return {pick,begin,move,release,get active(){return !!active;},get count(){return flowers.length;},
  prepare(){const f=create(new THREE.Vector3(0,-.5,1.6),new THREE.Vector3(0,0,1));f.stroke.append(f.rest);f.visibleLength=f.stroke.length;f.open=1;f.petalPose.fill(1);pose(f);},
  reset(){active=null;serial=0;for(const f of [...flowers])remove(f);},
  tick(dt){time+=dt;dt=Math.min(dt,.05);
   activityTime+=dt;if(active&&activityTime>.5){activityTime=0;onActivity();}
   for(const f of [...flowers]){
    f.age+=dt;f.poseBlend=1-Math.exp(-dt*10);
    if(f.dying){f.fade=Math.max(0,f.fade-dt*.65);f.openWant=0;if(!f.fade){remove(f);continue;}}
    const length=f.stroke.length;if(f===active)f.openWant=smooth(.12,.60,length);f.visibleLength+=(length-f.visibleLength)*(1-Math.exp(-dt*18));
    f.open+=(f.openWant-f.open)*(1-Math.exp(-dt*(f.openWant>f.open?2.5:3.5)));
    // Damped springs retain velocity across opening/closing; no restarted clips.
    for(let i=0;i<3;i++){
     const target=smooth(.04+i*.15,.65+i*.13,f.open);
     f.petalVelocity[i]+=(65*(target-f.petalPose[i])-7.5*f.petalVelocity[i])*dt;
     f.petalPose[i]+=f.petalVelocity[i]*dt;
    }
    pose(f);
   }
   shadowTime+=dt;if(flowers.length&&shadowTime>(mobile?.24:.10)){shadowTime=0;onChange();}
  }
 };
}
