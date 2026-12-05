// Independent of weather and radio playback; defaults to the existing night scene.
export function createDaylightTransition(initial=0,duration=2.4){
 let value=initial,target=initial,from=initial,age=duration,activeDuration=duration;
 return {get value(){return value;},get target(){return target;},
  toggle(seconds=duration){from=value;target=target?0:1;activeDuration=seconds;age=0;return target;},
  tick(dt){if(age>=activeDuration)return value;age=Math.min(activeDuration,age+Math.max(0,dt));const t=age/activeDuration;const k=t*t*(3-2*t);value=from+(target-from)*k;return value;}
 };
}
// MPEG Info header: 8781 frames, 1152 samples/frame at 48 kHz.
export const DAY_TRACK_SECONDS = 8781 * 1152 / 48000;
export function createDayNightCycle(initial=0){
 const transition=createDaylightTransition(initial);
 const fade=12, nightSeconds=180;
 let elapsed=0, dayAge=0, interval=initial ? DAY_TRACK_SECONDS-fade : nightSeconds;
 function change(manual){
  const target=transition.toggle(manual ? 2.4 : fade);
  elapsed=0;
  if(target)dayAge=0;
  interval=target ? DAY_TRACK_SECONDS-fade : nightSeconds+(manual ? 0 : fade);
  return target;
 }
 return {
  get value(){return transition.value;}, get target(){return transition.target;},
  get dayAge(){return dayAge;}, toggle(){return change(true);},
  tick(dt){
   if(!Number.isFinite(dt)||dt<=0)return transition.value;
   while(dt>0){
    const step=Math.min(dt,interval-elapsed);
    if(transition.target||transition.value>0)dayAge=Math.min(DAY_TRACK_SECONDS,dayAge+step);
    transition.tick(step);elapsed+=step;dt-=step;
    if(elapsed>=interval)change(false);
   }
   return transition.value;
  }
 };
}
export function createDayNight({onChange,onManualPhase=()=>{}}){
 const transition=createDayNightCycle(new URLSearchParams(location.search).get('day')==='1'?1:0);
 const button=document.createElement('button');button.id='day-night';button.type='button';
 // Fine, warm-white line art: spiral sun and crescent from the supplied reference.
 button.innerHTML=`<svg viewBox="0 0 36 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round">
 <g class="day-sun"><path d="M15 10a6 6 0 1 0 1 9c2-3 0-7-3-7s-4 3-2 5c1 1 3 0 2-1"/><path d="M11 6l1-4 1 4M6 8L3 5l1 4M3 13l-3 1 3 1M5 20l-3 3 4-1M11 23l1 5 1-5M18 8l3-4-1 5"/></g>
 <g class="day-moon"><path d="M23 6c7 1 12 7 10 14-2 7-11 10-17 6 7 0 11-4 11-10 0-4-2-7-4-10Z"/><path d="M21 22c-3 2-6 0-5-3s5-3 5 0c0 1-1 2-2 1"/></g>
 </svg>`;
 document.body.append(button);
 const header=document.getElementById('topbar');
 const align=()=>button.style.top=`${(header?.getBoundingClientRect().bottom??72)+12}px`;
 if(header)new ResizeObserver(align).observe(header);align();
 const describe=()=>{const day=!!transition.target;button.setAttribute('aria-label',day?'切换黑夜 / Switch to night':'切换白天 / Switch to day');button.setAttribute('aria-pressed',String(day));button.title=day?'切换黑夜 · Night':'切换白天 · Day';button.classList.toggle('is-day',day);};
 button.onclick=()=>{const target=transition.toggle();onManualPhase(target);describe();};describe();
 let last=-1,lastTarget=transition.target;
 return {tick(dt){const value=transition.tick(dt);if(transition.target!==lastTarget){lastTarget=transition.target;describe();}if(value!==last){last=value;onChange(value);}},get value(){return transition.value;},get dayAge(){return transition.dayAge;},get lampAvailable(){return !transition.target && transition.value<=.01;}};
}
