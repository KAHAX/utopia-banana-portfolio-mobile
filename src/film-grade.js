import * as THREE from 'three';
// Display-referred grade: cool night shadows, warm practical lights, denser blacks,
// plus optional real-time stylized pixelation (uPixelSize > 0.5) for mobile lag protection.
export const FilmGrade={
 uniforms:{tDiffuse:{value:null},uDay:{value:0},uPixelSize:{value:0},uResolution:{value:new THREE.Vector2(1,1)}},
 vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform sampler2D tDiffuse;uniform float uDay,uPixelSize;uniform vec2 uResolution;varying vec2 vUv;
 void main(){
 vec2 uv=vUv;
 if(uPixelSize>.5){vec2 cell=vec2(uPixelSize)/max(uResolution,vec2(1.));uv=(floor(vUv/cell)+.5)*cell;}
 vec4 sampleColor=texture2D(tDiffuse,uv);vec3 c=sampleColor.rgb;
 float l=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(l),c,1.17);
 c=max(c-vec3(.025),vec3(0.));c=pow(c,vec3(1.14));
 float shadow=1.-smoothstep(.12,.62,l);float light=smoothstep(.6,.95,l);
 c*=mix(vec3(.87,.94,1.12),vec3(1.),1.-shadow*.65);
 c+=vec3(.012,.008,-.008)*light;
 float vignette=smoothstep(.25,.75,length((vUv-.5)*vec2(.85,1.)));
 c*=1.-vignette*.11;
 vec3 daylight=mix(vec3(l),sampleColor.rgb,1.14);
 float dShadow=1.-smoothstep(.08,.52,l);float dHigh=smoothstep(.58,.96,l);
 daylight=max((daylight-.48)*1.24+.48,vec3(0.));
 daylight=pow(max(daylight,vec3(0.)),vec3(1.06));
 daylight*=mix(vec3(.92,.96,1.06),vec3(1.),1.-dShadow*.42);
 daylight+=vec3(.022,.014,-.006)*dHigh;
 daylight*=1.-vignette*.075;
 c=mix(c,daylight,uDay);
 if(uPixelSize>=2.5){c=floor(c*28.+.5)/28.;}
 gl_FragColor=vec4(clamp(c,0.,1.),sampleColor.a);}`
};
