import * as T from 'three';
const vector=a=>new T.Vector3(...a);
export function createGuiguiSceneAdapter({world,streetLife,radioMusic,env,layout,makeCoin,makeGoods,makeLetter,setFlap,sound,lampAvailable=()=>true}){
 const raycaster=new T.Raycaster(),geology=world.getObjectByName('V4 elongated irregular floating geology');
 const temporary=new Set();let flapOwned=false;
 const center=o=>{world.updateMatrixWorld(true);return world.worldToLocal(new T.Box3().setFromObject(o).getCenter(new T.Vector3()));};
 const find=n=>world.getObjectByName(n)||world.getObjectByName(T.PropertyBinding.sanitizeNodeName(n));
 const collisionBoxes=[new T.Box3(vector([-.89,.18,-.27]),vector([.34,2.27,.61])),new T.Box3(vector([.79,.60,-.06]),vector([1.23,1.48,.41])),new T.Box3(vector([-1.37,.10,-.69]),vector([-1.23,3.50,-.55]))];
 world.updateMatrixWorld(true);const inverseWorld=new T.Matrix4().copy(world.matrixWorld).invert();
 for(const name of ['V64_Radio','V2 tapered industrial lamp shade','CAT | cowcoat ambient controller']){const object=find(name);if(object){const box=new T.Box3().setFromObject(object).applyMatrix4(inverseWorld);if(!box.isEmpty())collisionBoxes.push(box.expandByScalar(name.startsWith('CAT')?.035:.015));}}
 function addTemporary(o){world.add(o);temporary.add(o);return o;}
 function cleanup(ctx,task,interrupted){
  if(flapOwned){setFlap(null);flapOwned=false;}
  for(const o of [...temporary])if(ctx.held?.object!==o){o.removeFromParent();temporary.delete(o);o.userData.guiguiDispose?.();}
 }
 function repairPoint(random,observer){
  const surface=world.getObjectByName('Guigui bored island geology')||geology;if(!surface)return null;
  world.updateMatrixWorld(true);
  // Keep both the weld target and Guigui's hover envelope well clear of the protruding copper pipe flange.
  const pipeMouth=vector([-.955,-.5884,1.515]);
  for(let i=0;i<24;i++){
   const eye=observer?.(.82)?.position||vector([-.6,2,3]);const angle=Math.atan2(eye.x,eye.z)+((random()+i*.237)%1-.5)*1.25,y=-.34-random()*.64;
   const from=world.localToWorld(vector([Math.sin(angle)*2.8,y,Math.cos(angle)*2.8]));
   const to=world.localToWorld(vector([0,y,0]));raycaster.set(from,to.sub(from).normalize());
   const hit=raycaster.intersectObject(surface,true).find(h=>!h.object.userData.isOutline);
   if(hit){
    const p=world.worldToLocal(hit.point.clone()),front=new T.Vector3(eye.x,0,eye.z).normalize(),radial=new T.Vector3(p.x,0,p.z).normalize();
    const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const stand=p.clone().addScaledVector(radial,.38);stand.y+=.025;
    if(p.y<-.20&&radial.dot(front)>.80&&normal.dot(radial)>.20&&p.distanceTo(pipeMouth)>.68&&stand.distanceTo(pipeMouth)>.76)return p;
   }
  }
  return null;
 }
 function plan(ctx,requested,last,random=ctx.random){
  const cans=streetLife?.robotCans?.(),choices=['repair','radio','vending','mail','cat','bird','wander','wander'];
  if(lampAvailable())choices.push('lamp');
  else if(requested==='lamp')return [];
  // Disabled camera-greeting visit per user preference.
  if(radioMusic?.playerLocked)choices.splice(choices.indexOf('radio'),1);
  if(cans?.items.length)choices.push('can');
  if(!find('CAT | cowcoat ambient controller'))choices.splice(choices.indexOf('cat'),1);
  if(!find('V53 Bird flight controller'))choices.splice(choices.indexOf('bird'),1);
  if(!navigator.userActivation?.hasBeenActive&&!requested){const i=choices.indexOf('radio');if(i>=0)choices.splice(i,1);}
  const eligible=choices.filter(n=>n!==last),name=requested||eligible[Math.floor(random()*eligible.length)];
  let steps=[];
  if(name==='repair'){
   steps=ctx.departure(false);const count=2+Math.floor(random()*2);
   for(let i=0;i<count;i++){
    const p=repairPoint(random,ctx.observer);if(!p)continue;const normal=new T.Vector3(p.x,0,p.z).normalize(),stand=p.clone().addScaledVector(normal,.38);stand.y+=.025;let sparkCue=-1;
    steps.push(ctx.move(stand,2.2,{look:p,face:2}),ctx.work(stand,8,{inspectKind:'repair',look:p,face:2,onTick(u){ctx.contact(p,.014,'R');ctx.repair(p);if(Math.floor(u*8)!==sparkCue){sparkCue=Math.floor(u*8);ctx.voice?.('robotWork');}if(u>.87)ctx.rig.face(4);}}));
   }
  }else if(name==='wander'){
   steps=ctx.departure();const eye=ctx.observer?.(.82)?.position||vector([-.6,2,3]),base=Math.atan2(eye.x,eye.z);
   for(let i=0;i<2+Math.floor(random()*3);i++){const a=base+(random()-.5)*1.8,r=1.55+random()*.95,p=vector([Math.sin(a)*r,.7+random()*2.1,Math.cos(a)*r]);steps.push(ctx.move(p,2+random()*2,{face:i%2?2:0}),ctx.work(p,1.2+random()*2,{look:()=>p.clone().add(vector([Math.sin(i*2),.1,Math.cos(i*2)])),face:0}));}
  }else if(name==='camera'){
   return requested?[]:null;
  }else if(name==='can'){
   if(!cans?.items.length)return requested?[]:null;
   steps=ctx.departure();let selected=null;
   if(!cans.fallen){
    const top=cans.items.find(o=>/Stack can 2/.test(o.name))||cans.items[0],p=center(top),stand=p.clone().add(vector([-.18,.12,.25]));let pushed=false;
    steps.push(...ctx.approach(stand),ctx.work(stand,1.2,{look:p,onTick(u){ctx.contact(p);if(u>.35&&!pushed){pushed=true;streetLife.click('streetCan');}}}),ctx.wait(3.4));
   }else if(!cans.settled)steps.push(ctx.wait(3.2));
   const canPoint=()=>{selected ||= streetLife.robotCans().items[0];return selected?center(selected):vector([-1,.2,.8]);};
   const stand=()=>canPoint().add(vector([0,.30,.26]));
   steps.push(...ctx.approach(stand),ctx.work(stand,1.25,{look:canPoint,onTick(){ctx.contact(canPoint().add(vector([0,.04,.01])),.022);},onDone(){
    if(!selected)return;const item=streetLife.robotClaimCan(selected);if(item)ctx.hold(item.object,{finish:item.finish});
   },face:4}));
  }else if(name==='radio'){
   if(radioMusic?.playerLocked)return requested?[]:null;
   const screen=find('V64_RadioScreen');if(!screen)return requested?[]:null;
   const p=center(screen),stand=p.clone().add(vector([0,.10,.24]));let pressed=false;
   steps=[...ctx.departure(),...ctx.approach(stand),ctx.work(stand,1.7,{look:p,face:4,onTick(u){ctx.contact(p,.014);if(u>.42&&!pressed){pressed=true;radioMusic.toggleRobot();}}})];
  }else if(name==='cat'||name==='bird'||name==='lamp'){
   const object=name==='cat'?find('CAT | cowcoat ambient controller'):name==='bird'?find('V53 Bird flight controller'):null;
   const p=name==='lamp'?env.lamp.clone():object?center(object):null;if(!p)return requested?[]:null;
   const stand=p.clone().add(name==='cat'?vector([.16,.23,.40]):name==='bird'?vector([.30,.18,.28]):vector([0,-.31,.16]));let triggered=false;
   steps=[...ctx.departure(),...ctx.approach(stand),ctx.work(stand,name==='cat'?3.5:2.4,{inspectKind:name,look:p,face:name==='cat'?4:2,onTick(u){
    if(name==='lamp')ctx.contact(p,.012,'R');
    if(u>.25&&!triggered){triggered=true;if(name==='lamp'){env.blink();ctx.voice?.('robotQuestion');}else {streetLife.click(name);ctx.voice?.(name==='bird'?'robotQuestion':'robotHappy');}}if(name==='bird'&&u>.25)ctx.rig.face(2);
   }})];
  }else if(['vending','book','tape','drink','capsule'].includes(name)){
   const coinPoint=vector([layout.machine.coin_slot.x,layout.machine.coin_slot.y,.61]);
   const screenPoint=vector([layout.machine.screen.x,layout.machine.screen.y,.61]);
   const coinStand=coinPoint.clone().add(vector([0,.09,.24])),screenStand=screenPoint.clone().add(vector([0,.08,.24]));
   let coin=null,goods=null;const code=Math.floor(random()*25),row=({book:0,tape:1,drink:2,capsule:4}[name]??Math.floor(code/5)),col=code%5;
   const exit=()=>goods?goods.outside.clone():vector([layout.machine.flap?.x||-.31,.65,.85]),stand=()=>exit().add(vector([0,.11,.23]));let pressed=false;
   steps=[...ctx.departure(),...ctx.approach(coinStand),ctx.work(coinStand,1.4,{look:coinPoint,onStart(){coin=addTemporary(makeCoin());coin.scale.setScalar(.8);},onTick(u){
    ctx.contact(coinPoint,.014);coin.position.copy(coinPoint).add(vector([0,.10*(1-u),.15*(1-u)]));coin.scale.setScalar(.8*(1-Math.max(0,(u-.7)/.3)));
   },onDone(){coin.removeFromParent();temporary.delete(coin);coin.userData.guiguiDispose?.();sound('coin');}}),
   ctx.move(screenStand,1.2,{look:screenPoint}),ctx.work(screenStand,1.3,{look:screenPoint,onTick(u){ctx.contact(screenPoint,.014);if(u>.4&&!pressed){pressed=true;sound('select');}},onDone(){goods=makeGoods(row,col);if(goods){addTemporary(goods.object);goods.object.position.copy(goods.start);goods.object.visible=false;}}}),
   ctx.move(stand,1.3,{look:()=>exit()}),ctx.work(stand,1.8,{look:()=>exit(),onStart(){if(goods){goods.object.visible=true;flapOwned=true;}},onTick(u){if(!goods)return;setFlap(-1.55*Math.min(1,u*4));goods.object.position.lerpVectors(goods.start,goods.outside,Math.min(1,u/.55));ctx.contact(goods.object.position,.025);},onDone(){if(goods){ctx.hold(goods.object,{temporary:true,data:goods,finish(){temporary.delete(goods.object);goods.object.removeFromParent();}});}}})];
   if(row===1&&!radioMusic?.playerLocked){
    const face=find('V64_radio_face')||find('V64_RadioScreen');if(face){const slot=center(face).add(vector([0,-.025,.025])),stand=slot.clone().add(vector([0,.22,.42]));let from=null;
     steps.push(...ctx.approach(stand),ctx.work(stand,3,{look:slot,face:4,inspectKind:'tape',onStart(){if(radioMusic?.playerLocked)return;if(ctx.held){ctx.held.manual=true;from=ctx.held.object.position.clone();}sound('tape');},onTick(u){if(!ctx.held||!from||radioMusic?.playerLocked){if(ctx.held)ctx.held.manual=false;return;}const k=u*u*(3-2*u);ctx.held.object.position.lerpVectors(from,slot,k);ctx.contact(ctx.held.object.position,.05);},onDone(){if(!radioMusic?.playerLocked){void radioMusic.playTape(col,'robot');ctx.release();ctx.voice?.('robotHappy');}}}));
    }
   }
  }else if(name==='mail'){
   let letter=null;const slot=vector([layout.mailbox.slot.x,1.115,.39]);const outside=slot.clone().add(vector([0,.06,.25]));const stand=outside.clone().add(vector([0,.10,.24]));
   steps=[...ctx.departure(),...ctx.approach(stand),ctx.work(stand,4.2,{look:slot,face:2,onStart(){letter=makeLetter();if(letter){addTemporary(letter.object);letter.object.position.copy(letter.home);sound('paper');}},onTick(u){
    if(!letter)return;const a=letter.home,b=outside;let k=u<.3?u/.3:u>.72?1-(u-.72)/.28:1;k=k*k*(3-2*k);letter.object.position.lerpVectors(a,b,k);letter.object.rotation.set(letter.pitch+Math.sin(Math.PI*k)*.20,Math.sin(u*9)*.14*Math.sin(Math.PI*k),0);ctx.contact(letter.object.position,.055);
   },onDone(){if(letter){letter.object.removeFromParent();temporary.delete(letter.object);}}})];
  }
  return requested?steps:{name,steps};
 }
 function returnExtras(ctx,data){
  const kind=data.kind;if(!['book','can','capsule'].includes(kind))return [];
  const stand=()=>ctx.dock.clone().addScaledVector(ctx.outward,-.24),look=()=>stand().add(ctx.outward);let cue=-1;
  const duration=kind==='book'?8.1:kind==='can'?5.8:6.6;
  return [ctx.work(stand,duration,{look,inspectKind:kind,face:kind==='can'?4:2,onTick(u){
   if(!ctx.held)return;const t=u*duration;
   if(kind==='book'){
    const progress=t<1.5?t/1.5:t>6.5?1-(t-6.5)/1.6:1;data.opening?.tick(Math.max(0,Math.min(1,progress)));ctx.heldPose?.([0,-.065,.22],[.04,Math.PI+Math.PI/4,0]);
    if(Math.floor(t)!==cue&&t<1.5){cue=Math.floor(t);sound('paper');}if(t>2)ctx.rig.face(4);
   }else if(kind==='can'){
    data.opening?.tick(Math.min(1,t));const drink=Math.sin(Math.PI*Math.max(0,Math.min(1,(t-1)/3.5)));
    ctx.heldPose?.([0,-.07+.04*drink,.20-.03*drink],[-1.05*drink,0,.08*drink]);if(t>1&&cue<0){cue=1;ctx.voice?.('robotDrink');}ctx.rig.face(t>1&&t<4?4:0);
   }else{
    const progress=t<1.6?t/1.6:t>4.9?1-(t-4.9)/1.7:1;data.opening?.tick(Math.max(0,Math.min(1,progress)));ctx.heldPose?.([0,-.07,.22],[.12,Math.PI,0]);ctx.rig.face(t>1.6&&t<4.9?2:4);if(t>1.1&&cue<0){cue=1;sound('capsule');ctx.voice?.('robotQuestion');}
   }
  },onDone(){data.opening?.tick(0);ctx.heldPose?.([0,-.07,.16]);}})];
 }
 return {plan,cleanup,returnExtras,
  collisionBoxes,
  query(type){if(type==='cans')return streetLife.robotCans();return null;},
 };
}
