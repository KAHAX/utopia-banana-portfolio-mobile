import {weatherScore} from './weather-score.js';
import * as THREE from 'three';
import {sounds} from './sounds.js';
const scoreTracks = [
 {file:'lofi-girl.mp3', title:'ローファイ少女は今日も寝不足', id:'background-music'},
 {file:'snow-lights.mp3', title:'Lights Frightened The Captain', id:'snow-music'},
 {file:'harui-youre-here.mp3', title:"you're here", id:'day-music'},
];
const tapeTitles=['247','浆果','“Secret love”90s pluggnb type beat','さみしいおばけと東京の月','First Love-Reasonless Love-(TVインストゥルメンタル)'];
const tracks=scoreTracks.map(track=>{
 const audio=new Audio();
 audio.dataset.source=new URL('audio/'+track.file,document.baseURI).href;
 audio.id=track.id;audio.hidden=true;audio.loop=!!track.loop;audio.preload='none';audio.volume=1;
 document.body.append(audio);
 return audio;
});
// Unlock unused media elements during the radio gesture without fetching full songs.
const silentClip='data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';
let ctx,analyser,gain,enabled=false,playing=false,daylight=0;
let dayAge=0, daySourceReady=false, daySourceRequest=null;
const seekOnStart=[true,true,true];
// Some static servers ignore Range. Keep their first full response and let
// the browser seek the compressed bytes locally, including after radio-off.
function prepareDaySource(){
 if(daySourceRequest)return;
 const audio=tracks[2];
 daySourceRequest=fetch(audio.dataset.source,{headers:{Range:'bytes=0-0'}})
  .then(async response=>{
   if(response.status===200)audio.dataset.source=URL.createObjectURL(await response.blob());
   else if(response.body)await response.body.cancel();
  }).catch(()=>{}).finally(()=>{daySourceReady=true;});
}
function alignScoreTrack(i,score){
 const audio=tracks[i];
 if(audio.readyState<1 || audio.seeking || (audio.currentSrc && audio.currentSrc!==audio.dataset.source))return;
 const age=i===2?dayAge:i===score.current?score.age:score.nextAge;
 const position=Number.isFinite(audio.duration)?Math.min(age,audio.duration):age;
 if(seekOnStart[i] || (i===2 && Math.abs(audio.currentTime-position)>1)){
  if(Math.abs(audio.currentTime-position)>.05)audio.currentTime=position;
  seekOnStart[i]=false;
 }
}
tracks.forEach((audio,i)=>audio.addEventListener('loadedmetadata',()=>{
 if(enabled&&activeTape===null&&audio.currentSrc===audio.dataset.source)alignScoreTrack(i,weatherScore.state);
}));
const weights=[0,0,0];
const channels=[],pending=new Set();
const audioNotice=document.createElement('div');audioNotice.setAttribute('role','status');audioNotice.style.cssText='position:fixed;bottom:85px;left:50%;transform:translateX(-50%);color:#fff;font:12px sans-serif;z-index:150;pointer-events:none';document.body.append(audioNotice);
function reportAudioError(error){audioNotice.textContent='音乐未能播放，请再点击收音机 / Tap radio to retry';bottom.dataset.audioError=error.message;enabled=false;pause();}
let visualDirty=false;
const FFT_SIZE=2048,BIN_COUNT=FFT_SIZE/2,BAR_COUNT=96,WAVE_POINTS=128;
const spectrum=new Uint8Array(BIN_COUNT),prevSpectrum=new Float32Array(BIN_COUNT);
const waveform=new Uint8Array(FFT_SIZE);waveform.fill(128);
const rawBars=new Float32Array(BAR_COUNT),levels=new Float32Array(BAR_COUNT),smoothed=new Float32Array(BAR_COUNT);
const zonePeaks=new Float32Array(4).fill(.35);
const ribbon=new Float32Array(WAVE_POINTS),prevRibbon=new Float32Array(WAVE_POINTS);
// Monotonic non-symmetric frequency layout (~65 Hz - 4.8 kHz) with a sculpted single-center-peak
// silhouette: one organic main peak in the center, asymmetric lively secondary ripples toward both edges.
const barBands=Array.from({length:BAR_COUNT},(_,i)=>{
 const u=i/(BAR_COUNT-1);
 const minBin=2.8,maxBin=205;
 const fBin=minBin*Math.pow(maxBin/minBin,u);
 const tilt=.72+1.85*Math.pow(u,.80);
 const dCenter=u-.5;
 // Single graceful central crown (no twin-peak split, no center dip) tapering naturally to both flanks.
 const centerCrown=Math.exp(-(dCenter*dCenter)/.042);
 const flankTaper=Math.pow(Math.sin(Math.PI*(.03+.94*u)),.55);
 const env=(.28+.72*centerCrown)*flankTaper;
 const zoneIdx=Math.min(3,Math.floor(u*4));
 return {fBin,u,tilt,env,centerCrown,zoneIdx};
});
const screen=document.createElement('canvas');screen.width=512;screen.height=64;
const bottom=document.createElement('canvas');bottom.id='music-waveform';bottom.width=1200;bottom.height=144;bottom.setAttribute('aria-hidden','true');document.body.append(bottom);
const caption=document.createElement('div');
caption.id='music-track-name';
caption.setAttribute('role','status');
document.body.append(caption);
function setTitle(title){
 if(caption.textContent!==title)caption.textContent=title;
}
const texture=new THREE.CanvasTexture(screen);texture.colorSpace=THREE.SRGBColorSpace;texture.minFilter=THREE.LinearFilter;texture.generateMipmaps=false;

