import * as THREE from 'three';
import { SUN_APERTURE_GLSL } from './sun-aperture.js';
import { QUALITY } from './mobile-quality.js';

const lightSampling=`
#include <packing>
uniform sampler2D uShadow;
uniform mat4 uShadowMatrix;
uniform vec2 uShadowTexel;
uniform float uHasShadow;
float sunlight(vec3 p){
 if(uHasShadow<.5)return 1.;
 vec4 h=uShadowMatrix*vec4(p,1.);vec3 q=h.xyz/h.w;
 if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.))))return 1.;
 float visibility=0.;
 for(int x=0;x<2;x++)for(int y=0;y<2;y++){
  vec2 offset=(vec2(float(x),float(y))-.5)*uShadowTexel;
  float depth=unpackRGBAToDepth(texture2D(uShadow,q.xy+offset));
  visibility+=step(q.z-.0007,depth);
 }
 return visibility*.25;
}`;
export function createSunAtmosphere(root,sun){
 const uniforms={uDay:{value:0},uTime:{value:0},uShadow:{value:null},
  uShadowMatrix:{value:new THREE.Matrix4()},uShadowTexel:{value:new THREE.Vector2()},uHasShadow:{value:0},
  uSunApertureDirection:{value:sun.target.position.clone().sub(sun.position).normalize()},
  uRootInverse:{value:new THREE.Matrix4()},uPixelRatio:{value:1}};
 const receivers=new Set();
 root.traverse(o=>{for(const mat of (Array.isArray(o.material)?o.material:[o.material])){
  if(mat?.isMeshStandardMaterial && /asphalt|concrete|enamel|^Seasonal snow deposit$/i.test(mat.name))receivers.add(mat);
 }});
 for(const mat of receivers){
  const before=mat.onBeforeCompile,cacheKey=mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile=function(shader,renderer){
   before.call(this,shader,renderer);
   const streetSurface=/asphalt|gentle weathering/i.test(mat.name);
   const snow=mat.name==='Seasonal snow deposit';
   const gain=streetSurface ? [0.19,1.75] : snow ? [0.27,1.08] : [0.48,1.0];
   shader.uniforms.uSunGain={value:new THREE.Vector2(...gain)};
   shader.uniforms.uSunApertureDirection=uniforms.uSunApertureDirection;
   shader.uniforms.uSunReceiverInverse=uniforms.uRootInverse;
   shader.uniforms.uSunReceiverDay=uniforms.uDay;
   shader.vertexShader='varying vec3 vSunReceiverWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
    '#include <project_vertex>\nvSunReceiverWorld=(modelMatrix*vec4(transformed,1.)).xyz;');
   shader.fragmentShader='varying vec3 vSunReceiverWorld;uniform mat4 uSunReceiverInverse;uniform float uSunReceiverDay;uniform vec2 uSunGain;\n'+SUN_APERTURE_GLSL+shader.fragmentShader;
   const lighting=THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\ndirectLight.color*=mix(1.,mix(uSunGain.x,uSunGain.y,sunOpening((uSunReceiverInverse*vec4(vSunReceiverWorld,1.)).xyz)),uSunReceiverDay);');
   shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_begin>',lighting);
  };
  mat.customProgramCacheKey=()=>cacheKey()+'|sun-aperture-v133';mat.needsUpdate=true;
 }
 const n=QUALITY.mobile?155:440,positions=new Float32Array(n*3),seeds=new Float32Array(n);
 let seed=129;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<n;i++){positions.set([(random()-.5)*5.2,.3+random()*3.6,(random()-.5)*5.2],i*3);seeds[i]=random();}
 const dustGeo=new THREE.BufferGeometry();dustGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));dustGeo.setAttribute('aSeed',new THREE.BufferAttribute(seeds,1));
 const dustMat=new THREE.ShaderMaterial({uniforms,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,depthTest:true,
 vertexShader:`uniform float uTime,uPixelRatio;attribute float aSeed;varying vec3 vWorld;varying float vFade;
 void main(){vec3 p=position;p.x+=sin(uTime*.18+aSeed*25.)*.12;p.z+=cos(uTime*.13+aSeed*41.)*.1;p.y+=sin(uTime*.23+aSeed*19.)*.10;
 vec4 w=modelMatrix*vec4(p,1.);vWorld=w.xyz;vec4 mv=viewMatrix*w;gl_Position=projectionMatrix*mv;
 gl_PointSize=clamp((1.45+aSeed*2.1)*uPixelRatio*5./max(3.,-mv.z),1.,3.6*uPixelRatio);
 vFade=(1.-smoothstep(2.,2.65,length(p.xz)))*(.6+.4*sin(uTime*.7+aSeed*30.));}`,
 fragmentShader:lightSampling+SUN_APERTURE_GLSL+`
 uniform float uDay;
 uniform mat4 uRootInverse;
 varying vec3 vWorld;
 varying float vFade;
 void main(){
  float opening=sunOpening((uRootInverse*vec4(vWorld,1.)).xyz);
  float radius=2.*length(gl_PointCoord-.5);
  float mote=exp(-3.*radius*radius)*(1.-smoothstep(.7,1.,radius));
  float luminance=mote*vFade*uDay*opening*sunlight(vWorld);
  if(luminance<.003) discard;
  gl_FragColor=vec4(vec3(8.,6.3,3.9)*luminance,1.);
 }`});
 const dust=new THREE.Points(dustGeo,dustMat);dust.name='sunlit-dust';dust.frustumCulled=false;dust.renderOrder=7;dust.userData.noOutline=true;dust.raycast=()=>{};root.add(dust);
 function prepare(renderer){
  uniforms.uShadow.value=sun.shadow.map?.texture??null;uniforms.uHasShadow.value=renderer.shadowMap.enabled&&sun.shadow.map?1:0;
  uniforms.uShadowMatrix.value.copy(sun.shadow.matrix);uniforms.uShadowTexel.value.set(1/sun.shadow.mapSize.x,1/sun.shadow.mapSize.y);
  uniforms.uPixelRatio.value=renderer.getPixelRatio();
 }
 dust.onBeforeRender=prepare;
 function tick(time){
  uniforms.uTime.value=time;
  root.updateWorldMatrix(true,false);
  uniforms.uRootInverse.value.copy(root.matrixWorld).invert();
 }
 tick(0);
 return {tick,setDaylight(value){uniforms.uDay.value=value;dust.visible=value>.001;}};
}
