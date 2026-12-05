import * as THREE from 'three';
// Turn only the upper fixture toward the vending machine; the pole stays put.
export const lampPivot = new THREE.Vector3(-1.30,3.40,-.62);
export const lampTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),-Math.PI*38/180);
export const lampPoint = p => new THREE.Vector3(...p).sub(lampPivot).applyQuaternion(lampTurn).add(lampPivot);
export const lampBulb = lampPoint([-.75,3.198,-.62]);
export const lampDirection = new THREE.Vector3(0,-1,0);
export function turnLampFixture(root){
  const group=new THREE.Group();group.name='Upper lamp swivel';group.position.copy(lampPivot);root.add(group);
  root.updateWorldMatrix(true,true);
  for(const name of ['V2 pole bracket saddle','V2 short gooseneck bracket','V2 tapered industrial lamp shade','Streetlamp warm bulb']){
    const object=root.getObjectByName(name);
    if(object)group.attach(object);
  }
  group.quaternion.copy(lampTurn);
}