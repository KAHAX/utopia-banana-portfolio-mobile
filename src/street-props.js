import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {radioMusic} from './background-music.js';

export const loadStreetPropsAsset=()=>new GLTFLoader().loadAsync(new URL('models/street-props-v66.glb',document.baseURI).href);
export async function loadStreetProps(world,gltf){ gltf ??= await loadStreetPropsAsset();
  const root=gltf.scene;world.add(root);
  const radio=root.getObjectByName('V64_Radio'),knob=root.getObjectByName('V64_LuckyKnob');
  const screen=root.getObjectByName('V64_RadioScreen');
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  radio.traverse(o=>{if(o.isMesh)o.userData.hit='radio';});
  const face=root.getObjectByName('V64_radio_face');
  face.material=face.material.clone();face.material.color.setScalar(1.55);
  knob.traverse(o=>{if(o.isMesh)o.userData.hit='luckyKnob';});
  screen.material=new THREE.MeshBasicMaterial({map:radioMusic.texture,color:0xffffff,toneMapped:false});
  screen.userData.noOutline=true;screen.castShadow=false;screen.receiveShadow=false;
  const home=knob.quaternion.clone();let lastPlaying=null;
  return {targets:[radio,knob],knob,home,reset(){knob.quaternion.copy(home);radioMusic.reset();},tick(t){radioMusic.tick(t);if(lastPlaying!==radioMusic.playing){lastPlaying=radioMusic.playing;screen.material.color.setScalar(lastPlaying?3:.35);}}};
}


