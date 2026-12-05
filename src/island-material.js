import * as THREE from 'three';

/**
 * island-material.js — Photorealistic geological material upgrade for the
 * floating island bedrock (`survey-island-v166.glb`) and orbiting pebbles.
 *
 * Elevates the baked mineral textures with:
 *   1. Real per-vertex geometric Cavity AO & Convex-Ridge Edge Wear computed
 *      from the 74k-vertex mesh topology (two-pass Laplacian curvature + diffusion),
 *      restoring deep path-traced-style shadows in crevices, overhangs, under the
 *      asphalt lip, and around the robot-berth pipe collar.
 *   2. Rest-space 3D procedural metamorphic bedding strata, ridged micro-fractures,
 *      and distance-antialiased granular normal perturbation (zero swimming/shimmer).
 *   3. Physically grounded weathering: urban rainwater runoff streaks below the
 *      asphalt rim, subtle mossy-slate top-ledge patina, oxidized pipe-collar stain,
 *      deeper abyssal spire grounding, and subtle quartz/mica micro-glints.
 *   4. Dynamic weather coupling: dark wet porous stone sheen during rain, and
 *      delicate upward-facing crystalline frost/rime dusting during snowfall.
 */

const ROCK_UNIFORMS = {
  uRockRain: { value: 1.0 },
  uRockSnow: { value: 0.0 },
  uRockDay: { value: 0.0 },
};

/** Update live weather/daylight state for rock wetness & frost response. */
export function setIslandWeather(rain, snow, day = null) {
  ROCK_UNIFORMS.uRockRain.value = THREE.MathUtils.clamp(rain, 0, 1);
  ROCK_UNIFORMS.uRockSnow.value = THREE.MathUtils.clamp(snow, 0, 1);
  if (day !== null) ROCK_UNIFORMS.uRockDay.value = THREE.MathUtils.clamp(day, 0, 1);
}

/**
 * Computes real per-vertex Cavity AO (`aRockAO`), Convex Edge Wear (`aRockEdge`),
 * and frozen rest-space coordinates (`aRockPos`, `aRockNorm`) directly from the
 * island mesh topology. Runs in ~15ms once on load.
 */
