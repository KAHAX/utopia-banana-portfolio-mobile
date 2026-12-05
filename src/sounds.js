// Preloaded aluminum recordings and procedural interaction Foley.
export function createSoundBank(host=globalThis) {
  let ctx=null,master=null,noise=null;
  const last=new Map();
  const canBuffers=[];let canVariant=0;
  // Fetch and decode real CC0 aluminum recordings ahead of interaction, without
  // opening/resuming an output context or making startup sound.
  async function prepareSamples(){
    if(!host.fetch||!host.OfflineAudioContext||!host.document)return;
    const decoder=new host.OfflineAudioContext(1,1,44100);
    for(const name of ['aluminum-impact.mp3','aluminum-bounce.mp3']){
      const response=await host.fetch(new URL('audio/'+name,host.document.baseURI));
      if(!response.ok)throw Error('Audio sample unavailable: '+name);
      const source=await decoder.decodeAudioData(await response.arrayBuffer());
      let peak=0;const data=source.getChannelData(0);
      for(const x of data)peak=Math.max(peak,Math.abs(x));
      let start=0;while(start<data.length&&Math.abs(data[start])<peak*.08)start++;
      start=Math.max(0,start-Math.floor(source.sampleRate*.003));
      const count=Math.min(data.length-start,Math.floor(source.sampleRate*.65));
      const buffer=decoder.createBuffer(source.numberOfChannels,count,source.sampleRate);
      for(let ch=0;ch<source.numberOfChannels;ch++){
        const input=source.getChannelData(ch),out=buffer.getChannelData(ch);
        for(let i=0;i<count;i++){
          const fade=Math.min(1,i/(source.sampleRate*.002),(count-i)/(source.sampleRate*.045));
          out[i]=input[start+i]*.8/Math.max(.01,peak)*Math.max(0,fade);
        }
      }
      canBuffers.push(buffer);
    }
  }
  const ready=prepareSamples().catch(error=>{host.console?.warn('Can audio preload failed',error);});

  function unlock(){
    if(!ctx){
      const Audio=host.AudioContext||host.webkitAudioContext;if(!Audio)return;
      ctx=new Audio();master=ctx.createGain();master.gain.value=.42;master.connect(ctx.destination);
      noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.5),ctx.sampleRate);
      const data=noise.getChannelData(0);let seed=12345;
      for(let i=0;i<data.length;i++){seed=(seed*16807)%2147483647;data[i]=(seed/2147483647)*2-1;}
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  }
  function tone(f,d,g,type='sine',delay=0,end=f){
    const t=ctx.currentTime+delay,o=ctx.createOscillator(),a=ctx.createGain();
    o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(20,end),t+d);
    a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.004);a.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(a).connect(master);o.start(t);o.stop(t+d+.02);o.onended=()=>{o.disconnect();a.disconnect();};
  }
  function rustle(d,g,f=1800){
    const t=ctx.currentTime,s=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),a=ctx.createGain();
    s.buffer=noise;filter.type='bandpass';filter.frequency.value=f;filter.Q.value=.7;
    a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.008);a.gain.exponentialRampToValueAtTime(.0001,t+d);
    s.connect(filter).connect(a).connect(master);s.start(t);s.stop(t+d);s.onended=()=>{s.disconnect();filter.disconnect();a.disconnect();};
  }
  function robotVowel(start,end,d,delay,g){
    const t=ctx.currentTime+delay,o=ctx.createOscillator(),lfo=ctx.createOscillator(),v=ctx.createGain(),filter=ctx.createBiquadFilter(),a=ctx.createGain();
    o.type='sawtooth';o.frequency.setValueAtTime(start,t);o.frequency.exponentialRampToValueAtTime(end,t+d);lfo.frequency.value=7.5;v.gain.value=3.8;lfo.connect(v).connect(o.frequency);
    filter.type='bandpass';filter.Q.value=1.6;filter.frequency.setValueAtTime(900,t);filter.frequency.exponentialRampToValueAtTime(1500,t+d);
    a.gain.setValueAtTime(0,t);a.gain.linearRampToValueAtTime(g,t+.025);a.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(filter).connect(a).connect(master);o.start(t);lfo.start(t);o.stop(t+d+.02);lfo.stop(t+d+.02);o.onended=()=>{o.disconnect();lfo.disconnect();v.disconnect();filter.disconnect();a.disconnect();};
  }
  function play(kind,strength=1){
    if(!ctx&&kind.startsWith('robot')&&host.navigator?.userActivation?.hasBeenActive)unlock();
    if(!ctx||ctx.state!=='running'||host.document?.hidden)return;
    const now=ctx.currentTime;if(now-(last.get(kind)??-10)<.06)return;last.set(kind,now);
    const g=Math.max(0,Math.min(1,strength));
    // Original electronic character Foley: pitch gestures, soft servos and lens taps.
    if(kind==='robotQuestion'){robotVowel(170,290,.29,0,.08*g);robotVowel(210,340,.24,.25,.07*g);tone(330,.19,.07*g,'triangle',0,640);tone(710,.23,.055*g,'sine',.20,940);tone(1420,.14,.012*g,'sine',.22,1820);}
    if(kind==='robotHappy'){robotVowel(210,310,.20,0,.07*g);robotVowel(290,220,.32,.20,.065*g);tone(440,.10,.065*g,'triangle',0,610);tone(660,.13,.06*g,'triangle',.12,820);tone(980,.20,.045*g,'sine',.25,740);}
    if(kind==='robotServo'){tone(125,.14,.024*g,'triangle',0,230);tone(610,.09,.012*g,'sine',.07,380);}
    if(kind==='robotKnock'){tone(1250,.045,.065*g,'sine',0,870);tone(2460,.028,.023*g,'sine');}
    if(kind==='robotWork'){rustle(.085,.035*g,4300);tone(170,.06,.018*g,'triangle',0,110);}
    if(kind==='robotDrink'){tone(270,.16,.035*g,'sine',0,430);tone(390,.12,.025*g,'sine',.22,240);tone(310,.19,.035*g,'triangle',.43,530);}
    if(kind==='button' && now-(last.get('select')??-10)<.10)return;
    if(kind==='button'){tone(780,.055,.09*g,'sine',0,440);rustle(.025,.06*g,2400);}
    if(kind==='coin'){[2200,3470,4830].forEach((f,i)=>tone(f,.24,.075*g/(i+1)));tone(1350,.10,.045*g,'sine',.09); }
    if(kind==='ready'){tone(880,.09,.06*g);tone(1320,.12,.055*g,'sine',.09);}
    if(kind==='select'){
      // A clean electronic confirmation, distinct from the mechanical UI click.
      tone(1480,.115,.15*g);tone(2960,.07,.028*g);
    }
    if(kind==='bird'){
      tone(2150,.095,.085*g,'sine',0,3900);
      tone(3400,.14,.065*g,'sine',.12,2450);
      tone(2800,.085,.045*g,'sine',.30,4200);
    }
    if(kind==='snowCan'){tone(140,.10,.18*g,'sine',0,65);rustle(.22,.35*g,650);tone(1800,.04,.018*g);}
    if(kind==='snow'){rustle(.4,.27*g,1100);rustle(.28,.18*g,380);}
    if(kind==='can'){
      const buffer=canBuffers[canVariant++%Math.max(1,canBuffers.length)];
      if(buffer){
        const source=ctx.createBufferSource(),gain=ctx.createGain();
        source.buffer=buffer;gain.gain.value=.85*g;source.connect(gain).connect(master);
        source.start();source.onended=()=>{source.disconnect();gain.disconnect();};
      }
    }
    if(kind==='electric'){
      const duration=Math.max(.035,Math.min(.2,strength)),t=ctx.currentTime;
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      source.buffer=noise;filter.type='highpass';filter.frequency.value=850;
      // Uneven crackling gate, not a musical buzz or an evenly spaced beep.
      gain.gain.setValueAtTime(0,t);
      for(let i=0;i<duration*1000;i+=7){
        gain.gain.setValueAtTime(i%21===0?.22:.035+(i%13)*.009,t+i/1000);
      }
      gain.gain.setTargetAtTime(.0001,t+duration-.014,.004);
      source.connect(filter).connect(gain).connect(master);source.start(t);source.stop(t+duration+.01);
      source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
      tone(100,.045,.035,'sawtooth',0,80);
    }
    if(kind==='drop'){tone(130,.15,.16*g,'sine',0,60);rustle(.09,.10*g,900);}
    if(kind==='flap'){rustle(.14,.07*g,650);tone(270,.08,.035*g,'triangle',0,170);}
    if(kind==='water'){rustle(.25,.09*g,1700);tone(520,.17,.035*g,'sine',0,180);}
    if(kind==='radioOn'||kind==='radioOff'){
      const on=kind==='radioOn',d=on?.42:.27,t=ctx.currentTime;
      const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),a=ctx.createGain();
      s.buffer=noise;f.type='bandpass';f.Q.value=.8;
      f.frequency.setValueAtTime(on?650:2600,t);f.frequency.exponentialRampToValueAtTime(on?3400:420,t+d);
      a.gain.setValueAtTime(0,t);
      for(let i=0;i<d*1000;i+=19)a.gain.setValueAtTime((i%57===0?.24:.07)*g*(1-i/(d*1100)),t+i/1000);
      a.gain.linearRampToValueAtTime(0,t+d);
      s.connect(f).connect(a).connect(master);s.start(t);s.stop(t+d);
      s.onended=()=>{s.disconnect();f.disconnect();a.disconnect();};
      tone(180,.035,.045*g,'triangle',0,80);
    }
    if(kind==='paper')rustle(.22,.075*g,2800);
    if(kind==='pouch')rustle(.28,.10*g,3600);
    if(kind==='capsule'){tone(620,.07,.09*g,'triangle',0,340);rustle(.035,.07*g,1800);}
    if(kind==='tape'){tone(240,.08,.06*g,'triangle');rustle(.08,.035*g,1600);}
    if(kind==='wings')rustle(.12,.10*g,1250);
  }
  host.document?.addEventListener('pointerdown',unlock,{capture:true,passive:true});
  host.document?.addEventListener('keydown',unlock,{capture:true});
  host.document?.addEventListener('visibilitychange',()=>{
    if(master)master.gain.setTargetAtTime(host.document.hidden?0:.42,ctx.currentTime,.025);
  });
  function reset(){if(ctx)ctx.close().catch(()=>{});ctx=null;master=null;noise=null;last.clear();}
  return {unlock,play,ready,reset};
}
export const sounds=createSoundBank();
