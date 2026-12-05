import * as THREE from 'three';
const smooth=t=>{t=THREE.MathUtils.clamp(t,0,1);return t*t*(3-2*t);};
// Coordinates are in the authored radio frame (glTF Y-up), not scene/world Z.
// The central deck occupies x ±.060, y .136–.186 on the face artwork.
export function createRadioInsertion(world,object){
 const radio=world.getObjectByName('V64_Radio');if(!radio)return null;
 world.add(object);object.scale.setScalar(.21);
 const materials=[];
 const plane=new THREE.Plane();
 object.traverse(o=>{if(!o.isMesh)return;const array=Array.isArray(o.material);const list=(array?o.material:[o.material]).map(m=>{const c=m.clone();c.onBeforeCompile=m.onBeforeCompile;c.customProgramCacheKey=m.customProgramCacheKey;c.clippingPlanes=[plane];materials.push(c);return c;});o.material=array?list:list[0];});
 let disposed=false;
 const quaternion=new THREE.Quaternion(),local=new THREE.Quaternion();
 function tick(t){
  radio.updateWorldMatrix(true,false);world.updateWorldMatrix(true,false);
  // First settle level in front of the deck, then push straight into it.
  const align=smooth(t/.45),push=smooth((t-.45)/.55);
  const point=new THREE.Vector3(-.055*(1-align),.161+.045*(1-align),.083+.15*(1-push)-.06*push);
  object.position.copy(world.worldToLocal(radio.localToWorld(point)));
  radio.getWorldQuaternion(quaternion);world.getWorldQuaternion(local).invert();
  object.quaternion.copy(local.multiply(quaternion));
  object.rotateX(-Math.PI/2);
  object.rotateZ(-.10*(1-align));
  const normal=new THREE.Vector3(0,0,1).transformDirection(radio.matrixWorld);
  plane.setFromNormalAndCoplanarPoint(normal,radio.localToWorld(new THREE.Vector3(0,.161,.0835)));
 }
 function dispose(){if(disposed)return;disposed=true;object.removeFromParent();materials.forEach(m=>m.dispose());}
 object.userData.disposeInsertion=dispose;tick(0);return {tick,dispose};
}