function computeRockGeometryAttributes(mesh, { isMainIsland = true } = {}) {
  const geo = mesh.geometry;
  if (!geo || !geo.attributes.position) return;
  if (geo.attributes.aRockAO && geo.attributes.aRockPos) return;

  if (!geo.attributes.normal) geo.computeVertexNormals();
  mesh.updateWorldMatrix(true, false);

  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const count = pos.count;

  // 1. Freeze rest-space coordinates (island root local space) so procedural
  //    micro-geology never slides during island bobbing/idle rotation.
  const rockPos = new Float32Array(count * 3);
  const rockNorm = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  const nMat = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    rockPos[i * 3] = v.x;
    rockPos[i * 3 + 1] = v.y;
    rockPos[i * 3 + 2] = v.z;
    v.fromBufferAttribute(nrm, i).applyNormalMatrix(nMat).normalize();
    rockNorm[i * 3] = v.x;
    rockNorm[i * 3 + 1] = v.y;
    rockNorm[i * 3 + 2] = v.z;
  }

  // 2. Accumulate 1-ring neighbor positions & edge lengths for signed mean curvature
  const sumX = new Float32Array(count);
  const sumY = new Float32Array(count);
  const sumZ = new Float32Array(count);
  const sumLen = new Float32Array(count);
  const deg = new Uint16Array(count);

  const index = geo.index;
  const triCount = index ? index.count / 3 : count / 3;
  const addEdge = (a, b) => {
    const ax = rockPos[a * 3], ay = rockPos[a * 3 + 1], az = rockPos[a * 3 + 2];
    const bx = rockPos[b * 3], by = rockPos[b * 3 + 1], bz = rockPos[b * 3 + 2];
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    if (len < 1e-6) return;
    sumX[a] += bx; sumY[a] += by; sumZ[a] += bz; sumLen[a] += len; deg[a]++;
    sumX[b] += ax; sumY[b] += ay; sumZ[b] += az; sumLen[b] += len; deg[b]++;
  };

  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    addEdge(i0, i1);
    addEdge(i1, i2);
    addEdge(i2, i0);
  }

  // 3. Convert local Laplacian displacement along normal into Cavity AO & Edge Wear
  const rawAO = new Float32Array(count);
  const edgeWear = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const d = deg[i];
    if (d === 0) {
      rawAO[i] = 1.0;
      edgeWear[i] = 0.0;
      continue;
    }
    const inv = 1 / d;
    const dx = sumX[i] * inv - rockPos[i * 3];
    const dy = sumY[i] * inv - rockPos[i * 3 + 1];
    const dz = sumZ[i] * inv - rockPos[i * 3 + 2];
    const avgLen = Math.max(sumLen[i] * inv, 1e-4);
    // Positive dot = concave pocket/fissure; negative dot = convex ridge/crest
    const curv = (dx * rockNorm[i * 3] + dy * rockNorm[i * 3 + 1] + dz * rockNorm[i * 3 + 2]) / avgLen;

    const concavity = Math.max(0, curv);
    const convexity = Math.max(0, -curv);

    // Non-linear crevice darkening + gentle downward overhang shadowing
    const overhang = Math.max(0, -rockNorm[i * 3 + 1]) * 0.22;
    rawAO[i] = THREE.MathUtils.clamp(1.0 - Math.min(0.76, concavity * 2.15) - overhang, 0.18, 1.0);
    edgeWear[i] = THREE.MathUtils.clamp(convexity * 2.35, 0.0, 1.0);
  }

  // 4. Two-ring diffusion pass on AO so macro gullies & deep hollows get broad natural occlusion
  const smoothAO = new Float32Array(count);
  const accAO = new Float32Array(count);
  const accDeg = new Uint16Array(count);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass === 0 ? rawAO : smoothAO;
    accAO.fill(0);
    accDeg.fill(0);
    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3;
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      accAO[i0] += src[i1] + src[i2]; accDeg[i0] += 2;
      accAO[i1] += src[i0] + src[i2]; accDeg[i1] += 2;
      accAO[i2] += src[i0] + src[i1]; accDeg[i2] += 2;
    }
    for (let i = 0; i < count; i++) {
      const mean = accDeg[i] > 0 ? accAO[i] / accDeg[i] : src[i];
      smoothAO[i] = pass === 0 ? src[i] * 0.48 + mean * 0.52 : Math.min(rawAO[i], mean * 0.65 + src[i] * 0.35);
    }
  }

  // 5. Bake structural contact shadows on the main floating island:
  //    - Asphalt slab overhang lip right under y ≈ +0.135
  //    - Bored robot-berth pipe collar around (-0.955, -0.5884, 1.515)
  if (isMainIsland) {
    const pipeX = -0.955, pipeY = -0.5884, pipeZ = 1.515;
    for (let i = 0; i < count; i++) {
      const px = rockPos[i * 3], py = rockPos[i * 3 + 1], pz = rockPos[i * 3 + 2];
      // Strong contact shadow hugging the underside of the asphalt wearing course
      const underLip = THREE.MathUtils.smoothstep(py, -0.14, 0.13);
      const lipOcclusion = 1.0 - underLip * 0.44;
      // Contact shadow around the bored pipe collar
      const dPipe = Math.hypot(px - pipeX, py - pipeY, pz - pipeZ);
      const pipeBand = 1.0 - THREE.MathUtils.smoothstep(dPipe, 0.34, 0.62);
      const pipeOcclusion = 1.0 - pipeBand * 0.32;

      smoothAO[i] = THREE.MathUtils.clamp(smoothAO[i] * lipOcclusion * pipeOcclusion, 0.14, 1.0);
    }
  }

  geo.setAttribute('aRockPos', new THREE.BufferAttribute(rockPos, 3));
  geo.setAttribute('aRockNorm', new THREE.BufferAttribute(rockNorm, 3));
  geo.setAttribute('aRockAO', new THREE.BufferAttribute(smoothAO, 1));
  geo.setAttribute('aRockEdge', new THREE.BufferAttribute(edgeWear, 1));
}

