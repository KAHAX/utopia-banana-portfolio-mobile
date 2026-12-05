import * as THREE from 'three';
// A local glyph halo also works in the sharp product renderer, which has no bloom pass.
export function cassetteLabelMaterial(map){
 const m=new THREE.MeshBasicMaterial({map,color:0xffffff,transparent:true,depthWrite:false,toneMapped:false,side:THREE.FrontSide});
 m.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
   vec4 ink=texture2D(map,vMapUv);
   float glow=0.0;
   float edge=0.0;
   for(int i=0;i<8;i++){
    float a=float(i)*0.78539816;
    vec2 d=vec2(cos(a),sin(a))/vec2(2172.0,724.0);
    edge=max(edge,texture2D(map,vMapUv+d*2.0).a);
    glow+=texture2D(map,vMapUv+d*5.0).a*.065;
    glow+=texture2D(map,vMapUv+d*10.0).a*.035;
   }
   float core=smoothstep(.08,.8,ink.a);
   diffuseColor.rgb=mix(vec3(1.0,.42,.055),vec3(1.0,.95,.80),core);
   diffuseColor.a=max(core,max(edge*.72,glow*.9));
  `);
 };
 m.customProgramCacheKey=()=> 'cassette-glyph-halo-v107';
 return m;
}