// Two lazy decks keep switching gap-free without downloading every cassette.
const tapeDecks=[];let activeTape=null,tapeOwner=null,tapeDeck=-1,tapeToken=0;
const musicEvent=()=>window.dispatchEvent(new Event('radio-music-change'));
function ramp(param,value,seconds=1.1){param.cancelAndHoldAtTime(ctx.currentTime);param.linearRampToValueAtTime(value,ctx.currentTime+seconds);}
function prepareTapes(){prepare();if(tapeDecks.length)return;
 for(let i=0;i<2;i++){const audio=new Audio();audio.preload='none';audio.loop=true;audio.hidden=true;audio.id='cassette-deck-'+i;document.body.append(audio);const level=ctx.createGain();level.gain.value=0;ctx.createMediaElementSource(audio).connect(level);level.connect(analyser);tapeDecks.push({audio,level});}
}
async function playTape(index,owner='player',opts={}){
 if(!Number.isInteger(index)||index<0||index>4||(tapeOwner==='player'&&owner!=='player'))return false;
 const delayMs=Math.max(0,Number(opts?.delayMs)||0);
 prepareTapes();sounds.unlock();const token=++tapeToken;const next=tapeDeck===0?1:0,deck=tapeDecks[next];
 deck.token=token;deck.audio.pause();deck.level.gain.cancelScheduledValues(ctx.currentTime);deck.level.gain.value=0;
 deck.audio.src=new URL(`audio/cassettes/b${index+1}.mp3`,document.baseURI).href;
 activeTape=index;tapeOwner=owner;enabled=true;musicEvent();
 // Call ctx.resume() & deck.audio.play() synchronously inside the user gesture to satisfy iOS/Chrome autoplay policy.
 const resumeP=ctx.resume();
 const playP=deck.audio.play();
 try{await Promise.all([resumeP,playP]);if(token!==tapeToken){if(deck.token===token)deck.audio.pause();return false;}
  const activate=()=>{
   if(token!==tapeToken)return;
   tapeDeck=next;deck.title=tapeTitles[index];setTitle(deck.title);playing=true;visualDirty=true;bottom.classList.add('playing');audioNotice.textContent='';
   ramp(gain.gain,.20);channels.forEach(c=>ramp(c.gain,0));
   tapeDecks.forEach((d,i)=>ramp(d.level.gain,i===next?1:0));
   setTimeout(()=>{if(token===tapeToken){tracks.forEach(a=>a.pause());tapeDecks.forEach((d,i)=>{if(i!==next)d.audio.pause();});}},1200);
   musicEvent();
  };
  if(delayMs>0){setTimeout(activate,delayMs);}else{activate();}
  return true;
 }catch(e){if(token===tapeToken){activeTape=null;tapeOwner=null;musicEvent();reportAudioError(e);}return false;}
}
function stopTape(owner='player'){
 if(tapeOwner==='player'&&owner!=='player')return false;
 const token=++tapeToken;activeTape=null;tapeOwner=null;enabled=false;musicEvent();
 if(ctx){ramp(gain.gain,0,.5);setTimeout(()=>{if(token===tapeToken)pause();},550);}else pause();return true;
}

