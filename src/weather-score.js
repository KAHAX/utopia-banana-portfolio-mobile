// Fresh loads are random; scene resets always choose the opposite visible weather.
export function selectWeather(snow = null, random = Math.random) {
  return snow === null ? (random() < .5 ? 1 : 0) : (snow >= .5 ? 0 : 1);
}
// One timeline drives both weather and audio. Durations measured with ffprobe.
export const durations=[155.297959,295.026939];
export const crossfade=18;
export function weatherAt(elapsed,initial=0){
  let current=initial,age=Math.max(0,elapsed);
  while(age>=durations[current]){age-=durations[current]-crossfade;current=1-current;}
  const raw=Math.max(0,Math.min(1,(age-(durations[current]-crossfade))/crossfade));
  const mix=raw*raw*(3-2*raw);
  return {current,age,next:1-current,nextAge:Math.max(0,age-(durations[current]-crossfade)),mix,snow:current===1?1-mix:mix};
}
const previewOffset=typeof location!=='undefined'?Math.max(0,Math.min(600,Number(new URLSearchParams(location.search).get('weatherTime'))||0)):0;
let initial=0,epoch=null,lastTime=0,previousSnow=null;
function stateAt(age){
  const score=weatherAt(age,initial);
  if(previousSnow!==null && age<2.4){
    const t=Math.max(0,age/2.4);
    score.snow=previousSnow+(score.snow-previousSnow)*t*t*(3-2*t);
  }
  return score;
}
export const weatherScore={
  reset(choice){initial=choice;epoch=null;previousSnow=null;},
  toggle(){
    previousSnow=this.state.snow;
    initial=previousSnow>=.5?0:1;
    epoch=lastTime;
    return initial;
  },
  restartNight(){
    previousSnow=this.state.snow;
    initial=previousSnow>=.5?1:0;
    epoch=lastTime;
  },
  tick(t){lastTime=t;if(epoch===null)epoch=t-previewOffset;return stateAt(t-epoch);},
  get state(){return stateAt(epoch===null?0:lastTime-epoch);}
};