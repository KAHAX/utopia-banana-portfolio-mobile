import * as THREE from 'three';

// Mipmapped powder relief, sampled at the same scale across the top, sloped
// shoulders and vertical lips. The distant view averages to a satin surface.
export function createPowderMaterial() {
  const size=64, pixels=new Uint8Array(size*size*4);
  let state=751;
  for(let i=0;i<pixels.length;i+=4){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const height=state>>>24;
    pixels.set([height,height,height,255],i);
  }
  const grain=new THREE.DataTexture(pixels,size,size,THREE.RGBAFormat);
  grain.wrapS=grain.wrapT=THREE.RepeatWrapping;
  grain.minFilter=THREE.LinearMipmapLinearFilter;
  grain.magFilter=THREE.LinearFilter;
  grain.generateMipmaps=true;grain.needsUpdate=true;
  const material=new THREE.MeshStandardMaterial({color:0xe7eff9,roughness:.94});
  material.onBeforeCompile=shader=>{
    shader.uniforms.snowGrain={value:grain};
    const varyings='varying vec3 powderPoint;\nvarying vec3 powderAxis;\n';
    shader.vertexShader=varyings+shader.vertexShader.replace('#include <morphtarget_vertex>',
      '#include <morphtarget_vertex>\npowderPoint=transformed; powderAxis=objectNormal;');
    shader.fragmentShader=varyings+'uniform sampler2D snowGrain;\n'+shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 weights=abs(normalize(powderAxis));
      weights*=weights;
      weights/=max(dot(weights,vec3(1.0)),0.001);
      vec3 p=powderPoint*4.0;
      float h=dot(weights,vec3(texture2D(snowGrain,p.yz).r,texture2D(snowGrain,p.zx).r,texture2D(snowGrain,p.xy).r));
      // Height in scene metres. A submillimetre relief breaks up close highlights.
      vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);
      vec3 r1=cross(dy,normal),r2=cross(normal,dx);
      float det=dot(dx,r1);
      vec3 slope=(dFdx(h)*r1+dFdy(h)*r2)*sign(det)/max(abs(det),1e-9);
      normal=normalize(normal-.00052*slope);
    `);
  };
  return material;
}