const ROCK_GLSL_COMMON = /* glsl */`
float rHash( vec3 p ) {
  p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
  p *= 17.0;
  return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

float rNoise( vec3 x ) {
  vec3 i = floor( x );
  vec3 f = fract( x );
  f = f * f * ( 3.0 - 2.0 * f );
  float n000 = rHash( i );
  float n100 = rHash( i + vec3( 1.0, 0.0, 0.0 ) );
  float n010 = rHash( i + vec3( 0.0, 1.0, 0.0 ) );
  float n110 = rHash( i + vec3( 1.0, 1.0, 0.0 ) );
  float n001 = rHash( i + vec3( 0.0, 0.0, 1.0 ) );
  float n101 = rHash( i + vec3( 1.0, 0.0, 1.0 ) );
  float n011 = rHash( i + vec3( 0.0, 1.0, 1.0 ) );
  float n111 = rHash( i + vec3( 1.0, 1.0, 1.0 ) );
  return mix(
    mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
    mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ),
    f.z
  );
}

float rFbm( vec3 p ) {
  float sum = 0.0;
  float amp = 0.5;
  for ( int i = 0; i < 4; i++ ) {
    sum += amp * rNoise( p );
    p = p * 2.04 + vec3( 13.7, 7.1, 19.3 );
    amp *= 0.5;
  }
  return sum;
}

float rRidged( vec3 p ) {
  float sum = 0.0;
  float amp = 0.55;
  for ( int i = 0; i < 3; i++ ) {
    float n = 1.0 - abs( rNoise( p ) * 2.0 - 1.0 );
    sum += amp * n * n;
    p = p * 2.18 + vec3( 5.2, 11.4, 3.8 );
    amp *= 0.48;
  }
  return sum;
}

vec3 rockPerturbNormal( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDirection ) {
  vec3 vSigmaX = dFdx( surfPos );
  vec3 vSigmaY = dFdy( surfPos );
  vec3 vN = surfNorm;
  vec3 R1 = cross( vSigmaY, vN );
  vec3 R2 = cross( vN, vSigmaX );
  float fDet = dot( vSigmaX, R1 ) * faceDirection;
  vec3 vGrad = sign( fDet ) * ( dHdxy.x * R1 + dHdxy.y * R2 );
  return normalize( abs( fDet ) * surfNorm - vGrad );
}
`;

