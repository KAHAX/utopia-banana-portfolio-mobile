import {createPowderMaterial} from './snow-material.js';
import {createFittedSnow} from './fitted-snow.js';
import {snowPixelRatio,snowVertexShader} from './snow-pixels.js';
import {smoothGroundSnowBoundary} from './snow-boundary.js';
import {weatherScore,selectWeather} from './weather-score.js';
import {QUALITY} from './mobile-quality.js';
import * as THREE from 'three';

// Weather owns only precipitation and a removable deposit layer.
// No source geometry/materials or interaction targets are modified.
export function createWeather(scene, world, rain, snowLife) {
  const cover={value:0};
  const snowRoot=new THREE.Group();snowRoot.name='Seasonal snow deposits';world.add(snowRoot);
  const material=new THREE.MeshStandardMaterial({color:0xe7eff9,roughness:.92,metalness:0});
  material.name='Seasonal snow deposit';
  material.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float snowDepth; varying float vSnowDepth;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvSnowDepth=snowDepth;');
    shader.fragmentShader='varying float vSnowDepth;\n'+shader.fragmentShader
      .replace('#include <clipping_planes_fragment>','#include <clipping_planes_fragment>\nif(vSnowDepth<.0012)discard;');
  };
  material.customProgramCacheKey=()=> 'volumetric-snow-v76';
  const volumes=[];
  const lampCaps=[];
  const lampSnowMaterial=createPowderMaterial();
  const hash=(x,z)=>{const v=Math.sin(x*127.1+z*311.7)*43758.5453;return v-Math.floor(v);};
  const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v);};
  const noise=(x,z)=>{const ix=Math.floor(x),iz=Math.floor(z),fx=smooth(x-ix),fz=smooth(z-iz);return (hash(ix,iz)*(1-fx)+hash(ix+1,iz)*fx)*(1-fz)+(hash(ix,iz+1)*(1-fx)+hash(ix+1,iz+1)*fx)*fz;};
  world.updateWorldMatrix(true,true);
  const wanted=/^(Street island - asphalt|V5 rear raised sidewalk|V2 flat red cabinet roof|MailboxRoof|V2 tapered industrial lamp shade|V64_Radio|PoleShaft)$/;
  const sources=[];world.traverse(o=>{if(wanted.test(o.name)&&!sources.some(s=>s.name===o.name))sources.push(o);});
  const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0),inv=world.matrixWorld.clone().invert();
  for(const source of sources){
    if(source.isMesh && (source.name==='PoleShaft'||source.name==='V2 tapered industrial lamp shade')){
      const cap=createFittedSnow(source,lampSnowMaterial);
      cap.matrixAutoUpdate=false;
      cap.matrix.multiplyMatrices(inv,source.matrixWorld);
      snowRoot.add(cap);
      lampCaps.push(cap);
      continue;
    }
    const box=new THREE.Box3().setFromObject(source),span=box.getSize(new THREE.Vector3());
    const cap=/PoleShaft|lamp shade/.test(source.name),ground=/asphalt|sidewalk/.test(source.name);
    const step=ground?(QUALITY.mobile?.072:.030):source.name==='PoleShaft'?.004:cap?.008:(QUALITY.mobile?.028:.015);
    const nx=Math.max(3,Math.ceil(span.x/step)),nz=Math.max(3,Math.ceil(span.z/step));
    const vertices=[],index=[],valid=[];
    for(let z=0;z<=nz;z++)for(let x=0;x<=nx;x++){
      const wx=box.min.x+span.x*x/nx,wz=box.min.z+span.z*z/nz;
      ray.set(new THREE.Vector3(wx,box.max.y+.1,wz),down);
      const hit=ray.intersectObject(source,true).find(h=>h.object.isMesh&&!h.object.userData.isOutline&&h.face&&h.face.normal.clone().transformDirection(h.object.matrixWorld).y>.28);
      const p=hit?hit.point.clone().applyMatrix4(inv):new THREE.Vector3(wx,0,wz);
      p.y+=source.name.includes('roof')?.024:.003; vertices.push(p.x,p.y,p.z);valid.push(!!hit);
    }
    const triangle=(a,b,c)=>{if(!valid[a]||!valid[b]||!valid[c])return;const ys=[vertices[a*3+1],vertices[b*3+1],vertices[c*3+1]];if(Math.max(...ys)-Math.min(...ys)>.075)return;index.push(a,b,c);};
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const a=z*(nx+1)+x,b=a+1,c=a+nx+1,d=c+1;triangle(a,c,b);triangle(b,c,d);}
    // Close the sampled upper surface with an underside and boundary walls.
    // Melt changes real vertex heights, so highlights/normals follow the snow.
    const n=vertices.length/3,base=vertices.slice(),edges=new Map();
    for(let i=0;i<index.length;i+=3)for(const [a,b] of [[index[i],index[i+1]],[index[i+1],index[i+2]],[index[i+2],index[i]]]){
      const key=a<b?a+':'+b:b+':'+a;
      if(edges.has(key))edges.delete(key);else edges.set(key,[a,b]);
    }
    const edgeVertices=new Set([...edges.values()].flat());
    if(ground)smoothGroundSnowBoundary(source,inv,base,edgeVertices);
    const edgeNormals=ground?new Map():null;
    if(ground){
      for(const [a,b] of edges.values()){
        const dx=base[b*3]-base[a*3],dz=base[b*3+2]-base[a*3+2],normal=new THREE.Vector3(-dz,0,dx);
        for(const i of [a,b]){if(!edgeNormals.has(i))edgeNormals.set(i,new THREE.Vector3());edgeNormals.get(i).add(normal);}
      }
      for(const normal of edgeNormals.values())normal.normalize();
    }
    const distance=new Float32Array(n).fill(100),queue=[...edgeVertices];for(const i of queue)distance[i]=0;
    for(let q=0;q<queue.length;q++){const i=queue[q];for(const k of [i-1,i+1,i-(nx+1),i+(nx+1)]){
      if(k<0||k>=n||!valid[k]||distance[k]<=distance[i]+1)continue;distance[k]=distance[i]+1;queue.push(k);
    }}
    const closed=index.slice();for(let i=0;i<index.length;i+=3)closed.push(index[i]+n,index[i+2]+n,index[i+1]+n);
    for(const [a,b] of edges.values())closed.push(a,b+n,b,a,a+n,b+n);
    const all=new Float32Array([...base,...base]),depth=new Float32Array(n*2),profile=new Float32Array(n),threshold=new Float32Array(n);
    const height=/asphalt|sidewalk/.test(source.name)?.045:source.name.includes('roof')?.085:source.name==='MailboxRoof'?.065:cap?.075:.04;
    for(let i=0;i<n;i++){
      const x=base[i*3],z=base[i*3+2];
      const rounded=ground?1:Math.sin(Math.min(1,(distance[i]+.4)*step/(cap?.035:.07))*Math.PI/2);
      if(ground){
        const packed=noise(x*3.7+9,z*3.7-4),wide=noise(x*1.9-5,z*1.9+8);
        const ridgeCenter=.035+.040*wide,ridgeWidth=.060+.050*wide;
        const ridge=(.045+.105*Math.pow(packed,1.35))*Math.exp(-Math.pow((distance[i]*step-ridgeCenter)/ridgeWidth,2));
        profile[i]=.058*(.88+.12*noise(x*5,z*5))+.018*Math.exp(-distance[i]*step/.18)+ridge;
      }else profile[i]=height*(.65+.45*noise(x*8,z*8))*rounded;
      threshold[i]=ground?.04+.10*noise(x*5,z*5):cap?.04+.10*noise(x*8,z*8):.07+.42*noise(x*5,z*5)+.13*noise(x*19,z*19);
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(all,3));geo.setAttribute('snowDepth',new THREE.BufferAttribute(depth,1));geo.setIndex(closed);geo.computeVertexNormals();
    const mesh=new THREE.Mesh(geo,material);mesh.name='Snow volume on '+source.name;mesh.receiveShadow=true;mesh.castShadow=false;mesh.frustumCulled=false;mesh.userData.noOutline=true;snowRoot.add(mesh);
    mesh.userData.hit='snowRoof';
    volumes.push({mesh,source,geo,n,base,profile,threshold,depth,all,edgeNormals});
  }
  // Both the snowy top rim and the exposed side accept edge clicks.
  const asphalt=sources.find(o=>o.name==='Street island - asphalt');
  const islandBox=new THREE.Box3().setFromObject(asphalt).applyMatrix4(inv);
  const islandCenter=islandBox.getCenter(new THREE.Vector3()),islandSize=islandBox.getSize(new THREE.Vector3());
  const rimRadius=Math.max(islandSize.x,islandSize.z)/2;
  const cliffHit=new THREE.Mesh(new THREE.CylinderGeometry(rimRadius+.025,rimRadius+.025,.30,128,1,true),new THREE.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide}));
  cliffHit.name='Snow cliff edge click band';cliffHit.position.set(islandCenter.x,islandBox.max.y-.105,islandCenter.z);cliffHit.userData.hit='snowCliff';cliffHit.userData.noOutline=true;snowRoot.add(cliffHit);
  const cliffTop=new THREE.Mesh(new THREE.RingGeometry(rimRadius-.22,rimRadius+.035,128),cliffHit.material);
  cliffTop.name='Snow cliff top edge click area';cliffTop.rotation.x=-Math.PI/2;cliffTop.position.set(islandCenter.x,islandBox.max.y+.05,islandCenter.z);cliffTop.userData.hit='snowCliff';cliffTop.userData.noOutline=true;snowRoot.add(cliffTop);
  let lastCover=-1;
  function updateVolumes(amount){
    if(Math.abs(amount-lastCover)<.002)return;lastCover=amount;
    for(const v of volumes){for(let i=0;i<v.n;i++){
      const growth=smooth((amount-v.threshold[i])/.30);
      const h=v.profile[i]*growth;
      v.all[i*3+1]=v.base[i*3+1]+h;
      v.depth[i]=v.depth[i+v.n]=h;
    }v.geo.attributes.position.needsUpdate=true;v.geo.attributes.snowDepth.needsUpdate=true;v.geo.computeVertexNormals();
      if(v.edgeNormals){const normals=v.geo.attributes.normal;for(const [i,n] of v.edgeNormals){normals.setXYZ(i,n.x*.84,.543,n.z*.84);normals.setXYZ(i+v.n,n.x,-.05,n.z);}normals.needsUpdate=true;}
    }
  }
  const count=QUALITY.mobile?480:1100,seed=new Float32Array(count*4),pos=new Float32Array(count*3),sizes=new Float32Array(count);
  for(let i=0;i<count;i++){seed.set([Math.random()*5-2.5,Math.random()*4.6,Math.random()*4-2,Math.random()],i*4);sizes[i]=(QUALITY.mobile?.024:.018)+Math.random()*.042;}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('flakeSize',new THREE.BufferAttribute(sizes,1));
  const flakesMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{uOpacity:{value:0},uPixel:{value:1}},
    vertexShader:snowVertexShader,
    fragmentShader:'uniform float uOpacity;void main(){float d=length(gl_PointCoord-.5)*2.;float a=(1.-smoothstep(.15,1.,d))*uOpacity;if(a<.01)discard;gl_FragColor=vec4(.86,.93,1.,a*.8);}'
  });
  const flakes=new THREE.Points(geo,flakesMat);flakes.name='Drifting snowfall';flakes.frustumCulled=false;flakes.userData.noOutline=true;world.add(flakes);
  const snowViewport=new THREE.Vector4(),snowCanvasSize=new THREE.Vector2();
  flakes.onBeforeRender=renderer=>{
    // Includes adaptive composer scaling and the separate puddle reflection target.
    renderer.getCurrentViewport(snowViewport);
    renderer.getSize(snowCanvasSize);
    flakesMat.uniforms.uPixel.value=snowPixelRatio(snowViewport.w,snowCanvasSize.y);
  };
  let last=null,epoch=null,target=0,amount=0,settled=0;

  // The fitted lamp caps start with a deeper deposit than the street surfaces.
  let lampCover=0,lastLampCover=-1;
  function updateLampCaps(){
    if(Math.abs(lampCover-lastLampCover)<.002)return;
    lastLampCover=lampCover;
    const growth=smooth((lampCover-.025)/.80);
    for(const cap of lampCaps){
      cap.morphTargetInfluences[0]=growth;
      cap.visible=growth>.001;
    }
  }
  function reset(initial=false){target=selectWeather(initial?null:weatherScore.state.snow);weatherScore.reset(target);snowLife.reset();lastCover=-1;amount=target;settled=target?.38:0;lampCover=target?.78:0;lastLampCover=-1;updateLampCaps();cover.value=settled;updateVolumes(settled);epoch=null;last=null;rain.setWeather(1-amount,settled);}
  reset(true);
  return {reset,get targets(){return settled>.18?[...volumes.filter(v=>/cabinet roof|MailboxRoof/.test(v.source.name)).map(v=>v.mesh),cliffHit,cliffTop]:[];},shed(hit){
    if(hit.kind==='snowCliff'){
      const p=world.worldToLocal(hit.point.clone()),radial=new THREE.Vector3(p.x-islandCenter.x,0,p.z-islandCenter.z).normalize();
      p.set(islandCenter.x+radial.x*(rimRadius+.055),islandBox.max.y+.025,islandCenter.z+radial.z*(rimRadius+.055));
      snowLife.shed(world.localToWorld(p),{cliff:true,tangent:new THREE.Vector3(-radial.z,0,radial.x)});return;
    }
    const v=volumes.find(v=>v.mesh===hit.obj);if(!v)return;const edge=hit.point.clone(),bounds=new THREE.Box3().setFromObject(v.mesh);edge.z=bounds.max.z+.025;snowLife.shed(edge);},tick(t){
    if(epoch===null)epoch=t;
    const dt=last===null?0:Math.min(.1,Math.max(0,t-last));last=t;
    const score=weatherScore.tick(t);target=score.snow;
    amount=target;
    snowLife.tick(t,dt,amount);
    settled+=(target-settled)*(1-Math.exp(-dt/(target>settled?12:10)));cover.value=settled;updateVolumes(settled);
    lampCover+=(target-lampCover)*(1-Math.exp(-dt/(target>lampCover?12:10)));
    updateLampCaps();
    rain.setWeather(1-amount,settled);
    flakes.visible=amount>.005;flakesMat.uniforms.uOpacity.value=amount;
    snowRoot.visible=settled>.008;
    for(let i=0;i<count;i++){
      const j=i*4,s=seed[j+3],y=((seed[j+1]-t*(.15+s*.16))%4.6+4.6)%4.6;
      pos[i*3]=seed[j]+Math.sin(t*.43+s*30+y)*.14+Math.sin(t*.17)*.12;
      pos[i*3+1]=y+.17;pos[i*3+2]=seed[j+2]+Math.cos(t*.38+s*20)*.13;
    }
    geo.attributes.position.needsUpdate=true;
  }};
}