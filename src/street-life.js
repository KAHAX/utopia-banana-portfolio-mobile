import {weatherScore} from './weather-score.js';
import { lampPivot, lampTurn } from './lamp-pose.js';
import { sounds } from './sounds.js';
import impactCues from './can-impact-cues.json' with { type: 'json' };
import * as THREE from 'three';

// Geometry and cat/can keyframes are authored in scene3_updated_v56.blend.
// This controller only schedules clips, perch travel and moth flight.
export function createStreetLife(world, mixer, idleActions) {
  let audio=null;
  function meow(){
    // User-click audio only; a soft voiced meow with a falling vowel formant.
    const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;
    audio ||= new Audio();audio.resume().catch(()=>{});
    const t=audio.currentTime+.68,osc=audio.createOscillator(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    osc.type='sawtooth';osc.frequency.setValueAtTime(540,t);osc.frequency.exponentialRampToValueAtTime(780,t+.16);osc.frequency.exponentialRampToValueAtTime(320,t+.72);
    filter.type='bandpass';filter.Q.value=2.2;filter.frequency.setValueAtTime(1350,t);filter.frequency.exponentialRampToValueAtTime(680,t+.72);
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.13,t+.10);gain.gain.exponentialRampToValueAtTime(.001,t+.76);
    osc.connect(filter).connect(gain).connect(audio.destination);osc.start(t);osc.stop(t+.8);osc.onended=()=>{osc.disconnect();filter.disconnect();gain.disconnect();};
  }
  const find = n => world.getObjectByName(n) || world.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(n));
  const bird = find('V53 Bird flight controller');
  const cat = find('CAT | cowcoat ambient controller');
  const wings=[];
  bird?.traverse(o=>{const index=o.morphTargetDictionary?.Flight_WingFlutter;if(index!==undefined)wings.push({mesh:o,index});});
  const moths = [0,1,2,3].map(i=>find('V53 Moth '+i)).filter(Boolean);
  const targets=[];
  const tag=(root,kind)=>root?.traverse(o=>{if(o.isMesh && !o.userData.isOutline){o.userData.hit=kind;targets.push(o);}});
  tag(bird,'bird');tag(cat,'cat');
  // Existing printed sleeves occupy adjacent 0.2-wide atlas cells.
  // Only street-can material instances change; geometry and physics stay intact.
  const canVariants=[1,4,2,5,3];
  for(let i=0;i<5;i++){
    const root=find('V53 Stack can '+i),variant=canVariants[i];
    const lacquer=find('C'+variant+' S3 printed coloured can');
    root?.traverse(o=>{
      if(!o.isMesh || o.userData.isOutline)return;
      const swap=m=>{
        if(m.name==='V5 AI portfolio printed covers' && m.map){
          const copy=m.clone();copy.map=m.map.clone();
          copy.map.offset.x+=(variant-1)*.2;
          copy.map.needsUpdate=true;
          return copy;
        }
        if(m.name==='C1 S3 lacquer' && lacquer?.material)return lacquer.material;
        return m;
      };
      o.material=Array.isArray(o.material)?o.material.map(swap):swap(o.material);
    });
    tag(root,'streetCan');
  }
  tag(find('V53 Ground collision can'),'streetCan');
  const actions=prefix=>(world.userData.clips||[]).filter(c=>c.name.startsWith(prefix)).map(c=>mixer.clipAction(c));
  const catActions=actions('Interact_Cat_');
  const canActions=actions('Interact_Cans_');
  // Group the two already-discarded street cans without altering their geometry.
  const looseCans=[];
  for(const code of ['C2','C4']){
    const parts=[];world.traverse(o=>{if(o.name.startsWith('R24 street discarded '+code+' '))parts.push(o);});
    const roots=parts.filter(o=>!parts.includes(o.parent));if(!roots.length)continue;
    world.updateMatrixWorld(true);const box=new THREE.Box3();roots.forEach(o=>box.union(new THREE.Box3().setFromObject(o)));
    const group=new THREE.Group();group.name='Guigui recoverable discarded '+code;world.add(group);
    group.position.copy(world.worldToLocal(box.getCenter(new THREE.Vector3())));group.updateMatrixWorld(true);
    roots.forEach(o=>group.attach(o));tag(group,'streetCan');looseCans.push(group);
  }
  const robotCans=[...Array.from({length:5},(_,i)=>find('V53 Stack can '+i)),find('V53 Ground collision can'),...looseCans].filter(Boolean);
  const canOriginals=robotCans.map(o=>({o,parent:o.parent,p:o.position.clone(),q:o.quaternion.clone(),s:o.scale.clone()}));
  const robotTaken=new Set();
  function robotClaimCan(o){
    if(!cansFallen||canTime<3||robotTaken.has(o)||!robotCans.includes(o))return null;
    const p=o.position.clone(),q=o.quaternion.clone();
    canActions.filter(a=>a.getClip().name.endsWith(o.name)).forEach(a=>a.stop());
    o.position.copy(p);o.quaternion.copy(q);robotTaken.add(o);
    return {object:o,finish(){o.visible=false;}};
  }
  let canCue=0,canTime=0;
  const catIdle=idleActions.filter(a=>a.getClip().name.startsWith('Cat_'));
  const birdIdle=idleActions.filter(a=>a.getClip().name.startsWith('Bird_'));
  const home=bird?.position.clone() || new THREE.Vector3();
  const mail=new THREE.Vector3(1.01,1.445,.19);
  const baseQ=bird?.quaternion.clone() || new THREE.Quaternion();
  let destination=home.clone(),flight=null,landingTime=-1,away=false,catTime=-1,cansFallen=false,clock=0;
  let nextWingSound=0;
  const flap=value=>wings.forEach(w=>w.mesh.morphTargetInfluences[w.index]=value);
  const ease=x=>x*x*(3-2*x);
  function startFlight(to,duration=1.8,kind='perch'){
    if(!bird)return;
    landingTime=-1;nextWingSound=clock;
    flight={from:bird.position.clone(),to:to.clone(),start:clock,duration,kind};
    bird.visible=true;
    birdIdle.forEach(a=>a.fadeOut(.18));
  }
  function click(kind){
    if(kind==='bird'){
      if(away)return true;
      sounds.play('bird');
      away=true;startFlight(new THREE.Vector3(home.x-2.8,4.6,-2.0),1.75,'away');return true;
    }
    if(kind==='cat'){
      if(catTime>=0 || !catActions.length)return true;
      catTime=0;meow();catIdle.forEach(a=>a.fadeOut(.45));
      catActions.forEach(a=>{a.reset().setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.setEffectiveWeight(1).fadeIn(.45).play();});
      return true;
    }
    if(kind==='streetCan'){
      if(cansFallen)return true;
      cansFallen=true;
      canActions.forEach(a=>{a.reset().setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.setEffectiveWeight(1).play();});
      return true;
    }
    return false;
  }
  function mode(m){
    const next=['mailbox','profile'].includes(m)?mail:home;
    if(next.distanceTo(destination)<.001)return;
    destination.copy(next);
    if(!away)startFlight(destination,1.9);
  }
  const mothTravel=moths.map(()=>0);
  function tick(dt,daylight=0){
    clock+=dt;
    if(cansFallen){
      const before=canTime;canTime+=dt;
      while(canCue<impactCues.length && impactCues[canCue][0]<=canTime){
        const [time,gain]=impactCues[canCue++];
        if(time>=before && dt<.25)sounds.play(weatherScore.state.snow>.5?'snowCan':'can',gain);
      }
    }
    if(catTime>=0){
      catTime+=dt;
      if(catTime>=2.95){
        catTime=-1;catActions.forEach(a=>a.fadeOut(.45));
        catIdle.forEach(a=>a.reset().setEffectiveWeight(1).fadeIn(.45).play());
      }
    }
    if(flight && bird){
      const t=clock-flight.start;
      if(flight.kind==='waiting'){
        if(t>=2.3)startFlight(destination,1.75,'return');
      }else{
        const k=THREE.MathUtils.clamp((t-.6)/(flight.duration-.6),0,1),e=ease(k);
        bird.position.lerpVectors(flight.from,flight.to,e);
        bird.position.y+=Math.sin(Math.PI*k)*.48;
        // Soft takeoff/landing envelope, quick alternating wing strokes.
        const lift=Math.min(1,t*10,(1-k)*8);
        if(clock>=nextWingSound && lift>.1){sounds.play('wings',lift);nextWingSound=clock+.35;}
        flap((.5+.5*Math.sin(t*18))*lift);
        bird.quaternion.copy(baseQ).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.sin(Math.PI*k)*.12*Math.sign(flight.to.x-flight.from.x)));
        if(k===1){
          flap(0);bird.quaternion.copy(baseQ);
          if(flight.kind==='away'){bird.visible=false;flight={kind:'waiting',start:clock};}
          else{nextWingSound=clock;landingTime=flight.to.distanceTo(mail)<.001?clock:-1;flight=null;away=false;birdIdle.forEach(a=>a.reset().fadeIn(.3).play());}
        }
      }
    }
    if(!flight || flight.kind==='waiting'){
      const t=landingTime<0?2:clock-landingTime;
      // Three settling strokes after touchdown, fading into folded wings.
      if(t<1.2){
        if(clock>=nextWingSound){sounds.play('wings',.8*(1-t/1.5));nextWingSound=clock+.4;}
        const envelope=Math.min(1,t/.12)*Math.min(1,(1.2-t)/.3);
        flap(Math.pow(Math.sin(Math.PI*t/ .4),2)*envelope);
      }else{flap(0);landingTime=-1;}
    }
    moths.forEach((m,i)=>{
      // Stagger departures as the lamp loses its glow. Integrating travel
      // also lets a quick manual reversal turn the same flight back home.
      const leaving=daylight>.16+i*.068;
      const progress=mothTravel[i]=THREE.MathUtils.clamp(mothTravel[i]+(leaving?1:-1)*dt/(4.0+i*.55),0,1);
      m.visible=progress<1;
      if(!m.visible)return;
      const t=clock*(1.6+i*.21)+i*1.9;
      const lastX=m.position.x,lastZ=m.position.z;
      m.position.set(-.75+Math.cos(t)*(.11+i*.023),3.04+Math.sin(t*1.7)*.075,-.62+Math.sin(t)*(.10+i*.02));
      m.position.sub(lampPivot).applyQuaternion(lampTurn).add(lampPivot);
      const ease=progress*progress*(3-2*progress), angle=1.7+i*.85;
      const range=ease*(5.8+i*.36);
      m.position.x+=Math.cos(angle)*range+ease*Math.sin(t*.74+i)*.24;
      m.position.y+=ease*(3.1+i*.28)+progress*Math.sin(t*1.3)*.16;
      m.position.z+=Math.sin(angle)*range;
      if(progress===0)m.rotation.y=-t;
      else{
        const heading=Math.atan2(m.position.x-lastX,m.position.z-lastZ);
        const turn=heading-m.rotation.y;
        m.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-7*dt));
      }
      m.children.forEach(w=>{if(w.name.includes('wing'))w.rotation.z=Number(w.userData.utopiaWing || (w.name.endsWith('-1')?-1:1))*(.2+Math.sin(clock*75+i)*.9);});
    });
  }
  const sphere=new THREE.Sphere(),point=new THREE.Vector3();
  function pick(raycaster){
    // Small animated animals need a forgiving hit area; skinned mesh bounds
    // alone can lag the current pose and miss a click during idle motion.
    for(const [o,kind,r,dy] of [[bird,'bird',.17,0],[cat,'cat',.22,.20]]){
      if(!o || !o.visible)continue;
      o.updateWorldMatrix(true,false);
      sphere.center.set(0,dy,0).applyMatrix4(o.matrixWorld);sphere.radius=r;
      if(raycaster.ray.intersectSphere(sphere,point))return {kind,obj:o,point:point.clone()};
    }
    return null;
  }
  function reset(){
    flight=null;landingTime=-1;away=false;catTime=-1;cansFallen=false;canTime=0;canCue=0;nextWingSound=0;clock=0;
    destination.copy(home);
    [...catActions,...canActions].forEach(a=>a.stop());
    [...catIdle,...birdIdle].forEach(a=>a.stop().reset().setEffectiveWeight(1).setEffectiveTimeScale(1).play());
    if(bird){bird.position.copy(home);bird.quaternion.copy(baseQ);bird.visible=true;}
    flap(0);mixer.update(0);
    robotTaken.clear();for(const s of canOriginals){s.parent.add(s.o);s.o.position.copy(s.p);s.o.quaternion.copy(s.q);s.o.scale.copy(s.s);s.o.visible=true;}
    if(audio){audio.close().catch(()=>{});audio=null;}
  }
  return {targets,click,mode,tick,pick,reset,robotClaimCan,robotCans(){return {fallen:cansFallen,settled:canTime>=3,items:robotCans.filter(o=>o.visible&&!robotTaken.has(o))};}};
}

