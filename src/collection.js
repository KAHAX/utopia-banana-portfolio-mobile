import * as T from 'three';
import {WORKS} from './data.js';
import {createOpening} from './product-opening.js';
// Session-only collection: never writes storage and never listens to robot loot.
export function createCollection({makeModel,music,onUse,onActivity=()=>{}}){
 const collected=new Set(),names=['书本','磁带','饮料','包装','扭蛋'];let category=-1,open=false,renderer=null,models=[],last=0,raf=0;
 const root=document.createElement('aside');root.id='collection';root.setAttribute('aria-label','本轮收藏 / Collection');
 const categories=document.createElement('div');categories.className='collection-categories';categories.hidden=true;
 const trigger=document.createElement('button');trigger.className='collection-trigger';trigger.title='本轮收藏 / Collection';trigger.setAttribute('aria-label','本轮收藏 0/25');trigger.setAttribute('aria-expanded','false');
 const dots=WORKS.map(w=>{const d=document.createElement('i');d.title=w.code+' '+w.title;trigger.append(d);return d;});
 const tray=document.createElement('div');tray.className='collection-tray';tray.hidden=true;
 const status=document.createElement('span');status.className='collection-status';status.setAttribute('role','status');
 root.append(categories,trigger,tray,status);document.body.append(root);
 // Follow the real divider height, including wrapped mobile navigation.
 const topbar=document.getElementById('topbar');
 if(topbar){const alignDock=()=>root.style.setProperty('--collection-top',`${topbar.getBoundingClientRect().bottom+12}px`);new ResizeObserver(alignDock).observe(topbar);alignDock();}
 let flashTimer=0;
 function stopFlash(){clearTimeout(flashTimer);trigger.classList.remove('scrambling');dots.forEach(d=>d.classList.remove('flash-dot'));}
 function flashCollection(){
  stopFlash();if(!collected.size||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  trigger.classList.add('scrambling');let step=0;
  const flash=()=>{
   dots.forEach(d=>d.classList.remove('flash-dot'));
   const shuffled=[...dots];
   for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
   shuffled.slice(0,3+Math.floor(Math.random()*6)).forEach(d=>d.classList.add('flash-dot'));
   flashTimer=setTimeout(++step<8?flash:stopFlash,85);
  };flash();
 }
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(32,1,.01,20);camera.position.set(0,.045,.82);camera.lookAt(0,0,0);
 scene.add(new T.HemisphereLight(0xffffff,0x516278,2));const light=new T.DirectionalLight(0xffeee1,3);light.position.set(-1,2,3);scene.add(light);
 // Crisp vector iconography matching the editorial line-art UI (replaces blurry downscaled sprite sheet).
 const categoryIcons=[
  // 书本 (Book)
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 4.2h11a1.8 1.8 0 0 1 1.8 1.8v12.8a1.2 1.2 0 0 1-1.2 1.2H6.8A2.3 2.3 0 0 1 4.5 17.7V6a1.8 1.8 0 0 1 1-1.8Z"/><path d="M4.5 17.2a1.7 1.7 0 0 1 1.7-1.7h12.1"/><path d="M8.4 4.2v11.3M11.2 8.2h4.2M11.2 11.2h2.8"/></svg>`,
  // 磁带 (Cassette)
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><rect x="2.6" y="5.5" width="18.8" height="13" rx="2"/><circle cx="8.3" cy="11.4" r="2.1"/><circle cx="15.7" cy="11.4" r="2.1"/><path d="M10.4 11.4h3.2M6.8 18.5l1.3-2.7h7.8l1.3 2.7"/></svg>`,
  // 饮料 (Can)
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M8.2 4.6h7.6l1.2 2.1v10.6l-1.2 2.1H8.2L7 17.3V6.7l1.2-2.1Z"/><path d="M7.4 7h9.2M7.4 17h9.2M10.4 3.1h3.2M9 12.8l6-2.2"/></svg>`,
  // 包装 (Package Box)
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.2 19.4 7.2v9.6L12 20.8l-7.4-4V7.2L12 3.2Z"/><path d="M4.6 7.2 12 11.2l7.4-4M12 11.2v9.6M8.3 5.2l7.4 4"/></svg>`,
  // 扭蛋 (Gachapon Capsule)
  `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.8"/><path d="M4.3 12h5.5M14.2 12h5.5"/><circle cx="12" cy="12" r="2.2"/><path d="M8.4 7.7a4.8 4.8 0 0 1 3.2-1.2"/></svg>`,
 ];
 const buttons=names.map((name,i)=>{const b=document.createElement('button');b.title=name;b.setAttribute('aria-label',name);b.className='collection-category';const icon=document.createElement('span');icon.className='cc-icon';icon.innerHTML=categoryIcons[i];const label=document.createElement('em');label.className='cc-label';label.textContent=name;b.append(icon,label);b.onclick=()=>{onActivity();showCategory(category===i?-1:i);};categories.append(b);return b;});
 function clear(){cancelAnimationFrame(raf);models.forEach(m=>{scene.remove(m.object);m.materials.forEach(x=>x.dispose());});models=[];tray.replaceChildren();}
 function selected(){models.forEach(m=>{const active=m.work.kind==='tape'&&music.activeTape===Number(m.work.code[1])-1&&music.owner==='player';m.button.classList.toggle('active',active);m.button.setAttribute('aria-pressed',String(active));});}
 function render(t){if(!open||category<0||document.hidden)return;if(t-last>40){last=t;
  const rect=tray.getBoundingClientRect(),ratio=Math.min(devicePixelRatio,1.5);renderer.setPixelRatio(ratio);if(renderer.domElement.width!==Math.round(rect.width*ratio)||renderer.domElement.height!==Math.round(rect.height*ratio))renderer.setSize(rect.width,rect.height,false);
  renderer.setScissorTest(false);renderer.clear();renderer.setScissorTest(true);
  models.forEach(m=>{const b=m.button.getBoundingClientRect(),labelHeight=10*b.width/36,h=b.height-labelHeight,w=b.width;models.forEach(n=>n.object.visible=n===m);m.object.rotation.y=m.baseYaw+Math.sin(t*.00065)*.13;
   if(m.started){const u=Math.min(1,(t-m.started)/1600);m.opening.tick(Math.sin(Math.PI*u));if(u===1)m.started=0;}
   camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setViewport(b.left-rect.left,rect.bottom-b.bottom+labelHeight,w,h);renderer.setScissor(b.left-rect.left,rect.bottom-b.bottom+labelHeight,w,h);renderer.render(scene,camera);
  });
 }raf=requestAnimationFrame(render);}
 function showCategory(index){clear();category=index;buttons.forEach((b,i)=>b.classList.toggle('selected',index===i));tray.hidden=index<0;if(index<0)return;
  const items=WORKS.filter((w,i)=>Math.floor(i/5)===index&&collected.has(w.code));
  tray.style.right=`${44+(4-index)*46}px`;
  if(!items.length){const empty=document.createElement('span');empty.className='collection-empty';empty.textContent='尚未收集';tray.append(empty);return;}
  if(!renderer){renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});renderer.setClearColor(0,0);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;}
  tray.append(renderer.domElement);
  for(const work of items){const object=makeModel(work);if(!object)continue;const materials=[];object.traverse(o=>{if(!o.isMesh)return;if(o.userData.isOutline){o.visible=false;return;}o.layers.set(0);o.material=(Array.isArray(o.material)?o.material:[o.material]).map(m=>{const n=new T.MeshStandardMaterial({color:m.color||0xffffff,map:m.map||null,emissive:m.emissive||0x000000,emissiveMap:m.emissiveMap||null,emissiveIntensity:m.emissiveIntensity??1,transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:m.side,metalness:Math.min(m.metalness||0,.5),roughness:Math.max(m.roughness||.5,.3)});materials.push(n);return n;});if(o.material.length===1)o.material=o.material[0];});
   const button=document.createElement('button');button.className='collection-item';button.title=work.title;button.setAttribute('aria-label',work.title);const label=document.createElement('span');label.textContent=work.title;button.append(label);tray.append(button);scene.add(object);
   const entry={object,button,work,materials,baseYaw:work.kind==='book'?-Math.PI/4:0,opening:createOpening(object,work.kind),started:0};models.push(entry);
   button.onclick=()=>{onActivity();const rect=button.getBoundingClientRect();onUse(work,rect);};
  }
  selected();raf=requestAnimationFrame(render);
 }
 function close(){open=false;root.classList.remove('open');categories.hidden=true;trigger.setAttribute('aria-expanded','false');showCategory(-1);}
 trigger.onclick=()=>{onActivity();flashCollection();open=!open;categories.hidden=!open;trigger.setAttribute('aria-expanded',String(open));root.classList.toggle('open',open);if(!open)showCategory(-1);};
 window.addEventListener('radio-music-change',selected);
 document.addEventListener('visibilitychange',()=>{cancelAnimationFrame(raf);if(!document.hidden&&open&&models.length)raf=requestAnimationFrame(render);});
 return {add(code){const i=WORKS.findIndex(w=>w.code===code);if(i<0||collected.has(code))return;collected.add(code);dots[i].classList.add('collected');trigger.setAttribute('aria-label',`本轮收藏 ${collected.size}/25`);status.textContent=`已收集 ${WORKS[i].title}`;if(category===Math.floor(i/5))showCategory(category);},close,reset(){stopFlash();collected.clear();dots.forEach(d=>d.classList.remove('collected'));close();status.textContent='';},get codes(){return [...collected];}};
}
