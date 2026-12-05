import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {sounds} from './sounds.js';
export const loadSnowLifeAsset=()=>new GLTFLoader().loadAsync(new URL('models/snow-umbrella-v82.glb',document.baseURI).href);
export async function createSnowLife(world,asset){
 asset ??= await loadSnowLifeAsset();
 const umbrella=asset.scene,mixer=new THREE.AnimationMixer(umbrella);
 const clip=asset.animations.find(a=>a.name.includes('Umbrella authored descent'))||asset.animations[0];
 if(!clip)throw new Error('Umbrella descent animation missing');
 const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
 const pose=seconds=>{action.paused=false;action.enabled=true;mixer.setTime(Math.max(0,Math.min(clip.duration-.00001,seconds)));};
 umbrella.name='Cat winter umbrella';umbrella.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.userData.noOutline=true;}});world.add(umbrella);
 const cat=world.getObjectByName('CAT | cowcoat ambient controller')||world.getObjectByName(THREE.PropertyBinding.sanitizeNodeName('CAT | cowcoat ambient controller'));
 world.updateWorldMatrix(true,true);
 const box=new THREE.Box3().setFromObject(cat||world);
 const ground=world.worldToLocal(new THREE.Vector3(box.min.x,box.min.y,box.min.z)).y;

 let arrival=-1,present=false,exitTime=0;
 // Rounded, ragged snow slabs rather than spherical particles.
 const outline=new THREE.Shape(),radii=[1,.72,1.04,.83,.64,1.12,.76,.93,.67];
 radii.forEach((r,i)=>{const a=i/radii.length*Math.PI*2,x=Math.cos(a)*r,y=Math.sin(a)*r*.78;i?outline.lineTo(x,y):outline.moveTo(x,y);});outline.closePath();
 const chunk=new THREE.ExtrudeGeometry(outline,{depth:.32,bevelEnabled:true,bevelSize:.11,bevelThickness:.10,bevelSegments:2,steps:1,curveSegments:2});chunk.center();
 const pieces=new THREE.InstancedMesh(chunk,new THREE.MeshStandardMaterial({color:0xe9f4ff,roughness:.95}),100);
 pieces.name='Falling snow clumps';pieces.userData.noOutline=true;pieces.frustumCulled=false;pieces.count=0;world.add(pieces);
 const particles=[],dummy=new THREE.Object3D();
 function shed(point,{cliff=false,tangent=new THREE.Vector3(1,0,0)}={}){
  const p=world.worldToLocal(point.clone());sounds.play('snow');
  for(let i=0;i<22;i++)particles.push({p:p.clone().addScaledVector(tangent,(Math.random()-.5)*.32).add(new THREE.Vector3(0,-Math.random()*.015,0)),floor:cliff?-Infinity:ground,v:new THREE.Vector3(0,-.025,0),age:-Math.random()*.22,size:.018+Math.random()**1.5*.065,stretch:new THREE.Vector3(.65+Math.random()*.8,.65+Math.random()*.65,.7+Math.random()*.7),rotation:new THREE.Vector3(Math.random()*3,Math.random()*6,Math.random()*3),spin:(Math.random()-.5)*.35});  if(particles.length>100)particles.splice(0,particles.length-100);
 }
 function reset(){present=false;arrival=-1;umbrella.visible=false;pose(0);particles.length=0;pieces.count=0;}
 reset();
 return {shed,reset,tick(t,dt,snow){

  if(snow>.35&&!present){present=true;arrival=t;}
  if(snow<.1&&present){exitTime=Math.min(clip.duration,t-arrival);present=false;arrival=t;}
  if(present){umbrella.visible=true;pose(t-arrival);}
  else if(umbrella.visible){const u=Math.min(1,(t-arrival)/4);pose(exitTime*(1-u));if(u===1)umbrella.visible=false;}  for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.age+=dt;if(p.age<0)continue;p.v.y-=2.4*dt;p.p.addScaledVector(p.v,dt);if(p.p.y<p.floor){p.p.y=p.floor;p.v.set(0,0,0);}if(p.age>2.2)particles.splice(i,1);}
  pieces.count=particles.length;particles.forEach((p,i)=>{dummy.position.copy(p.p);dummy.rotation.set(p.rotation.x+p.age*p.spin,p.rotation.y,p.rotation.z+p.age*p.spin);dummy.scale.copy(p.stretch).multiplyScalar(p.age<0?0:p.size*Math.min(1,(2.2-p.age)*2));dummy.updateMatrix();pieces.setMatrixAt(i,dummy.matrix);});pieces.instanceMatrix.needsUpdate=true;
 }};
}