function enhanceRockMaterial(material, { isMainIsland = true } = {}) {
  if (!material || material.userData?.rockEnhanced) return;
  material.userData.rockEnhanced = true;

  // Quartzite + slate is dielectric stone — prevent glTF default metalness=1.0 plastic sheen
  material.metalness = isMainIsland ? 0.06 : 0.04;
  material.roughness = isMainIsland ? 0.94 : 0.92;
  if (material.normalMap) {
    material.normalScale = new THREE.Vector2(1.22, 1.22);
  }
  for (const map of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) {
    if (map) map.anisotropy = Math.max(map.anisotropy || 1, 8);
  }

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : () => '';

  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uRockRain = ROCK_UNIFORMS.uRockRain;
    shader.uniforms.uRockSnow = ROCK_UNIFORMS.uRockSnow;
    shader.uniforms.uRockDay = ROCK_UNIFORMS.uRockDay;
    shader.uniforms.uIsMainIsland = { value: isMainIsland ? 1.0 : 0.0 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aRockPos;
        attribute vec3 aRockNorm;
        attribute float aRockAO;
        attribute float aRockEdge;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRockPos = aRockPos;
        vRockNorm = aRockNorm;
        vRockAO = aRockAO;
        vRockEdge = aRockEdge;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRockRain;
        uniform float uRockSnow;
        uniform float uRockDay;
        uniform float uIsMainIsland;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;
        float gRockHeight;
        float gRockCavity;
        float gRockWetMask;
        float gRockFrost;
        float gRockMica;
        float gRockCrystal;
        ${ROCK_GLSL_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 rp = vRockPos;
          vec3 rn = normalize( vRockNorm );
          float fw = max( fwidth( rp.x ), max( fwidth( rp.y ), fwidth( rp.z ) ) );
          float microFade = 1.0 - smoothstep( 0.008, 0.045, fw );
          float fineFade = 1.0 - smoothstep( 0.003, 0.018, fw );

          // 1. Tilted metamorphic bedding & slate cleavage strata
          vec3 strataCoord = vec3( rp.x * 1.35 + rp.y * 0.42, rp.y * 3.15 - rp.z * 0.48, rp.z * 1.35 );
          float warp = rFbm( rp * 1.85 );
          float strata = rRidged( strataCoord + vec3( warp * 0.85 ) );
          float microGrain = mix( 0.5, rNoise( rp * 28.0 + warp * 1.4 ), microFade );
          float ultraGrain = mix( 0.5, rNoise( rp * 76.0 ), fineFade );
          float crackField = smoothstep( 0.72, 0.95, strata );

          // Combined height field for crisp world-space micro-bump
          gRockHeight = strata * 0.58 + microGrain * 0.30 + ultraGrain * 0.12;
          gRockCavity = clamp( vRockAO * ( 1.0 - crackField * 0.36 ), 0.14, 1.0 );

          // 2. Harmonize bedrock mineral colour with the cool slate-charcoal asphalt & concrete deck
          //    above while preserving full 8K stone texture variation and subtle crystal-vein separation.
          float baseLuma = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          float blueDiff = ( diffuseColor.b - diffuseColor.r ) / max( baseLuma + 0.08, 0.12 );
          float blueCrystal = smoothstep( 0.10, 0.34, blueDiff );

          // Neutralize warm tan/brown cast and re-grade into the street's cool blue-slate mineral family
          // (echoing the original scene's cool slate colour palette while keeping natural mineral hue subtlety)
          vec3 cooledStone = mix( vec3( baseLuma ), diffuseColor.rgb, mix( 0.36, 0.72, blueCrystal ) );
          vec3 slateTone = mix( vec3( 0.66, 0.78, 0.98 ), vec3( 0.62, 0.84, 1.14 ), blueCrystal );
          vec3 mineralRich = cooledStone * slateTone;
          // Match the grounded mid-dark value of the wet asphalt & weathered concrete road above
          mineralRich = pow( max( mineralRich, vec3( 0.001 ) ), vec3( 1.14 ) ) * 0.86;

          // Stratified mineral colour variation: deep slate-charcoal seams vs cool pale mineral highlights
          vec3 slateSeam = vec3( 0.075, 0.105, 0.155 );
          vec3 quartzHighlight = mix( vec3( 0.48, 0.56, 0.68 ), vec3( 0.54, 0.70, 0.86 ), blueCrystal );
          mineralRich = mix( mineralRich, mineralRich * 0.52 + slateSeam * 0.20, crackField * 0.54 );
          mineralRich += ( microGrain - 0.5 ) * 0.075 * microFade;

          // Convex fractured edge wear: crisp pale cool-slate mineral crests
          float edgeMask = smoothstep( 0.16, 0.82, vRockEdge ) * ( 0.65 + 0.35 * strata );
          mineralRich = mix( mineralRich, max( mineralRich * mix( 1.18, 1.30, blueCrystal ), quartzHighlight * 0.50 ), edgeMask * mix( 0.28, 0.42, blueCrystal ) );

          // 3. Main island geological weathering zones
          float runoff = 0.0;
          float dampMoss = 0.0;
          if ( uIsMainIsland > 0.5 ) {
            // Vertical rainwater runoff streaks seeping from beneath the asphalt road lip
            float az = atan( rp.z, rp.x );
            float streakNoise = rFbm( vec3( cos( az ) * 5.2, rp.y * 0.9, sin( az ) * 5.2 ) );
            float topCollar = smoothstep( -0.95, 0.12, rp.y );
            runoff = smoothstep( 0.36, 0.74, streakNoise ) * topCollar;

            // Blend upper rock collar seamlessly into the cool dark wet-asphalt deck tone
            float deckBlend = smoothstep( -0.55, 0.12, rp.y );
            mineralRich = mix( mineralRich, mineralRich * vec3( 0.82, 0.87, 0.96 ), deckBlend * 0.42 );

            // Subtle dark damp slate-moss patina tucked into upward-facing upper ledges
            dampMoss = smoothstep( 0.38, 0.82, rn.y ) * smoothstep( -0.65, 0.08, rp.y ) * smoothstep( 0.42, 0.78, warp );
            mineralRich = mix( mineralRich, vec3( 0.07, 0.10, 0.12 ), dampMoss * 0.32 );

            // Subtle dark slate seepage collar hugging the bored pipe mouth (cool mineral tone)
            float dPipe = length( rp - vec3( -0.955, -0.5884, 1.515 ) );
            float pipeStain = ( 1.0 - smoothstep( 0.34, 0.74, dPipe ) ) * ( 0.55 + 0.45 * warp );
            mineralRich = mix( mineralRich, mineralRich * vec3( 0.68, 0.74, 0.84 ), pipeStain * 0.42 );

            // Deepen the lower spire subtly so the floating base grounds naturally into the sky
            float spireDepth = smoothstep( -1.35, -3.75, rp.y );
            mineralRich *= mix( vec3( 1.0 ), vec3( 0.68, 0.75, 0.88 ), spireDepth * 0.50 );
          }

          // 4. Weather-reactive porous stone moisture & crystalline snowfall frost
          float upFace = smoothstep( 0.15, 0.78, rn.y );
          gRockWetMask = clamp( ( runoff * 0.78 + upFace * 0.55 + ( 1.0 - gRockCavity ) * 0.35 ) * uRockRain, 0.0, 1.0 );
          // Wet porous stone absorbs light (30-42% darker) and deepens saturation
          float wetLuma = dot( mineralRich, vec3( 0.2126, 0.7152, 0.0722 ) );
          vec3 wetCol = mix( vec3( wetLuma ), mineralRich, 1.18 ) * ( 1.0 - gRockWetMask * 0.38 );
          mineralRich = mix( mineralRich, wetCol, gRockWetMask );

          // Frost / rime accumulation on upward ledges & crevices when snowing
          gRockFrost = smoothstep( 0.46, 0.86, rn.y ) * smoothstep( 0.30, 0.70, warp + microGrain * 0.35 ) * uRockSnow;
          mineralRich = mix( mineralRich, vec3( 0.76, 0.83, 0.92 ), gRockFrost * 0.52 );

          // Delicate quartz/mica crystalline micro-sparkle mask (richer on blue crystal outcrops!)
          gRockCrystal = blueCrystal;
          gRockMica = smoothstep( mix( 0.86, 0.78, blueCrystal ), 0.985, rNoise( rp * 92.0 ) ) * fineFade * ( 1.0 - gRockFrost );

          // Apply soft crevice darkening to albedo as well for deep mineral cracks
          mineralRich *= mix( 0.52, 1.0, gRockCavity );
          diffuseColor.rgb = mineralRich;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Rest-space multi-scale geological relief perturbation (silky & anti-aliased)
          vec2 dH = vec2( dFdx( gRockHeight ), dFdy( gRockHeight ) ) * ( 0.036 * mix( 0.72, 1.0, uIsMainIsland ) );
          normal = rockPerturbNormal( -vViewPosition, normal, dH, faceDirection );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          // Dry quartzite host ridges stay matte (~0.94); embedded blue crystal outcrops
          // show tighter crystalline mineral cleavage sheen (~0.36-0.54); wet channels tighten further.
          float dryRough = mix( 0.74, 0.96, gRockCavity );
          dryRough = mix( dryRough, mix( 0.36, 0.54, gRockCavity ), gRockCrystal * 0.85 );
          float wetRough = mix( 0.24, 0.48, gRockCavity );
          roughnessFactor = clamp( mix( roughnessFactor * dryRough, wetRough, gRockWetMask * 0.80 ), 0.20, 0.97 );
          // Frosty ledges sparkle slightly crisper than dry matte dust; quartz mica flecks catch pinpoint glints
          roughnessFactor = mix( roughnessFactor, 0.58, gRockFrost * 0.45 );
          roughnessFactor = mix( roughnessFactor, 0.12, gRockMica * 0.78 );
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        {
          // True geometric + fracture Cavity AO modulating indirect diffuse & IBL specular!
          float rockAO = mix( 0.24, 1.0, gRockCavity );
          reflectedLight.indirectDiffuse *= rockAO;
          #if defined( USE_ENVMAP ) && defined( STANDARD )
            float rockDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
            reflectedLight.indirectSpecular *= computeSpecularOcclusion( rockDotNV, rockAO, material.roughness );
            // Subtle crystalline mineral Fresnel edge sheen ONLY on the embedded blue-slate crystal outcrops
            float crystFresnel = pow( 1.0 - rockDotNV, 3.0 ) * gRockCrystal;
            reflectedLight.indirectSpecular += vec3( 0.22, 0.42, 0.62 ) * crystFresnel * 0.32 * rockAO;
          #endif
          // Subtle direct-light attenuation inside tight narrow fractures & overhangs
          reflectedLight.directDiffuse *= mix( 0.58, 1.0, smoothstep( 0.15, 0.72, gRockCavity ) );
          // Rare pinpoint crystalline quartz micro-glint
          reflectedLight.directSpecular += vec3( 0.60, 0.72, 0.86 ) * gRockMica * mix( 0.18, 0.38, gRockCrystal );
        }`,
      );
  };

  material.customProgramCacheKey = () => `${prevKey()}|photoreal-rock-v169-${isMainIsland ? 'main' : 'pebble'}`;
  material.needsUpdate = true;
}

function enhanceCrystalShardMaterial(material) {
  if (!material || material.userData?.rockEnhanced) return;
  material.userData.rockEnhanced = true;

  // Natural blue-slate / smoky kyanite-quartz crystal: crisp faceted mineral sheen,
  // higher specular clarity than host quartzite, with subtle internal edge luminescence.
  material.metalness = 0.08;
  material.roughness = 0.42;
  if (material.normalMap) {
    material.normalScale = new THREE.Vector2(0.85, 0.85);
  }
  for (const map of [material.map, material.normalMap, material.roughnessMap]) {
    if (map) map.anisotropy = Math.max(map.anisotropy || 1, 8);
  }

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : () => '';

  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uRockRain = ROCK_UNIFORMS.uRockRain;
    shader.uniforms.uRockSnow = ROCK_UNIFORMS.uRockSnow;
    shader.uniforms.uRockDay = ROCK_UNIFORMS.uRockDay;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aRockPos;
        attribute vec3 aRockNorm;
        attribute float aRockAO;
        attribute float aRockEdge;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRockPos = aRockPos;
        vRockNorm = aRockNorm;
        vRockAO = aRockAO;
        vRockEdge = aRockEdge;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRockRain;
        uniform float uRockSnow;
        uniform float uRockDay;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;
        float gCrystHeight;
        float gCrystEdge;
        float gCrystAO;
        float gCrystSparkle;
        ${ROCK_GLSL_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 rp = vRockPos;
          vec3 rn = normalize( vRockNorm );
          float fw = max( fwidth( rp.x ), max( fwidth( rp.y ), fwidth( rp.z ) ) );
          float microFade = 1.0 - smoothstep( 0.006, 0.036, fw );

          // Natural crystal horizontal growth striations & cleavage micro-steps
          float stria = sin( rp.y * 54.0 + rNoise( rp * 6.5 ) * 4.2 ) * 0.5 + 0.5;
          float innerVein = rRidged( rp * 3.8 + vec3( 1.7, 4.2, -2.1 ) );
          float microPit = mix( 0.5, rNoise( rp * 42.0 ), microFade );
          gCrystHeight = stria * 0.34 + innerVein * 0.44 + microPit * 0.22;
          gCrystEdge = clamp( vRockEdge * 1.15, 0.0, 1.0 );
          gCrystAO = clamp( vRockAO, 0.18, 1.0 );

          // Aristocratic blue-slate / smoky quartz mineral palette faithfully matching turnaround.png:
          // deep mineral indigo-slate in crevices, muted slate-blue-grey on cleavage faces,
          // crisp pale mineral-quartz highlights along chiseled bevel edges.
          vec3 deepSlate  = vec3( 0.085, 0.132, 0.188 );
          vec3 midCrystal = vec3( 0.235, 0.320, 0.405 );
          vec3 paleEdge   = vec3( 0.560, 0.655, 0.745 );

          vec3 col = mix( deepSlate, midCrystal, 0.44 + 0.40 * innerVein + 0.16 * stria );
          // Fine slate-quartz micro-fracture grain so crystal blocks integrate organically with the host rock
          col += ( microPit - 0.5 ) * 0.09 * microFade;
          // Crisp mineral cleavage highlights along sharp beveled crystal ridges
          col = mix( col, paleEdge, smoothstep( 0.16, 0.82, gCrystEdge ) * 0.48 );
          // Subtle dusty warm-stone root blend where shards emerge from host quartzite
          float rootDust = ( 1.0 - gCrystAO ) * 0.48;
          col = mix( col, vec3( 0.16, 0.16, 0.15 ), rootDust );

          // Weather response: rain deepens glossy mineral colour; snow lightly dusts upward facets
          float upFace = smoothstep( 0.48, 0.88, rn.y );
          col *= 1.0 - uRockRain * 0.16 * ( 0.4 + 0.6 * upFace );
          float frost = upFace * smoothstep( 0.32, 0.72, innerVein + microPit * 0.3 ) * uRockSnow;
          col = mix( col, vec3( 0.78, 0.86, 0.94 ), frost * 0.42 );

          gCrystSparkle = smoothstep( 0.84, 0.985, rNoise( rp * 74.0 ) ) * microFade * ( 1.0 - frost );
          diffuseColor.rgb = col;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec2 dH = vec2( dFdx( gCrystHeight ), dFdy( gCrystHeight ) ) * 0.022;
          normal = rockPerturbNormal( -vViewPosition, normal, dH, faceDirection );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          // Polished crystalline cleavage faces (~0.24-0.38) with slightly rougher dusty roots (~0.62)
          float baseR = mix( 0.56, 0.26, gCrystAO );
          baseR -= gCrystEdge * 0.08;
          baseR = mix( baseR, baseR * 0.72, uRockRain * 0.7 );
          roughnessFactor = clamp( mix( baseR, 0.10, gCrystSparkle * 0.8 ), 0.10, 0.78 );
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        {
          float ao = mix( 0.26, 1.0, gCrystAO );
          reflectedLight.indirectDiffuse *= ao;
          #if defined( USE_ENVMAP ) && defined( STANDARD )
            float ndv = saturate( dot( geometryNormal, geometryViewDir ) );
            float fresnel = pow( 1.0 - ndv, 3.2 );
            reflectedLight.indirectSpecular *= computeSpecularOcclusion( ndv, ao, material.roughness );
            // Subtle mineral Fresnel luster & translucent internal edge glow on thin crystal ridges
            vec3 crystalRim = vec3( 0.24, 0.46, 0.68 ) * ( fresnel * 0.22 + gCrystEdge * fresnel * 0.28 ) * ( 0.65 + 0.55 * uRockDay );
            reflectedLight.indirectSpecular += crystalRim * ao;
          #endif
          // Crisp quartz/kyanite pinpoint micro-glints on sunlit/moonlit facets
          reflectedLight.directSpecular += vec3( 0.65, 0.82, 0.98 ) * gCrystSparkle * 0.34;
        }`,
      );
  };

  material.customProgramCacheKey = () => `${prevKey()}|photoreal-crystal-shard-v170`;
  material.needsUpdate = true;
}

