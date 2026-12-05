// Scheduling is independent of rendering and player state.
export function createGuiguiDirector({mode,ready=()=>true,random=Math.random,plan,startStep,tickStep,finishStep,returnPlan,park,onTask=()=>{},cleanup=()=>{},canContinue=()=>false,restRange=[5,5]}){
 let state='parked',task=null,steps=[],index=0,age=0,idle=0,cooldown=0,lastTask=null,rest=5,remaining=0,explicit=false,returnInterrupted=false;
 const restTime=()=>restRange[0]+random()*(restRange[1]-restRange[0]);
 function enter(list,name,returning=false){steps=list;index=0;age=0;task=name;state=returning?'returning':'active';onTask(name);if(!steps.length){settle();return;}startStep(steps[0],steps[1]);}
 function settle(){cleanup(task,false);park();task=null;steps=[];state='parked';idle=0;cooldown=0;rest=restTime();}
 function hide(force=false){idle=0;if((state==='returning'&&returnInterrupted)||(state==='parked'&&!force))return;remaining=0;cleanup(task,true);returnInterrupted=true;enter(returnPlan(true),'return',true);}
 function request(name){if(mode()!=='home'||!ready())return false;if(state!=='parked'){hide();return false;}const list=plan(name);if(!list?.length)return false;explicit=true;remaining=0;enter(list,name);return true;}
 function tick(dt,idleDt=dt){
  if(mode()!=='home'||!ready()){idle=0;if(state==='active'||state==='returning'&&!returnInterrupted)hide();}
  if(state==='parked'){
   if(mode()!=='home'||!ready())return;idle+=idleDt;cooldown=Math.max(0,cooldown-idleDt);
   if(idle>=Math.max(5,rest)&&cooldown===0){const next=plan(null,lastTask,random);if(next?.steps?.length){explicit=false;remaining=1+Math.floor(random()*4);enter(next.steps,next.name);}else cooldown=2;}return;
  }
  const step=steps[index];age+=Math.min(dt,.25);const u=Math.min(1,age/Math.max(.01,step.duration||1));tickStep(step,u,dt);if(u<1)return;
  finishStep(step);index++;age=0;if(index<steps.length){startStep(steps[index],steps[index+1]);return;}
  if(state==='returning'){settle();return;}lastTask=task;cleanup(task,false);
  if(!explicit&&remaining-->0&&canContinue()&&mode()==='home'&&ready()){
   const next=plan(null,lastTask,random);if(next?.steps?.length){enter(next.steps,next.name);return;}
  }returnInterrupted=false;enter(returnPlan(false),'return',true);
 }
 function reset(){cleanup(task,true);steps=[];index=0;age=idle=cooldown=0;remaining=0;returnInterrupted=false;lastTask=null;explicit=false;task=null;state='parked';rest=5;park(true);}
 return {tick,request,playerActivity:hide,hide,reset,get state(){return state;},get task(){return task;},get idle(){return idle;},get rest(){return rest;},get phase(){return index;}};
}