function prepare(){
 if(ctx)return;
 ctx=new AudioContext();analyser=ctx.createAnalyser();
 analyser.fftSize=FFT_SIZE;analyser.smoothingTimeConstant=.48;
 analyser.minDecibels=-84;analyser.maxDecibels=-16;
 gain=ctx.createGain();gain.gain.value=0;
 for(const audio of tracks){const source=ctx.createMediaElementSource(audio),level=ctx.createGain();level.gain.value=0;source.connect(level);level.connect(analyser);channels.push(level);}
 analyser.connect(gain);gain.connect(ctx.destination);
}
function pause(){
 visualDirty=playing||visualDirty;playing=false;
 tracks.forEach(a=>a.pause());tapeDecks.forEach(d=>d.audio.pause());
 if(gain){gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.value=0;}
 bottom.classList.remove('playing');setTitle('');
}
function syncTracks(){
 if(!playing||!enabled||activeTape!==null)return;
 const s=weatherScore.state;
 const night=Math.cos(daylight*Math.PI/2);
 weights[s.current]=night*Math.cos(s.mix*Math.PI/2);
 weights[1-s.current]=night*Math.sin(s.mix*Math.PI/2);
 weights[2]=Math.sin(daylight*Math.PI/2);
 let dominant=-1;
 for(let i=0;i<tracks.length;i++){
  const audio=tracks[i],weight=weights[i];
  channels[i].gain.setTargetAtTime(weight,ctx.currentTime,.08);
  if(weight<.0001){
   if(!pending.has(i)&&!audio.paused)audio.pause();
   continue;
  }
  if(i===2&&!daySourceReady){prepareDaySource();continue;}
  if(pending.has(i))continue;
  if(i===2&&audio.src===audio.dataset.source&&audio.ended&&dayAge>=audio.duration-.05)continue;
  if(audio.src!==audio.dataset.source || audio.paused){
   if(audio.src!==audio.dataset.source)audio.src=audio.dataset.source;
   seekOnStart[i]=true;
   alignScoreTrack(i,s);
   pending.add(i);
   audio.play().then(()=>{
    if(!enabled||document.hidden)audio.pause();
   }).catch(error=>{
    if(error.name!=='AbortError'&&enabled&&activeTape===null&&weights[i]>=.0001)reportAudioError(error);
   }).finally(()=>pending.delete(i));
  }else{
   alignScoreTrack(i,s);
   if(dominant<0||weight>weights[dominant])dominant=i;
  }
 }
 if(dominant>=0)setTitle(scoreTracks[dominant].title);
}
async function play(){
 prepare();if(!enabled||document.hidden)return;audioNotice.textContent='';
 if(activeTape!==null&&tapeDeck>=0){
  await ctx.resume();await tapeDecks[tapeDeck].audio.play();
  if(!enabled||document.hidden)return;
  playing=true;ramp(gain.gain,.20);bottom.classList.add('playing');setTitle(tapeDecks[tapeDeck].title);return;
 }
 const resume=ctx.resume();
 playing=true;syncTracks();
 for(const audio of tracks){
  if(audio.src)continue;
  audio.src=silentClip;
  audio.play().then(()=>{if(audio.src===silentClip)audio.pause();}).catch(()=>{});
 }
 await resume;
 if(!enabled||document.hidden)return;
 gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setValueAtTime(0,ctx.currentTime);gain.gain.linearRampToValueAtTime(.20,ctx.currentTime+1.2);bottom.classList.add('playing');
}
function toggle(){if(activeTape!==null){sounds.play('radioOff');stopTape();return;}++tapeToken;tapeDecks.forEach(d=>{d.audio.pause();d.level.gain.cancelScheduledValues(ctx.currentTime);d.level.gain.value=0;});enabled=!enabled;sounds.unlock();sounds.play(enabled?'radioOn':'radioOff');if(enabled)void play();else pause();}
function reset(){++tapeToken;activeTape=null;tapeOwner=null;tapeDeck=-1;tapeDecks.forEach(d=>{d.level.gain.cancelScheduledValues(ctx.currentTime);d.level.gain.value=0;});musicEvent();enabled=false;pause();tracks.forEach(a=>a.currentTime=0);}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else if(enabled)void play();});
// Real-time spectral-contrast peaks + beat flux + auto-leveled live waveform ribbon.
let energy=0,beatPulse=0,runningPeak=.38,waveRms=.12,last=0,hasTimeDomain=false;
function readSpectrum(fBin){
 const idx=Math.floor(fBin),frac=fBin-idx;
 const a=spectrum[Math.min(BIN_COUNT-1,Math.max(0,idx))]/255;
 const b=spectrum[Math.min(BIN_COUNT-1,Math.max(0,idx+1))]/255;
 return a+(b-a)*frac;
}
function draw(canvas,small){
 const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;c.clearRect(0,0,w,h);
 if(small){c.fillStyle='#071319';c.fillRect(0,0,w,h);}
 if(!playing)return;
 const mid=h*.60,step=w/BAR_COUNT,size=Math.min(step*.66,h*.033),gap=size*.46;
 const bars=c.createLinearGradient(0,mid,0,0);bars.addColorStop(0,'#ae38d1');bars.addColorStop(.52,'#ff76b5');bars.addColorStop(1,'#ffe6a0');
 c.fillStyle=bars;c.shadowColor='#ff4e9e';c.shadowBlur=(small?5:11)+beatPulse*(small?3:7);
 for(let i=0;i<BAR_COUNT;i++){
  const v=smoothed[i];
  const n=Math.max(1,Math.floor(v*h*.56/(size+gap)));
  for(let j=0;j<n;j++)c.fillRect(i*step+(step-size)/2,mid-(j+1)*(size+gap),size,size);
 }
 // Both the crisp dot spires and live audio ribbon share one luminous baseline.
 const baseline=mid,grad=c.createLinearGradient(0,0,w,0);
 grad.addColorStop(0,'#ffe7a1');grad.addColorStop(.45,'#ff89b9');grad.addColorStop(1,'#b66dff');
 c.strokeStyle=grad;c.shadowBlur=(small?7:15)+beatPulse*(small?4:8);
 c.lineWidth=small?.7:1.2;c.globalAlpha=.62;c.beginPath();c.moveTo(0,mid);c.lineTo(w,mid);c.stroke();
 c.globalAlpha=1;c.lineWidth=small?1.4:2.6;
 const ampScale=h*(small?.34:.36);
 for(let layer=0;layer<2;layer++){
  const src=layer?prevRibbon:ribbon;
  c.globalAlpha=layer?.30:1;c.beginPath();
  for(let i=0;i<WAVE_POINTS;i++){
   const u=i/(WAVE_POINTS-1),env=Math.pow(Math.sin(Math.PI*u),.75);
   const y=baseline+src[i]*env*ampScale;
   if(i===0)c.moveTo(0,y);
   else{
    const pu=(i-1)/(WAVE_POINTS-1),penv=Math.pow(Math.sin(Math.PI*pu),.75);
    const py=baseline+src[i-1]*penv*ampScale;
    c.quadraticCurveTo(pu*w,py,((pu+u)*.5)*w,(py+y)*.5);
   }
  }
  c.lineTo(w,baseline);c.stroke();
 }
 c.globalAlpha=1;c.shadowBlur=0;
}
export const radioMusic={texture,toggle,reset,playTape,stopTape,toggleRobot(){if(tapeOwner!=='player')toggle();},get activeTape(){return activeTape;},get owner(){return tapeOwner;},get playerLocked(){return tapeOwner==='player';},get playing(){return playing;},tick(t){
 if(!playing&&!visualDirty)return;
 if(t-last<1/60)return;last=t;
 if(playing){syncTracks();
  analyser.getByteFrequencyData(spectrum);
  hasTimeDomain=typeof analyser.getByteTimeDomainData==='function';
  if(hasTimeDomain)analyser.getByteTimeDomainData(waveform);
  // Real-time band energy + positive spectral flux (beat/note transients).
  let bass=0,mid=0,high=0,bassFlux=0,midFlux=0,highFlux=0,framePeak=0;
  for(let b=2;b<320;b++){
   const cur=spectrum[b]/255,diff=Math.max(0,cur-prevSpectrum[b]);
   prevSpectrum[b]=cur;
   if(cur>framePeak)framePeak=cur;
   if(b<=14){bass+=cur;bassFlux+=diff;}
   else if(b<=88){mid+=cur;midFlux+=diff;}
   else{high+=cur;highFlux+=diff;}
  }
  bass/=13;mid/=74;high/=232;
  bassFlux/=13;midFlux/=74;highFlux/=232;
  const instantEnergy=bass*.44+mid*.38+high*.18;
  energy+=(instantEnergy-energy)*(instantEnergy>energy?.42:.16);
  const fluxTotal=Math.min(1,bassFlux*5.8+midFlux*3.8+highFlux*2.6);
  beatPulse=Math.max(fluxTotal,beatPulse*.82);
  runningPeak=Math.max(.26,Math.min(.94,Math.max(framePeak,runningPeak*.992)));
  const gainComp=.32+.68/runningPeak;
  // Pass 1: sample continuous fractional FFT spectrum and track 4 broad regional peaks
  // so bass, low-mids, vocals, and treble stay balanced across the full width without flattening valleys.
  const zMax=[0,0,0,0];
  for(let i=0;i<BAR_COUNT;i++){
   const {fBin,tilt,zoneIdx}=barBands[i];
   const v=(readSpectrum(fBin)*.64+readSpectrum(fBin*1.035)*.22+readSpectrum(fBin*.965)*.14)*tilt;
   rawBars[i]=v;
   if(v>zMax[zoneIdx])zMax[zoneIdx]=v;
  }
  for(let z=0;z<4;z++)zonePeaks[z]=Math.max(.20,Math.min(.98,Math.max(zMax[z],zonePeaks[z]*.994)));
  for(let i=0;i<BAR_COUNT;i++){
   const z=barBands[i].zoneIdx;
   const norm=.38*gainComp+.62/zonePeaks[z];
   rawBars[i]*=norm;
  }
  // Pass 2: local spectral-contrast sharpening + unified central beat lift (no hard ceiling clipping!).
  let targetMax=0;
  for(let i=0;i<BAR_COUNT;i++){
   let neigh=0,cnt=0;
   for(let k=-6;k<=6;k++){
    const j=i+k;
    if(j>=0&&j<BAR_COUNT){neigh+=rawBars[j];cnt++;}
   }
   const localMean=neigh/cnt;
   const {u,env,centerCrown}=barBands[i];
   const prominence=Math.max(0,rawBars[i]-localMean*.58);
   const bandFlux=u<.25?bassFlux:u<.68?midFlux:highFlux;
   // Core musical pulse lifts the single central crown smoothly while keeping sharp asymmetric detail.
   const corePulse=(bass*.55+mid*.45)*gainComp*centerCrown*.62;
   const base=rawBars[i]*.40+prominence*1.32+corePulse;
   // Soft knee instead of hard clamp so loud choruses keep natural pointed peaks without flat-topping.
   const shaped=Math.pow(Math.max(0,base),1.52)+bandFlux*1.35*(.35+prominence*1.2)+beatPulse*centerCrown*.26;
   const val=shaped*env;
   smoothed[i]=val;
   if(val>targetMax)targetMax=val;
  }
  // Proportional headroom limiter: scales peaks together if any bar exceeds 0.94 so tops never flatten.
  const headroom=targetMax>.94?(.94/targetMax):1;
  for(let i=0;i<BAR_COUNT;i++){
   const {u}=barBands[i];
   const target=smoothed[i]*headroom;
   const rate=target>levels[i]?.68:(.15+.10*u);
   levels[i]+=(target-levels[i])*rate;
  }
  // Light 3-tap smoothing keeps peaks sharp and delicate without jagged flicker.
  for(let i=0;i<BAR_COUNT;i++){
   const l=levels[i>0?i-1:0],m=levels[i],r=levels[i<BAR_COUNT-1?i+1:BAR_COUNT-1];
   smoothed[i]=l*.12+m*.76+r*.12;
  }
  // Auto-leveled, trigger-stabilized live waveform ribbon (always expressive even on soft piano tracks).
  prevRibbon.set(ribbon);
  if(hasTimeDomain){
   let trigger=0,sq=0;
   for(let k=1;k<384;k++){if(waveform[k-1]<128&&waveform[k]>=128){trigger=k;break;}}
   const span=Math.min(FFT_SIZE-trigger,768);
   for(let k=0;k<span;k+=4){const d=(waveform[trigger+k]-128)/128;sq+=d*d;}
   const curRms=Math.sqrt(sq/(span/4));
   waveRms+=(curRms-waveRms)*(curRms>waveRms?.35:.08);
   const autoWaveGain=curRms<.004?0:Math.min(5.2,.44/Math.max(.055,waveRms))*(.82+beatPulse*.48);
   for(let i=0;i<WAVE_POINTS;i++){
    const idx=trigger+Math.floor((i/(WAVE_POINTS-1))*(span-1));
    const s=((waveform[idx]-128)/128)*autoWaveGain;
    const clamped=Math.max(-.95,Math.min(.95,s));
    ribbon[i]+=(clamped-ribbon[i])*.42;
   }
  }else{
   for(let i=0;i<WAVE_POINTS;i++){
    const u=i/(WAVE_POINTS-1);
    const s=Math.sin(u*18-t*3.2)*energy*.65;
    ribbon[i]+=(s-ribbon[i])*.35;
   }
  }
 }else{
  levels.fill(0);smoothed.fill(0);rawBars.fill(0);zonePeaks.fill(.35);ribbon.fill(0);prevRibbon.fill(0);prevSpectrum.fill(0);energy=0;beatPulse=0;waveRms=.12;
 }
 draw(screen,true);draw(bottom,false);texture.needsUpdate=true;visualDirty=false;
},restartPhase(day){
 if(day){dayAge=0;seekOnStart[2]=true;}
 else{seekOnStart[0]=seekOnStart[1]=true;}
},setDaylight(value,age=0){if(age<dayAge)seekOnStart[2]=true;dayAge=age;daylight=Math.min(1,Math.max(0,value));}};
draw(screen,true);