function enhanceBakedGraniteCliff(material) {
  if (!material || material.userData?.rockEnhanced) return;
  material.userData.rockEnhanced = true;

  // Respect the true Cycles-baked PBR maps (Albedo, Normal, Raytraced AO, Roughness)
  // while adding crisp distance-antialiased micro-granite grain & live rain/snow reactivity!
  material.metalness = 0.03;
  material.aoMapIntensity = 0.92;
  if (material.normalMap) {
    material.normalScale = new THREE.Vector2(1.18, 1.18);
  }
  for (const map of [material.map, material.normalMap, material.roughnessMap, material.aoMap]) {
    if (map) map.anisotropy = Math.max(map.anisotropy || 1, 8);
  }

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey ? material.customProgramCacheKey.bind(material) : () => '';

  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uRockRain = ROCK_UNIFORMS.uRockRain;
    shader.uniforms.uRockSnow = ROCK_UNIFORMS.uRockSnow;
    shader.uniforms.uRockDay = ROCK_UNIFORMS.uRockDay;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aRockPos;
        attribute vec3 aRockNorm;
        attribute float aRockAO;
        attribute float aRockEdge;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRockPos = aRockPos;
        vRockNorm = aRockNorm;
        vRockAO = aRockAO;
        vRockEdge = aRockEdge;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRockRain;
        uniform float uRockSnow;
        uniform float uRockDay;
        varying vec3 vRockPos;
        varying vec3 vRockNorm;
        varying float vRockAO;
        varying float vRockEdge;
        float gCliffMicro;
        float gCliffWet;
        float gCliffFrost;
        float gCliffMica;
        ${ROCK_GLSL_COMMON}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 rp = vRockPos;
          vec3 rn = normalize( vRockNorm );
          float fw = max( fwidth( rp.x ), max( fwidth( rp.y ), fwidth( rp.z ) ) );
          float microFade = 1.0 - smoothstep( 0.006, 0.038, fw );
          float fineFade = 1.0 - smoothstep( 0.003, 0.016, fw );

          // Silky-clean studio stone treatment (ZERO noisy grit, ZERO blotchy mold!)
          float softGrain = mix( 0.5, rNoise( rp * 18.0 ), microFade );
          gCliffMicro = softGrain;

          vec3 col = diffuseColor.rgb;
          // Crisp clean beveled edge wear only (preserves 100% of Blender Cycles clean slab palette!)
          col *= mix( 0.94, 1.06, smoothstep( 0.18, 0.85, vRockEdge ) );

          // Clean uniform rain wetness sheen (no dirty blotchy runoff stains!)
          float upFace = smoothstep( 0.20, 0.82, rn.y );
          gCliffWet = clamp( ( upFace * 0.55 + 0.25 ) * uRockRain, 0.0, 1.0 );
          col *= 1.0 - gCliffWet * 0.16;

          // Clean delicate snow dusting on upward-facing flat cliff shelves when snowing
          gCliffFrost = smoothstep( 0.52, 0.88, rn.y ) * smoothstep( 0.35, 0.72, softGrain + 0.22 ) * uRockSnow;
          col = mix( col, vec3( 0.82, 0.87, 0.94 ), gCliffFrost * 0.62 );

          gCliffMica = 0.0;
          diffuseColor.rgb = col;
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Keep flat-planed chiseled normals razor clean — zero noisy perturbation!
          vec2 dH = vec2( dFdx( gCliffMicro ), dFdy( gCliffMicro ) ) * 0.0025;
          normal = rockPerturbNormal( -vViewPosition, normal, dH, faceDirection );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          float wetR = mix( 0.32, 0.58, vRockAO );
          roughnessFactor = clamp( mix( roughnessFactor, wetR, gCliffWet * 0.65 ), 0.26, 0.94 );
          roughnessFactor = mix( roughnessFactor, 0.60, gCliffFrost * 0.45 );
        }`,
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        {
          // Gentle clean geometric overhang AO (keeps crevices crisp without muddying!)
          float geoAO = mix( 0.78, 1.0, vRockAO );
          reflectedLight.indirectDiffuse *= geoAO;
        }`,
      );
  };

  material.customProgramCacheKey = () => `${prevKey()}|baked-granite-cliff-v172`;
  material.needsUpdate = true;
}

