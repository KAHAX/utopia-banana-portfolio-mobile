import * as THREE from 'three';

// The GLB contains a separate recessed end so the berth can occlude the sky.
// Shade the liner and its end with one continuous field in pipe coordinates.
export function shadePipeInterior(pipe, mouth, outward) {
  let liner;
  const backCaps=[];
  pipe.traverse(mesh=>{
    if(!mesh.isMesh)return;
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    const matName=mesh.material?.name||'';
    if(matName==='Dark rough inner pipe'){
      liner=mesh.material;
    }else if(matName==='Deep berth shade'||/recess|closure/i.test(mesh.name)){
      backCaps.push(mesh);
    }
  });
  // Back closure cap is pure unlit pitch black with no fog so it can never look brighter than the bore wall.
  const voidCap=new THREE.MeshBasicMaterial({color:0x000000,fog:false,side:THREE.DoubleSide});
  voidCap.name='Deep berth pitch black';
  for(const mesh of backCaps){
    mesh.castShadow=false;
    mesh.receiveShadow=false;
    mesh.material=voidCap;
  }
  if(!liner)return;
  liner.fog=false;
  liner.onBeforeCompile=shader=>{
    shader.uniforms.berthMouth={value:mouth};
    shader.uniforms.berthOutward={value:outward};
    shader.vertexShader='uniform vec3 berthMouth,berthOutward; varying float vBerthDepth;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvec3 fromRim=position-berthMouth; vBerthDepth=-dot(fromRim,berthOutward);'
    );
    shader.fragmentShader='varying float vBerthDepth;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',`
        float depth=max(0.,vBerthDepth);
        // Keep natural rim reflection near the copper mouth, then plunge smoothly to pure 0,0,0 black.
        float entrance=pow(1.-smoothstep(0.,.68,depth),2.2);
        outgoingLight*=entrance;
        #include <opaque_fragment>`
    );
  };
  // The reveal wraps every material hook. Keep this shader distinct after wrapping.
  liner.customProgramCacheKey=()=> 'guigui-continuous-bore-v171';
  liner.needsUpdate=true;
}
