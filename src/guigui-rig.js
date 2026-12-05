import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
export const loadGuiguiAssets=()=>Promise.all(['guigui-v98.glb','pipe-v153.glb'].map(f=>new GLTFLoader().loadAsync(new URL('guigui/'+f,document.baseURI).href)));

// Rigged GLB, rigid single-joint weights. Base action changes only at state boundaries.
export function createGuiguiRig(asset){
 const actor=new T.Group();actor.name='Guigui / Utopia service companion';
 const model=asset.scene;model.scale.setScalar(.14);model.position.y=-.21;actor.add(model);
 const mixer=new T.AnimationMixer(model),actions=new Map(asset.animations.map(c=>[c.name,mixer.clipAction(c)]));
 const bones=new Map();model.traverse(o=>{if(o.isBone)bones.set(o.name,o);if(o.isMesh){o.castShadow=true;o.receiveShadow=true;o.frustumCulled=false;o.userData.noOutline=true;}});
 const faces=[];model.traverse(o=>{if(!o.isMesh)return;for(const m of Array.isArray(o.material)?o.material:[o.material])if(m.name==='Expression screen'&&!faces.some(f=>f.material===m)){m.map=m.map.clone();m.map.needsUpdate=true;m.emissiveMap=m.map;m.emissive.set(0x92dfff);m.emissiveIntensity=4.2;m.toneMapped=false;faces.push({material:m,map:m.map});}});
 const jointBases=new Map();for(const side of ['L','R'])for(const part of ['upper_','fore_']){const bone=bones.get(part+side);if(bone)jointBases.set(bone,new T.Quaternion());}
 const fingerAxes=Array.from({length:3},(_,i)=>new T.Vector3(-Math.sin(i*Math.PI*2/3),Math.cos(i*Math.PI*2/3),0));
 const tips={};for(const side of ['L','R']){const w=bones.get('wrist_'+side);if(w){tips[side]=new T.Object3D();tips[side].position.set(0,0,.16);w.add(tips[side]);}}
 const loadingCanvas=document.createElement('canvas');loadingCanvas.width=loadingCanvas.height=256;
 const loadingContext=loadingCanvas.getContext('2d'),loadingMap=new T.CanvasTexture(loadingCanvas);loadingMap.flipY=false;loadingMap.colorSpace=T.SRGBColorSpace;loadingMap.repeat.set(3,2);
 const helloCanvas=document.createElement('canvas');helloCanvas.width=helloCanvas.height=256;
 const hc=helloCanvas.getContext('2d');hc.fillStyle='#061319';hc.fillRect(0,0,256,256);hc.textAlign='center';hc.textBaseline='middle';hc.font='600 78px "Microsoft YaHei", sans-serif';hc.fillStyle='#b7f5ff';hc.shadowColor='#59dfff';hc.shadowBlur=13;hc.fillText('你好',128,128);
 const helloMap=new T.CanvasTexture(helloCanvas);helloMap.flipY=false;helloMap.colorSpace=T.SRGBColorSpace;helloMap.repeat.set(3,2);
 const halo=new T.Mesh(new T.PlaneGeometry(1.65,1.45),new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false,uniforms:{strength:{value:.55}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec2 v;uniform float strength;void main(){vec2 p=(v-.5)*2.;float a=exp(-dot(p,p)*3.8)*(1.-smoothstep(.4,1.,length(p)));gl_FragColor=vec4(.12,1.1,2.1,a*strength);}'}));halo.position.set(0,1.56,.665);halo.userData.noOutline=true;model.add(halo);model.updateMatrixWorld(true);bones.get('screen_open')?.attach(halo);
 let clip='',expression=0,contact=null,grip=0,spin=0,fan=0,loading=false,lastSpinner=-1;
 function drawLoading(time){const frame=Math.floor(time*18);if(frame===lastSpinner)return;lastSpinner=frame;
  const c=loadingContext;c.fillStyle='#061319';c.fillRect(0,0,256,256);c.lineWidth=15;c.lineCap='round';
  for(let i=0;i<8;i++){const a=(i+frame%8)*Math.PI/4;c.strokeStyle=`rgba(153,239,255,${.18+i*.115})`;c.beginPath();c.moveTo(128+Math.cos(a)*43,128+Math.sin(a)*43);c.lineTo(128+Math.cos(a)*70,128+Math.sin(a)*70);c.stroke();}loadingMap.needsUpdate=true;
 }
 const p=new T.Vector3(),q=new T.Quaternion(),delta=new T.Quaternion(),from=new T.Vector3(),to=new T.Vector3(),parentQ=new T.Quaternion();
 function face(i){loading=i==='loading';expression=loading?6:i==='hello'?7:T.MathUtils.clamp(i,0,5);for(const f of faces){f.material.map=loading?loadingMap:expression===7?helloMap:f.map;f.material.emissiveMap=f.material.map;if(!loading&&expression!==7)f.map.offset.set((expression%3)/3,Math.floor(expression/3)*.5);}}
 function setClip(name){if(name===clip||!actions.has(name))return;const old=actions.get(clip),next=actions.get(name);next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1).play();if(old)next.crossFadeFrom(old,.45,false);clip=name;face(name==='Rest'?'loading':0);}
 function hand(side,out=new T.Vector3()){return tips[side]?.getWorldPosition(out)||actor.getWorldPosition(out);}
 function pose(dt,time){
  mixer.update(dt);if(loading||expression===7){if(loading)drawLoading(time);bones.get('screen_open')?.scale.setScalar(1);bones.get('screen_sleep')?.scale.setScalar(.001);}halo.material.uniforms.strength.value=loading?.38:.62;fan=T.MathUtils.damp(fan,clip==='Rest'?0:1,4,dt);spin+=dt*fan*40;
  for(const s of ['L','R'])bones.get('rotor_spin_'+s)?.rotateY(spin*(s==='L'?1:-1));
  actor.updateMatrixWorld(true);
  if(contact){for(const [bone,base]of jointBases)base.copy(bone.quaternion);for(const side of ['L','R']){const goal=contact[side];if(!goal||!tips[side])continue;
   for(let pass=0;pass<4;pass++)for(const segment of ['fore_','upper_']){
    const joint=bones.get(segment+side);if(!joint)continue;joint.getWorldPosition(p);from.copy(hand(side)).sub(p).normalize();to.copy(goal).sub(p).normalize();
    delta.setFromUnitVectors(from,to);joint.parent.getWorldQuaternion(parentQ);q.copy(parentQ).invert().multiply(delta).multiply(parentQ);joint.quaternion.premultiply(q);const base=jointBases.get(joint),limit=segment==='upper_'?.95:1.4,angle=base.angleTo(joint.quaternion);if(angle>limit){delta.copy(joint.quaternion);joint.quaternion.copy(base).slerp(delta,limit/angle);}actor.updateMatrixWorld(true);
   }
  }}
  grip=T.MathUtils.damp(grip,contact?1:0,7,dt);
  for(const s of ['L','R'])for(let i=0;i<3;i++)bones.get('finger_'+s+'_'+i)?.rotateOnAxis(fingerAxes[i],-grip*.05);
  bones.get('camera_yaw')?.rotateY(Math.sin(time*1.8)*.14);
  actor.updateMatrixWorld(true);
 }
 setClip('Rest');pose(0,0);
 return {actor,model,mixer,bones,actions,hand,pose,setClip,face,get clip(){return clip;},get expression(){return expression;},setContact(v){contact=v;},dispose(){mixer.stopAllAction();loadingMap.dispose();helloMap.dispose();halo.geometry.dispose();halo.material.dispose();faces.forEach(f=>f.map.dispose());}};
}