/**
 * Live weather response for 3D cliff moss cushions, hanging ivy vines, and cliff
 * ferns/foliage exported inside `survey-island-v166.glb` — preserves their lush
 * studio vertex colours while adding subtle rain sheen and delicate snow dusting.
 */
function enhanceCliffFoliage(material, { doubleSided = false } = {}) {
  if (!material || material.userData?.cliffFoliageEnhanced) return;
  material.userData = { ...material.userData, cliffFoliageEnhanced: true };
  if (doubleSided) material.side = THREE.DoubleSide;

  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey
    ? material.customProgramCacheKey.bind(material)
    : () => '';

  material.onBeforeCompile = function (shader, renderer) {
    if (prevCompile) prevCompile.call(this, shader, renderer);
    shader.uniforms.uRockRain = ROCK_UNIFORMS.uRockRain;
    shader.uniforms.uRockSnow = ROCK_UNIFORMS.uRockSnow;
    shader.uniforms.uRockDay = ROCK_UNIFORMS.uRockDay;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vFolWorldNorm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vFolWorldNorm = normalize( mat3( modelMatrix ) * objectNormal );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uRockRain;
        uniform float uRockSnow;
        uniform float uRockDay;
        varying vec3 vFolWorldNorm;
        float gFolFrost;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float upFace = smoothstep( 0.15, 0.80, vFolWorldNorm.y );
          // Rich fresh wet foliage saturation during rain
          diffuseColor.rgb *= 1.0 - uRockRain * 0.10;
          // Delicate white frost/snow dusting on upward-facing moss & leaves when snowing
          gFolFrost = upFace * uRockSnow;
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.84, 0.90, 0.96 ), gFolFrost * 0.62 );
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        {
          roughnessFactor = clamp( mix( roughnessFactor, 0.36, uRockRain * 0.42 ), 0.28, 0.95 );
          roughnessFactor = mix( roughnessFactor, 0.65, gFolFrost * 0.40 );
        }`,
      );
  };

  material.customProgramCacheKey = () => `${prevKey()}|cliff-foliage-v173`;
  material.needsUpdate = true;
}

/**
 * Enhances the main floating island bedrock, erupting crystal shards, botanical
 * moss/vines/ferns, and orbiting floating rocks with weather-coupled PBR.
 */
export function enhanceFloatingIsland(root, cliff) {
  if (cliff) {
    cliff.updateMatrixWorld(true);
    cliff.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.visible || mesh.userData.islandCollision) return;
      const isFoliage = /moss|vine|foliage|plant|leaf|fern/i.test(mesh.name)
        || /moss|vine|foliage|plant|leaf|fern/i.test(mesh.material?.name || '');
      const isCrystal = /crystal/i.test(mesh.name) || /crystal/i.test(mesh.material?.name || '');
      const isBakedGranite = /granite cliff/i.test(mesh.material?.name || '');
      if (!isFoliage) {
        computeRockGeometryAttributes(mesh, { isMainIsland: !isCrystal });
      }
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (isFoliage || /moss|vine|foliage|plant|leaf|fern/i.test(m?.name || '')) {
          const ds = /vine|foliage|leaf|fern/i.test(mesh.name) || /vine|foliage|leaf|fern/i.test(m?.name || '');
          enhanceCliffFoliage(m, { doubleSided: ds });
        } else if (isBakedGranite || /granite cliff/i.test(m?.name || '')) {
          enhanceBakedGraniteCliff(m);
        } else if (isCrystal || /crystal/i.test(m?.name || '')) {
          enhanceCrystalShardMaterial(m);
        } else {
          enhanceRockMaterial(m, { isMainIsland: true });
        }
      }
    });
  }

  const pebbles = root?.getObjectByName('FloatingRocks');
  if (pebbles) {
    pebbles.updateMatrixWorld(true);
    pebbles.traverse((mesh) => {
      if (!mesh.isMesh || mesh.userData.isOutline) return;
      computeRockGeometryAttributes(mesh, { isMainIsland: false });
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) enhanceRockMaterial(m, { isMainIsland: false });
    });
  }
}
