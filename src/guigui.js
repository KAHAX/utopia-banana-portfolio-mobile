import {shadePipeInterior} from './guigui-pipe.js';
import {createCameraVisitInputGate} from './guigui-input-zone.js';
import * as T from 'three';
import {createGuiguiRig} from './guigui-rig.js';
import {createGuiguiDirector} from './guigui-director.js';
import {createGuiguiNavigation,sampleRoute} from './guigui-navigation.js';
const ease=u=>u*u*(3-2*u),v=a=>a?.isVector3?a.clone():new T.Vector3(...a);
export function createGuigui({assets,world,getMode,timeSource=()=>performance.now()/1000,dockAnchor,followTarget,obstacleTest=()=>false,collisionBoxes=[],queryInteractables=()=>[],dialogue=()=>{},danger=()=>false,ready=()=>true,makePlan,returnExtras=()=>[],observer=null,canVisitCamera=()=>true,voice=()=>{},random=Math.random,onPark=()=>{},onCleanup=()=>{}}){
 const inputGate=createCameraVisitInputGate();
 const rig=createGuiguiRig(assets[0]),root=rig.actor;world.add(root);
 const rock=world.getObjectByName('Guigui bored island geology');
 let proxyRock;rock?.traverse(mesh=>{if(mesh.userData.islandCollision)proxyRock=mesh;});
 const pipe=assets[1].scene;pipe.name='Guigui hollow service berth';world.add(pipe);
 for(const name of ['Drain pipe','Drain mouth','Drain rolled rim']){const o=world.getObjectByName(name);if(o)o.visible=false;}
 const dock=v(dockAnchor.position),exit=v(dockAnchor.exit),outward=v(dockAnchor.outward).normalize();
 const mouth=dockAnchor.mouth?v(dockAnchor.mouth):dock.clone().addScaledVector(outward,.16);
 shadePipeInterior(pipe,mouth,outward);
 const yaw=Math.atan2(outward.x,outward.z);let cameraVisit=false,consoleOverride=false,paused=false,previousTime=null,time=0,held=null,manual=null,stepFrom,stepTo,stepLook,stepRoute,repair=null,manualRoute=null,manualAge=0,manualDuration=1,manualTarget=null;
 const proxy=new T.Mesh(new T.SphereGeometry(.19,12,8),new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,colorWrite:false}));proxy.name='Guigui click volume';proxy.userData.hit='guigui';proxy.userData.noOutline=true;root.add(proxy);
 const fill=new T.PointLight(0xffd58b,.32,.7,2);fill.position.set(0,.20,.22);root.add(fill);
 const dockLight=new T.PointLight(0x69dce5,.14,.6,2);dockLight.position.copy(dock);world.add(dockLight);
 const toolLight=new T.PointLight(0xffba60,0,.45,2);world.add(toolLight);
 const sparkMesh=new T.InstancedMesh(new T.IcosahedronGeometry(.006,0),new T.MeshBasicMaterial({color:new T.Color(5,2.3,.38),toneMapped:false}),72);sparkMesh.frustumCulled=false;sparkMesh.userData.noOutline=true;sparkMesh.count=0;world.add(sparkMesh);
 const sparks=[],dummy=new T.Object3D(),ray=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3()]),new T.LineBasicMaterial({color:0xffe2a2,transparent:true,opacity:.8}));ray.userData.noOutline=true;ray.visible=false;world.add(ray);
 function point(p){return v(typeof p==='function'?p(ctx):p);}
 function step(kind,position,duration,options={}){return {kind,position,duration,...options};}
 function finishHeld(){if(!held)return;const item=held;held=null;navigation.setRadius(.30);item.finish?.();if(item.temporary)item.object.removeFromParent();else item.object.visible=false;rig.setContact(null);}
 function park(force=false){cameraVisit=false;inputGate.reset();finishHeld();repair=null;ray.visible=false;toolLight.intensity=0;if(force||root.position.distanceTo(dock)<.12)root.position.copy(dock);root.rotation.set(0,yaw,0);rig.setClip('Rest');rig.setContact(null);manual=null;onPark();}
 const navigation=createGuiguiNavigation({world,rock:proxyRock||rock,mouth,outward,
  boxes:collisionBoxes,extraBlocked:obstacleTest});
 // Navigation has baked the proxy. Leave only the detailed surface for repair hits.
 proxyRock?.removeFromParent();
 function returnPlan(interrupted=false){
  const p=root.position.clone(),steps=[],inside=dock.clone().addScaledVector(outward,-.24);
  const inwardLook=()=>root.position.clone().addScaledVector(outward,-1),outwardLook=()=>root.position.clone().add(outward);
  const relative=p.clone().sub(dock),along=relative.dot(outward),onAxis=relative.clone().addScaledVector(outward,-along).length()<.055;
  // Once inside, do not fly out again just to restart a return.
  if(!(onAxis&&along<.05)){
   if(p.y<.42){const n=new T.Vector3(p.x,0,p.z).normalize();steps.push(step('move',n.multiplyScalar(2.38).setY(p.y),1.4,{travelFacing:true}));}
   else steps.push(step('move',[-1.26,.66,2.03],2,{travelFacing:true}));
   steps.push(step('move',exit,1.8,{look:inwardLook}));
  }
  steps.push(step('move',inside,1.7,{look:inwardLook}));
  // Turn only after the chassis and the carried object have entered the tunnel.
  steps.push(step('work',inside,1.8,{look:outwardLook,clip:held?'Carry':'Idle'}));
  if(!interrupted&&held?.data)steps.push(...returnExtras(ctx,held.data));
  steps.push(step('move',dock,1.2,{look:outwardLook,clip:held?'Carry':'Idle'}));
  return steps;
 }
 function contact(p,span=.03,side=null){const c=point(p),a=new T.Vector3(span,0,0).applyQuaternion(root.quaternion);rig.setContact({L:side==='R'?null:world.localToWorld(c.clone().sub(a)),R:side==='L'?null:world.localToWorld(c.clone().add(a))});}
 const ctx={rig,root,world,navigation,observer,canVisitCamera,voice,query:queryInteractables,dialogue,random,outward,dock,exit,
  move:(p,d=1.5,options={})=>step('move',p,d,options),
  work:(p,d=2,options={})=>step('work',p,d,options),
  wait:(d,options={})=>step('wait',()=>root.position.clone(),d,options),
  departure:(ground=true)=>root.position.distanceTo(dock)<.65?[step('move',exit,1.4),...(ground?[step('move',[-1.26,.66,2.03],1.7)]:[])]:[],
  approach:(p,d=1.6)=>[step('move',()=>{const q=point(p);return new T.Vector3(q.x,Math.max(q.y,.4),1.10);},d),step('move',p,1.1)],
  contact,repair(p){repair=p?point(p):null;},
  hold(object,{temporary=false,finish,data=null}={}){held={object,temporary,finish,data,manual:false,offset:new T.Vector3(0,-.075,.19),tilt:new T.Euler()};world.attach(object);navigation.setRadius(.33);rig.setClip('Carry');},
  get held(){return held;},heldPose(offset,tilt=[0,0,0]){if(held){held.offset.copy(v(offset));held.tilt.set(...tilt);}},release:finishHeld,
 };
 const params=new URLSearchParams(location.search),forced=params.get('guiguiTask');let didForce=false;
 const director=createGuiguiDirector({mode:()=>consoleOverride?'home':getMode(),restRange:[5,34],canContinue:()=>!held&&!cameraVisit,ready:()=>ready()&&!manual&&!danger(),random,
  onTask:name=>{if(name==='camera')cameraVisit=true;},
  plan:(name,last,rng)=>{if(!name&&forced&&!didForce&&(forced!=='camera'||canVisitCamera())){didForce=true;return {name:forced,steps:makePlan(ctx,forced,last,rng)};}return makePlan(ctx,name,last,rng);},returnPlan,park,
  startStep(s,next){s.routeStart=0;if(s.kind==='move')voice('robotServo');stepFrom=root.position.clone();const desired=point(s.position);stepTo=navigation.nearest(desired)||stepFrom.clone();stepLook=s.travelFacing?null:s.look||(next?.look)|| next?.position;
   stepRoute=s.kind==='move'?navigation.route(stepFrom,stepTo):null;
   if(stepRoute){const length=stepRoute.slice(1).reduce((n,p,i)=>n+p.distanceTo(stepRoute[i]),0);s.duration=Math.max(s.duration||1,length/(s.speed||1.15));stepTo=stepRoute[stepRoute.length-1].clone();}
   s.skipWork=s.kind!=='move'&&!s.followPosition&&root.position.distanceTo(stepTo)>.12;if(s.skipWork){stepTo.copy(root.position);if(debug)console.warn('[Guigui] skipped unreachable contact');}else s.onStart?.(ctx);
   if(debug&&stepRoute?.length===1&&stepFrom.distanceTo(desired)>.12)console.warn('[Guigui] route unavailable '+JSON.stringify([stepFrom.toArray(),desired.toArray()]));
   rig.setClip(s.clip||(s.kind==='move'?(held?'Carry':'Flight'):s.kind==='work'?'Carry':'Idle'));
   if(s.face!==undefined)rig.face(s.face);
  },
  tickStep(s,u,dt){
   // Acquire the current view after departure, and retarget while orbit input is still allowed.
   // Once outside the island, freeze the approach: this is not camera compensation.
   if(s.trackCameraApproach&&!inputGate.locked&&u<.9){
    const desired=point(s.position);
    if(desired.distanceTo(stepTo)>.18){
     const target=navigation.nearest(desired),route=target&&navigation.route(root.position,target);
     if(route?.length>1){stepFrom=root.position.clone();stepRoute=route;stepTo=route[route.length-1].clone();s.routeStart=u;}
    }
   }
   const k=ease((u-(s.routeStart||0))/Math.max(.001,1-(s.routeStart||0)));if(s.kind==='move')sampleRoute(stepRoute,k,root.position);else root.position.copy(stepTo);
   let target=stepLook?point(stepLook):stepTo;
   if(s.kind==='move'&&stepRoute?.length>1){
    const ahead=sampleRoute(stepRoute,Math.min(1,k+.08),new T.Vector3());
    const travel=ahead.sub(root.position);travel.y=0;
    const facing=target.clone().sub(root.position);facing.y=0;
    if(travel.lengthSq()>.000001){travel.normalize();if(!s.travelFacing&&facing.lengthSq()>.000001)travel.lerp(facing.normalize(),ease(Math.min(1,u/.75))).normalize();target=root.position.clone().add(travel);}
   }
   const dx=target.x-root.position.x,dz=target.z-root.position.z;
   if(Math.hypot(dx,dz)>.008){const want=Math.atan2(dx,dz),delta=Math.atan2(Math.sin(want-root.rotation.y),Math.cos(want-root.rotation.y));root.rotation.y+=delta*(1-Math.exp(-dt*5));}
   if(!s.faceCamera)root.rotation.x=T.MathUtils.damp(root.rotation.x,0,5,dt);
   const bank=s.kind==='move'?Math.sin(Math.PI*u)*T.MathUtils.clamp((stepTo.x-stepFrom.x)*.08,-.12,.12):0;root.rotation.z=T.MathUtils.damp(root.rotation.z,-bank,5,dt);
   if(s.faceCamera&&observer){const target=observer(1).position;const desired=new T.Object3D();desired.position.copy(root.position);desired.lookAt(target);root.quaternion.slerp(desired.quaternion,1-Math.exp(-dt*5));}
   if(!s.skipWork)s.onTick?.(u,ctx);if(debug&&s.inspectKind===params.get('guiguiFreeze')&&u>.35)paused=true;
  },finishStep:s=>{if(!s.skipWork)s.onDone?.(ctx);rig.setContact(null);repair=null;},
  cleanup:(task,interrupted)=>{repair=null;toolLight.intensity=0;ray.visible=false;rig.setContact(null);onCleanup(ctx,task,interrupted);},
 });
 park(true);
 function tick(dt){if(paused){updateDebug();return;}time=timeSource();const idleDt=previousTime===null?dt:Math.max(0,time-previousTime);previousTime=time;if(danger()){if(manual){manual=null;director.hide(true);}else director.hide();}director.tick(dt,idleDt);
  if(manual==='follow'){
   if(getMode()!=='home'){manual=null;director.hide(true);}else {const target=point(followTarget||(()=>dock.clone().add(new T.Vector3(0,.5,1))));if(!manualTarget||manualTarget.distanceTo(target)>.15){manualTarget=target;manualRoute=navigation.route(root.position,target);manualAge=0;manualDuration=Math.max(1,manualRoute.slice(1).reduce((n,p,i)=>n+p.distanceTo(manualRoute[i]),0)/.9);}manualAge+=dt;sampleRoute(manualRoute,ease(Math.min(1,manualAge/manualDuration)),root.position);}
  }
  if(held&&!held.manual){root.updateMatrixWorld(true);const goal=root.localToWorld(held.offset.clone());const local=world.worldToLocal(goal.clone());held.object.position.lerp(local,1-Math.exp(-dt*12));const delta=Math.atan2(Math.sin(root.rotation.y+held.tilt.y-held.object.rotation.y),Math.cos(root.rotation.y+held.tilt.y-held.object.rotation.y));held.object.rotation.y+=delta*(1-Math.exp(-dt*8));held.object.rotation.x=T.MathUtils.damp(held.object.rotation.x,held.tilt.x,8,dt);held.object.rotation.z=T.MathUtils.damp(held.object.rotation.z,held.tilt.z,8,dt);contact(held.object.position,held.data?.kind==='book'?.060:held.data?.kind==='capsule'?.045:.026);}
  inputGate.update(cameraVisit,root.position);
  rig.pose(dt,time);
  if(repair){
   toolLight.position.copy(repair);toolLight.intensity=.7+.3*Math.sin(time*80);ray.visible=true;
   const a=world.worldToLocal(rig.hand('R'));const attr=ray.geometry.attributes.position;attr.setXYZ(0,a.x,a.y,a.z);attr.setXYZ(1,repair.x,repair.y,repair.z);attr.needsUpdate=true;
   if(sparks.length<65)for(let i=0;i<2;i++)sparks.push({p:repair.clone(),v:new T.Vector3((random()-.5)*.5,.15+random()*.3,(random()-.5)*.5),age:0,life:.3+random()*.35});
  }else {ray.visible=false;toolLight.intensity=0;}
  for(let i=sparks.length-1;i>=0;i--){const s=sparks[i];s.age+=dt;s.v.y-=dt*1.5;s.p.addScaledVector(s.v,dt);if(s.age>=s.life)sparks.splice(i,1);}
  sparkMesh.count=sparks.length;sparks.forEach((s,i)=>{dummy.position.copy(s.p);dummy.scale.setScalar(1-s.age/s.life);dummy.updateMatrix();sparkMesh.setMatrixAt(i,dummy.matrix);});sparkMesh.instanceMatrix.needsUpdate=true;
  root.userData.guiguiState=director.state;root.userData.guiguiTask=director.task;updateDebug();
 }
 let debugPanel=null;const debug=params.has('guiguiDebug');
 function updateDebug(){if(debugPanel){debugPanel.querySelector('output').textContent=`${paused?'paused':director.state} / ${director.task||manual||'Rest'} / step ${director.phase+1} / idle ${director.idle.toFixed(1)}/${director.rest.toFixed(1)}s / held ${held?.data?.kind||(held?'street-can':'—')}`;}}
 function clearManual(){const was=!!manual;manual=null;if(was)director.hide(true);}
 function makeDebug(){
  const panel=document.createElement('section');panel.id='guigui-debug';panel.style.cssText='position:fixed;left:12px;top:80px;width:min(370px,calc(100vw - 48px));max-height:calc(100vh - 110px);overflow:auto;padding:16px;border:1px solid #687b89;border-radius:14px;box-shadow:0 12px 40px #0008;background:#111e;color:#fff;z-index:200;font:12px sans-serif;display:flex;flex-wrap:wrap;gap:6px';
  panel.setAttribute('aria-label','轨轨开发检查');panel.innerHTML='<strong style="width:100%">轨轨控制台 · F11 开关</strong><output style="width:100%"></output>';
  const heading=label=>{const h=document.createElement('strong');h.textContent=label;h.style.cssText='width:100%;margin-top:10px;color:#a8dce8';panel.append(h);};
  const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.style.cssText='border:1px solid #52616c;background:#26343e;color:#fff;border-radius:6px;padding:7px 10px;cursor:pointer';b.onclick=()=>{if(label!=='暂停/继续')paused=false;consoleOverride=true;fn();};panel.append(b);};
  button('关闭',()=>{panel.style.display='none';});
  heading('运行控制');
  button('暂停/继续',()=>{paused=!paused;});
  button('停靠检查',()=>{director.reset();manual='dock';});
  if(observer)button('镜头表情检查',()=>{director.reset();manual='lens';root.position.copy(observer(.82).close);root.lookAt(observer(.82).position);rig.setClip('Idle');rig.face(2);});
  button('直接跟随',()=>{director.reset();manual='follow';manualTarget=null;rig.setClip('Flight');});
  heading('基础动画 · 待机 / 飞行 / 休眠 / 抓持');
  for(const name of ['Idle','Flight','Rest','Carry'])button(name,()=>{director.reset();manual='pose';root.position.copy(exit).add(new T.Vector3(0,.15,.2));rig.setClip(name);});
  heading('屏幕表情');
  button('你好',()=>{if(!manual){director.reset();manual='pose';root.position.copy(exit);}rig.setClip('Idle');rig.face('hello');});
  button('加载转圈',()=>{if(!manual){director.reset();manual='pose';root.position.copy(exit);}rig.setClip('Idle');rig.face('loading');});
  for(const [i,name]of ['微笑','生气','疑问','害怕','高兴','休息横线'].entries())button(name,()=>{if(!manual){director.reset();manual='pose';root.position.copy(exit);}rig.setClip('Idle');rig.face(i);voice(i===2?'robotQuestion':i===0||i===4?'robotHappy':'robotServo');});
  heading('场景交互');
  const labels={repair:'修理悬崖',can:'捡易拉罐',radio:'开关收音机',vending:'贩卖机取商品',mail:'观察信封',cat:'逗猫',bird:'逗小鸟',lamp:'碰灯泡',wander:'闲逛飞行',camera:'靠近并敲镜头',book:'取书并翻阅',tape:'取磁带放入收音机',drink:'取饮料并喝',capsule:'取扭蛋并打开'};
  for(const name of Object.keys(labels))button(labels[name],()=>{manual=null;director.reset();if(!director.request(name))panel.querySelector('output').textContent='暂时无法执行：等待场景加载完成，或该物品已取完。';});
  button('回管道',()=>{clearManual();director.hide();});document.body.append(panel);debugPanel=panel;
 }
 function toggleConsole(e){if(e.key!=='F11'||e.repeat)return;e.preventDefault();e.stopPropagation();if(!debugPanel)makeDebug();else debugPanel.style.display=debugPanel.style.display==='none'?'flex':'none';}
 window.addEventListener('keydown',toggleConsole,{capture:true});
 if(debug){makeDebug();console.log('[Guigui collision boxes] '+JSON.stringify(collisionBoxes.map(b=>[b.min.toArray(),b.max.toArray()])));}
 return {root,rig,pipe,navigation,targets:[proxy],get inputLocked(){return inputGate.locked;},get state(){return director.state;},get task(){return director.task;},get held(){return held;},
  tick,
  click(){paused=false;clearManual();if(director.state==='parked')director.request('repair');else director.hide();},
  playerActivity(){if(!inputGate.locked)cameraVisit=false;consoleOverride=false;paused=false;clearManual();director.playerActivity();},
  reset(){consoleOverride=false;paused=false;manual=null;director.reset();sparks.length=0;sparkMesh.count=0;},
  dispose(){window.removeEventListener('keydown',toggleConsole,{capture:true});rig.dispose();debugPanel?.remove();root.removeFromParent();pipe.removeFromParent();sparkMesh.geometry.dispose();sparkMesh.material.dispose();ray.geometry.dispose();ray.material.dispose();},
 };
}
