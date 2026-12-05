import { QUALITY } from './mobile-quality.js';
import * as THREE from 'three';
import {Reflector} from 'three/addons/objects/Reflector.js';

export function buildRainStreet(scene,world) {
  const root=new THREE.Group();root.name='rain-street';scene.add(root);
  const wet=[];world.updateMatrixWorld(true);
  world.traverse(o=>{if(o.isMesh&&(/soft edged wet patch/.test(o.name)||o.userData.utopiaWater))wet.push(o);if(o.userData.utopiaAction==='book-page')o.visible=false;});
  const refined=wet.filter(o=>o.name.startsWith('V64_Puddle'));
  if(refined.length){for(const o of wet)o.visible=false;wet.splice(0,wet.length,...refined);}
  let water=null,clock=0,clickIndex=0;
  const clicks=Array.from({length:4},()=>new THREE.Vector4(0,0,-100,0));
  if(wet.length){
    const positions=[],edgeUV=[];let height=-Infinity;
    for(const o of wet){const a=o.geometry.attributes.position;for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);height=Math.max(height,v.y);}}
    for(const o of wet){const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry;const a=geo.attributes.position;const box=new THREE.Box3().setFromObject(o),center=box.getCenter(new THREE.Vector3()),size=box.getSize(new THREE.Vector3());
      for(let i=0;i<a.count;i++){const v=new THREE.Vector3().fromBufferAttribute(a,i).applyMatrix4(o.matrixWorld);positions.push(v.x,-v.z,0);edgeUV.push((v.x-center.x)/Math.max(size.x*.5,.001),(v.z-center.z)/Math.max(size.z*.5,.001));}o.visible=false;
      if(geo!==o.geometry)geo.dispose();
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('edgeUV',new THREE.Float32BufferAttribute(edgeUV,2));geo.computeVertexNormals();
    water=new Reflector(geo,{textureWidth:QUALITY.reflectionSize,textureHeight:QUALITY.reflectionSize,multisample:0,clipBias:.003,color:0x718ca0});
    water.material.side=THREE.DoubleSide;water.material.transparent=true;water.material.depthWrite=false;
    water.userData.hit='puddle';water.name='rain-puddle-reflection';water.rotation.x=-Math.PI/2;water.position.y=height+.0006;water.userData.noOutline=true;
    water.material.uniforms.uTime={value:0};
    water.material.uniforms.uWeatherRain={value:1};water.material.uniforms.uWeatherSnow={value:0};
    water.material.uniforms.uClicks={value:clicks};
    water.material.vertexShader=water.material.vertexShader.replace('varying vec4 vUv;','varying vec4 vUv; varying vec2 waterPos; attribute vec2 edgeUV; varying vec2 edgeCoord;').replace('vUv = textureMatrix','edgeCoord=edgeUV; waterPos=position.xy; vUv = textureMatrix');
    water.material.fragmentShader=water.material.fragmentShader.replace('varying vec4 vUv;','varying vec4 vUv; varying vec2 waterPos; varying vec2 edgeCoord; uniform float uTime; uniform float uWeatherRain,uWeatherSnow; uniform vec4 uClicks[4];')
      .replace('vec4 base = texture2DProj( tDiffuse, vUv );',`vec2 wobble=vec2(sin(waterPos.x*46.+uTime*1.8),cos(waterPos.y*39.-uTime*1.3))*.0012;
        float rings=0.;
        for(int i=0;i<9;i++){float fi=float(i);vec2 c=vec2(sin(fi*73.1)*.52,cos(fi*37.7)*.45);float age=fract(uTime*.37+fi*.173);float d=length(edgeCoord-c);float ripple=sin((d-age*.65)*80.)*exp(-abs(d-age*.65)*40.)*(1.-age);rings+=ripple;}
        rings*=uWeatherRain;wobble+=vec2(rings)*.0011;
        float touch=0.;
        for(int j=0;j<4;j++){
          float age=uTime-uClicks[j].z;vec2 delta=waterPos-uClicks[j].xy;float d=length(delta);
          float envelope=exp(-abs(d-age*.24)*70.)*max(0.,1.-age/2.2)*step(0.,age)*uClicks[j].w;
          float wave=sin((d-age*.24)*145.)*envelope;
          wobble+=normalize(delta+vec2(.0001))*wave*.009;touch+=wave;
        }
        vec4 base=texture2D(tDiffuse,clamp(vUv.xy/max(vUv.w,.0001)+wobble,vec2(.001),vec2(.999)));
        base.rgb=mix(vec3(.045,.065,.09),base.rgb,.83)+vec3(.055,.085,.11)*(max(rings,0.)+max(touch,0.)*3.5);`);
    water.material.fragmentShader=water.material.fragmentShader.replace('blendOverlay( base.rgb, color )', 'base.rgb + vec3(.028,.046,.072)');
    water.material.fragmentShader=water.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.a=(1.-smoothstep(.2,.85,uWeatherSnow))*(.78+.12*sin(waterPos.x*3.))* (1.-smoothstep(.62,1.02,length(edgeCoord)));\n#include <tonemapping_fragment>');
    // One shared reflection for all three puddles; on mobile bake once and refresh slowly (1.8s)
    // to eliminate 5Hz full-scene 3,600-mesh re-render stutter spikes while keeping live ripples.
    const renderReflection=water.onBeforeRender;let lastReflection=-Infinity,reflectionsEnabled=true;
    const mobileInterval=1800;
    water.onBeforeRender=function(...args){
      if(!reflectionsEnabled&&lastReflection>-Infinity)return;
      const now=performance.now(),interval=QUALITY.mobile?mobileInterval:QUALITY.reflectionInterval;
      if(now-lastReflection<interval)return;
      lastReflection=now;renderReflection.apply(this,args);
    };
    water.userData.setReflectionsEnabled=on=>{reflectionsEnabled=!!on;};
    world.add(water); // Follow island bobbing; never intersect the floating road.
  }
  const n=QUALITY.mobile?240:520,base=new Float32Array(n*3),positions=new Float32Array(n*6);
  for(let i=0;i<n;i++){base[i*3]=(Math.random()-.5)*4;base[i*3+1]=Math.random()*4;base[i*3+2]=(Math.random()-.5)*3.5;}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const rain=new THREE.LineSegments(geo,new THREE.LineBasicMaterial({color:0x99bad9,transparent:true,opacity:.12,depthWrite:false}));rain.frustumCulled=false;root.add(rain);
  return {setReflectionsEnabled(on){water?.userData.setReflectionsEnabled?.(on);},setWeather(rainfall,snow){rain.material.opacity=.12*rainfall;rain.visible=rainfall>.005;if(water){water.visible=snow<.86;water.material.uniforms.uWeatherRain.value=rainfall;water.material.uniforms.uWeatherSnow.value=snow;}},targets:water?[water]:[],splash(point){if(!water)return;const p=water.worldToLocal(point.clone());clicks[clickIndex++%4].set(p.x,p.y,clock,1);},reset(){for(const c of clicks)c.set(0,0,-100,0);},tick(time){clock=time;if(water)water.material.uniforms.uTime.value=time;
    if(!rain.visible)return;
    for(let i=0;i<n;i++){const x=base[i*3],y=.48+((base[i*3+1]-time*1.6)%4+4)%4,z=base[i*3+2];const j=i*6;positions[j]=x;positions[j+1]=y;positions[j+2]=z;positions[j+3]=x+.012;positions[j+4]=y+.07;positions[j+5]=z+.004;}geo.attributes.position.needsUpdate=true;
  }};
}
