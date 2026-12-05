import * as THREE from 'three';
import { QUALITY } from './mobile-quality.js';

/**
 * island-reveal.js — High-precision cinematic optical laser reveal.
 *
 * 5-act choreography (~6.45s intro + graceful settle resonance):
 *   Act I   (0.00–1.95s): Descending optical laser beam etches the perimeter
 *                         with white-hot focal bead, thermal trail decay,
 *                         anamorphic tip flare, fine calibration ticks & sparks.
 *   Act II  (1.95–3.55s): Closure seam flash -> brief resonant lock hold ->
 *                         accelerating magnetic implosion with afterimage echo
 *                         and inward plasma intensification.
 *   Act III (3.55–3.85s): Center optical singularity flare (horizontal anamorphic
 *                         streak + vertical energy pillar surge).
 *   Act IV  (3.85–6.45s): Unhurried radial materialization sweep with leading
 *                         LIDAR phase ring, incandescent white-cyan cutting core,
 *                         prismatic sapphire-violet halo, holographic scan wake,
 *                         3D surface vertical energy shimmer & rising embers.
 *   Act V   (6.45s+):     Perimeter lock-in echo wave settling into a silky,
 *                         subtly breathing optical plasma rim with gliding nodes.
 */
export function createIslandReveal(scene, world) {
  const road = world.getObjectByName('Street_island_-_asphalt') || world.getObjectByName('Street island - asphalt');
  if (!road) throw new Error('Island reveal: asphalt ground not found');
  const b = new THREE.Box3().setFromObject(road);
  const c = b.getCenter(new THREE.Vector3());
  const radius = (b.max.x - b.min.x) / 2 - 0.014; // inset so bright outer edge meets the asphalt lip
  const groundY = b.max.y + 0.015;

  const uniforms = {
    uTime: { value: 0 },
    uCutStrength: { value: 0 },
    uRadius: { value: radius },
    uPrevRadius: { value: radius },
    uMaxRadius: { value: radius },
    uProgress: { value: 1 },
    uReveal: { value: 999 },
    uAtmosphere: { value: 1 },
    uPhase: { value: 4 },          // 0=etch, 1=implode, 2=singularity, 3=expand, 4=settled
    uPhaseT: { value: 1 },         // 0..1 normalized progress within current phase
    uClosureFlash: { value: 0 },   // sharp glint when 360deg loop closes
    uSingularity: { value: 0 },    // center convergence flash & anamorphic streak
    uSettleEcho: { value: 0 },     // post-lockout outward dissipating resonance wave
    uSettleT: { value: 1 },        // 0..1 calm-down blend into living idle rim
    uBeamPos: { value: new THREE.Vector3(c.x + radius, groundY, c.z) },
    uBeamAlpha: { value: 0 },
    uBeamRadius: { value: 0.012 },
    uSparkAlpha: { value: 0 },
    uSparkMode: { value: 0 },      // 0=tangential etch sparks, 1=inward pull, 2=rising expansion embers
    uInverse: { value: new THREE.Matrix4() },
    uCenter: { value: new THREE.Vector2(c.x, c.z) },
  };

  /* ------------------------------------------------- 1. Ground Laser Plane */
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */`
      varying vec2 p;
      void main() {
        p = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */`
      varying vec2 p;
      uniform float uTime, uRadius, uPrevRadius, uMaxRadius, uProgress;
      uniform float uPhase, uPhaseT, uClosureFlash, uSingularity, uSettleEcho, uSettleT;

      const float TAU = 6.283185307;

      float hash12(vec2 x) {
        vec3 p3 = fract(vec3(x.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float r = length(p);
        float angle = mod(atan(p.y, p.x) + TAU, TAU) / TAU;
        float d = abs(r - uRadius);
        float headAngle = uProgress * TAU;
        vec2 headPt = vec2(cos(headAngle), sin(headAngle)) * uRadius;
        vec2 startPt = vec2(uRadius, 0.0);

        // Arc distance during Act I perimeter etching
        float isEtching = 1.0 - step(0.999, uProgress);
        if (angle > uProgress) {
          d = min(length(p - startPt), length(p - headPt));
        }

        // ---- Thermal decay along etched arc & subtle living plasma flow ----
        float trailBehind = mod(uProgress - angle + 1.0, 1.0);
        float hotWake = isEtching * exp(-trailBehind * 7.5) * step(angle, uProgress + 0.002);
        // Subtle dual counter-gliding silk harmonics once settled
        float flowA = 0.5 + 0.5 * sin(angle * TAU * 2.0 - uTime * 1.15);
        float flowB = 0.5 + 0.5 * sin(angle * TAU * 3.0 + uTime * 0.72 + 1.4);
        float livingFlow = mix(1.0, 0.84 + 0.24 * (flowA * 0.65 + flowB * 0.35), uSettleT);
        // Subtle organic plasma shimmer during active laser phases
        float plasmaNoise = 0.90 + 0.10 * sin(angle * TAU * 18.0 - uTime * 11.0)
                          * sin(angle * TAU * 7.0 + uTime * 6.3);

        // ---- Primary razor-fine optical laser core + prismatic multi-layer halo ----
        float compressBoost = (uPhase > 0.5 && uPhase < 2.5)
          ? (1.0 + 0.85 * (1.0 - clamp(uRadius / max(uMaxRadius, 0.001), 0.0, 1.0)))
          : 1.0;
        float coreW = mix(0.0068, 0.0085, uSettleT);
        float core = exp(-pow(d / coreW, 2.0));
        float innerHalo = exp(-d / 0.026) * 1.12;
        float midHalo = exp(-d / 0.068) * 0.34;
        float outerAura = exp(-d / 0.145) * 0.085;

        // Prismatic spectrum: incandescent ice-white core -> electric cyan -> sapphire -> faint violet
        vec3 colCore = mix(vec3(0.84, 0.96, 1.0), vec3(1.0, 0.99, 0.96), clamp(hotWake * 0.7 + (compressBoost - 1.0) * 0.5, 0.0, 1.0));
        vec3 colCyan = vec3(0.28, 0.74, 1.0);
        vec3 colSapphire = vec3(0.11, 0.30, 0.98);
        vec3 colViolet = vec3(0.28, 0.16, 0.88);

        float coreGain = mix(9.2, 6.8, uSettleT) * compressBoost * (1.0 + hotWake * 0.85);
        float haloGain = mix(1.18, 0.86, uSettleT) * compressBoost * (1.0 + hotWake * 0.45);
        vec3 col = colCore * core * coreGain * plasmaNoise * livingFlow
                 + colCyan * innerHalo * haloGain * livingFlow
                 + colSapphire * midHalo * haloGain
                 + colViolet * outerAura * (0.85 + 0.35 * (1.0 - uSettleT));

        // ---- Act I: Blinding focal writing bead + micro anamorphic streak at laser tip ----
        if (isEtching > 0.5) {
          vec2 tipDelta = p - headPt;
          float dTip = length(tipDelta);
          float tipCore = exp(-pow(dTip / 0.022, 2.0)) * 12.0;
          float tipGlow = exp(-dTip / 0.095) * 1.85;
          // Tangential & radial precision optical cross-flare at writing head
          vec2 radDir = normalize(headPt + vec2(1e-5));
          vec2 tanDir = vec2(-radDir.y, radDir.x);
          float alongTan = abs(dot(tipDelta, tanDir));
          float alongRad = abs(dot(tipDelta, radDir));
          float tipFlare = exp(-alongTan / 0.18) * exp(-alongRad / 0.011) * 4.2
                         + exp(-alongRad / 0.09) * exp(-alongTan / 0.010) * 1.9;
          col += (vec3(0.95, 0.99, 1.0) * (tipCore + tipFlare) + vec3(0.32, 0.78, 1.0) * tipGlow)
               * smoothstep(0.0, 0.03, uProgress);
        }

        // ---- Act II: Circuit-closure seam glint + trailing magnetic afterimage echo ----
        if (uClosureFlash > 0.001) {
          float dSeam = length(p - startPt);
          float seamCore = exp(-pow(dSeam / 0.032, 2.0)) * 11.0 + exp(-dSeam / 0.14) * 2.2;
          float seamSweep = exp(-pow(d / 0.014, 2.0)) * 4.5;
          col += (vec3(0.92, 0.98, 1.0) * seamCore + vec3(0.38, 0.82, 1.0) * seamSweep) * uClosureFlash;
        }
        if (uPhase > 0.5 && uPhase < 1.5) {
          // Ghostly trailing echo ring left behind during implosion
          float dEcho = abs(r - uPrevRadius);
          float echoRing = exp(-pow(dEcho / 0.012, 2.0)) * 2.4 + exp(-dEcho / 0.055) * 0.45;
          float echoFade = smoothstep(0.05, 0.35, uPhaseT) * (1.0 - smoothstep(0.75, 1.0, uPhaseT));
          col += vec3(0.24, 0.55, 1.0) * echoRing * echoFade * 0.72;
        }

        // ---- Act III: Optical singularity flare & silky tapered lens bloom at r = 0 ----
        if (uSingularity > 0.001) {
          float sCore = exp(-pow(r / 0.052, 2.0)) * 16.5;
          float sHalo = exp(-r / 0.26) * 3.1;
          // Silky Gaussian optical cross-flare that feathers cleanly to zero well inside the plane
          float edgeSafe = 1.0 - smoothstep(0.65, 1.35, r);
          float streakX = exp(-pow(p.x / 0.46, 2.0)) * exp(-pow(p.y / 0.026, 2.0)) * 5.6 * edgeSafe;
          float streakY = exp(-pow(p.y / 0.30, 2.0)) * exp(-pow(p.x / 0.022, 2.0)) * 2.4 * edgeSafe;
          float haloRing = exp(-pow((r - (0.06 + (1.0 - uSingularity) * 0.30)) / 0.015, 2.0)) * 3.5;
          col += (vec3(0.95, 0.99, 1.0) * (sCore + streakX + streakY)
                + vec3(0.32, 0.76, 1.0) * (sHalo + haloRing)) * uSingularity;
        }

        // ---- Act IV: Expansion sweep — leading LIDAR scan line + holographic caustic wake ----
        if (uPhase > 2.5 && uPhase < 3.5) {
          float expEnv = smoothstep(0.0, 0.08, uPhaseT) * (1.0 - smoothstep(0.84, 1.0, uPhaseT));
          // Delicate leading phase-preview ring smoothly converges into the perimeter rim at uPhaseT -> 1
          float leadR = uRadius + 0.064 * (1.0 - uPhaseT);
          float dLead = abs(r - leadR);
          float leadRing = (exp(-pow(dLead / 0.0045, 2.0)) * 2.4 + exp(-dLead / 0.022) * 0.32) * expEnv;
          col += vec3(0.55, 0.88, 1.0) * leadRing;

          // Trailing harmonic shockwave + subtle polar optical scan lattice behind the cutting front
          float behind = uRadius - r;
          if (behind > 0.0 && behind < 0.42) {
            float wake = exp(-behind / 0.14) * smoothstep(0.0, 0.022, behind);
            float secRing = exp(-pow((behind - 0.085) / 0.011, 2.0)) * 2.1;
            // Ultra-subtle concentric & radial scan-grid caustics
            float rings = smoothstep(0.82, 0.98, 0.5 + 0.5 * cos(r * 46.0 - uTime * 4.0));
            float spokes = smoothstep(0.88, 0.99, 0.5 + 0.5 * cos(angle * TAU * 24.0));
            float lattice = (rings * 0.55 + spokes * 0.35) * wake;
            col += (vec3(0.24, 0.68, 1.0) * secRing + vec3(0.22, 0.56, 1.0) * lattice * 1.15) * expEnv;
          }
        }

        // ---- Act V: Seamless perimeter rim settle (NO sudden secondary outward ring!) ----
        if (uSettleEcho > 0.001) {
          // Gentle in-place rim breath that smoothly decays the arriving Act IV wave into the steady rim
          float rimBreath = exp(-pow(d / 0.016, 2.0)) * 1.65 + exp(-d / 0.065) * 0.32;
          col += vec3(0.68, 0.90, 1.0) * rimBreath * uSettleEcho;
        }
        if (uSettleT > 0.01) {
          // Two silky counter-gliding highlight nodes orbiting the settled rim
          float a1 = fract(uTime * 0.075);
          float a2 = fract(-uTime * 0.052 + 0.5);
          float dA1 = min(abs(angle - a1), 1.0 - abs(angle - a1));
          float dA2 = min(abs(angle - a2), 1.0 - abs(angle - a2));
          float nodes = exp(-pow(dA1 / 0.045, 2.0)) * 0.85 + exp(-pow(dA2 / 0.065, 2.0)) * 0.55;
          col += vec3(0.82, 0.95, 1.0) * core * nodes * 3.2 * uSettleT;
        }

        float fade = smoothstep(0.0, 0.016, uRadius + uSingularity * 0.08) * smoothstep(0.0, 0.02, uProgress);
        gl_FragColor = vec4(col * fade, 1.0);
      }`,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2.95, radius * 2.95), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(c.x, groundY, c.z);
  mesh.name = 'Blue island reveal ring';
  mesh.frustumCulled = false;
  mesh.userData.noOutline = true;
  mesh.raycast = () => {};

  /* ---------------------------------------- 2. 3D Surface Cut Shader Hook */
  // Applied to every scene mesh BEFORE adding our extra laser VFX children so
  // laser VFX never self-clip! Upgraded with white-hot razor core, prismatic
  // cyan-cobalt fringe, and delicate vertical scan-shimmer across 3D surfaces.
  const cutGlow = /* glsl */`
vec3 islandCutGlow(){
  float d = max(0.0, uIslandRadius - distance(vIslandXZ, uIslandCenter));
  float slope = max(fwidth(d), 0.00001);
  float width = min(0.0085, slope * 1.35);
  float core = exp(-pow(d / width, 2.0));
  float innerHalo = exp(-d / min(0.032, slope * 4.8));
  float outerWake = exp(-d / min(0.115, slope * 15.0));
  // Subtle fine vertical optical scan-lines shimmering inside the plasma wake
  float scanLine = 0.76 + 0.24 * sin(vIslandY * 72.0 - uIslandTime * 16.0);
  vec3 cutCol = vec3(0.92, 0.98, 1.0) * core * 9.8
              + vec3(0.28, 0.74, 1.0) * innerHalo * 1.55 * scanLine
              + vec3(0.14, 0.34, 0.98) * outerWake * 0.42 * scanLine;
  return cutCol * step(uIslandRadius, 100.0) * uCutStrength;
}`;

  const seen = new Set();
  scene.traverse((o) => {
    if (o === mesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (seen.has(m)) continue;
      seen.add(m);
      const surfaceGlow = (o.userData.isOutline || m.name === 'V47 cut asphalt fine grain')
        ? 'vec3 islandCutGlow(){return vec3(0.);}'
        : cutGlow;
      if (m.isShaderMaterial) {
        const prev = m.onBeforeCompile;
        const oldKey = m.customProgramCacheKey.bind(m);
        if (m.blending === THREE.AdditiveBlending) {
          m.onBeforeCompile = function (shader, renderer) {
            prev.call(this, shader, renderer);
            shader.uniforms.uAtmosphere = uniforms.uAtmosphere;
            shader.fragmentShader = 'uniform float uAtmosphere;\n'
              + shader.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void atmosphereMain()')
              + '\nvoid main(){if(uAtmosphere<.001)discard;atmosphereMain();gl_FragColor*=uAtmosphere;}';
          };
          m.customProgramCacheKey = () => oldKey() + '|atmosphere-v47';
          m.needsUpdate = true;
          continue;
        }
        m.onBeforeCompile = function (shader, renderer) {
          prev.call(this, shader, renderer);
          shader.uniforms.uCutStrength = uniforms.uCutStrength;
          shader.uniforms.uIslandRadius = uniforms.uReveal;
          shader.uniforms.uIslandCenter = uniforms.uCenter;
          shader.uniforms.uIslandInverse = uniforms.uInverse;
          shader.uniforms.uIslandTime = uniforms.uTime;
          shader.vertexShader = 'varying vec2 vIslandXZ;varying float vIslandY;uniform mat4 uIslandInverse;\n'
            + shader.vertexShader.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main(){vIslandXZ=(uIslandInverse*modelMatrix*vec4(position,1.)).xz;vIslandY=(uIslandInverse*modelMatrix*vec4(position,1.)).y;');
          shader.fragmentShader = 'varying vec2 vIslandXZ;varying float vIslandY;uniform float uIslandRadius,uCutStrength,uIslandTime;uniform vec2 uIslandCenter;\n'
            + shader.fragmentShader.replace(/void\s+main\s*\(\s*\)\s*\{/, 'void main(){if(uIslandRadius<.001 || distance(vIslandXZ,uIslandCenter)>uIslandRadius)discard;');
          shader.fragmentShader = shader.fragmentShader.replace(/void\s+main\s*\(\s*\)/, 'void cutSurfaceMain()') + surfaceGlow + '\nvoid main(){cutSurfaceMain();gl_FragColor.rgb+=islandCutGlow();}';
        };
        m.customProgramCacheKey = () => oldKey() + '|intro-fx-v168';
        m.needsUpdate = true;
        continue;
      }
      const compile = m.onBeforeCompile;
      const key = m.customProgramCacheKey.bind(m);
      m.onBeforeCompile = function (shader, renderer) {
        compile.call(this, shader, renderer);
        shader.uniforms.uCutStrength = uniforms.uCutStrength;
        shader.uniforms.uIslandRadius = uniforms.uReveal;
        shader.uniforms.uIslandCenter = uniforms.uCenter;
        shader.uniforms.uIslandInverse = uniforms.uInverse;
        shader.uniforms.uIslandTime = uniforms.uTime;
        shader.vertexShader = 'varying vec2 vIslandXZ;varying float vIslandY;uniform mat4 uIslandInverse;\n'
          + shader.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvIslandXZ=(uIslandInverse*modelMatrix*vec4(transformed,1.)).xz;vIslandY=(uIslandInverse*modelMatrix*vec4(transformed,1.)).y;');
        shader.fragmentShader = 'varying vec2 vIslandXZ;varying float vIslandY;uniform float uIslandRadius,uCutStrength,uIslandTime;uniform vec2 uIslandCenter;\n'
          + shader.fragmentShader.replace('void main() {', 'void main() {\nif(uIslandRadius<.001 || distance(vIslandXZ,uIslandCenter)>uIslandRadius)discard;');
        shader.fragmentShader = shader.fragmentShader.replace('void main() {', surfaceGlow + '\nvoid main() {')
          .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb+=islandCutGlow();\n#include <tonemapping_fragment>');
      };
      m.customProgramCacheKey = () => key() + '|island-reveal-v168';
      m.needsUpdate = true;
    }
  });

  /* ----------------------------- 3. Vertical Optical Laser Beam (Billboard) */
  // Ultra-sleek volumetric laser filament descending onto the moving writing
  // tip in Act I, then converging into the focal singularity pillar in Act II–III.
  const beamHeight = 8.4;
  const beamGeo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: /* glsl */`
      uniform vec3 uBeamPos;
      uniform float uBeamRadius;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 base = (modelMatrix * vec4(uBeamPos, 1.0)).xyz;
        vec3 axis = normalize(mat3(modelMatrix) * vec3(0.0, 1.0, 0.0));
        vec3 toCam = cameraPosition - base;
        vec3 side = cross(axis, toCam);
        float sl = length(side);
        side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
        // Slightly wider ribbon so outer atmospheric plasma glow never clips at quad edges
        float halfW = max(uBeamRadius * 14.0, 0.22);
        vec3 worldP = base + axis * (uv.y * ${beamHeight.toFixed(2)}) + side * ((uv.x - 0.5) * 2.0 * halfW);
        gl_Position = projectionMatrix * viewMatrix * vec4(worldP, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime, uBeamAlpha, uBeamRadius;
      varying vec2 vUv;
      void main() {
        if (uBeamAlpha < 0.002) discard;
        float x = (vUv.x - 0.5) * 2.0; // -1..1 across ribbon
        float ax = abs(x);
        float coreW = clamp(uBeamRadius * 3.8, 0.018, 0.085);
        float core = exp(-pow(ax / coreW, 2.0));
        float halo = exp(-ax / 0.14) * 0.65 + exp(-ax / 0.42) * 0.14;
        // Edge-safe zero falloff at quad boundaries
        float edgeMask = 1.0 - smoothstep(0.72, 1.0, ax);
        // Downward travelling optical energy pulses along the vertical beam
        float pulse = 0.78 + 0.22 * sin(vUv.y * 28.0 + uTime * 22.0)
                    + 0.18 * exp(-pow(fract(vUv.y * 1.4 + uTime * 1.6) - 0.5, 2.0) * 45.0);
        // Brightest near impact point, feathering gracefully into the upper sky
        float vertical = smoothstep(0.0, 0.025, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 0.78);
        // Extra flare right where the laser contacts the ground plane
        float impact = exp(-vUv.y * 16.0) * exp(-ax * 4.5) * 2.2;
        vec3 col = vec3(0.90, 0.98, 1.0) * core * 5.8 * pulse
                 + vec3(0.28, 0.74, 1.0) * halo * 1.35 * pulse
                 + vec3(0.18, 0.40, 1.0) * impact;
        gl_FragColor = vec4(col * vertical * edgeMask * uBeamAlpha, 1.0);
      }`,
  });
  const laserBeam = new THREE.Mesh(beamGeo, beamMat);
  laserBeam.name = 'Island reveal laser beam';
  laserBeam.frustumCulled = false;
  laserBeam.renderOrder = 10001;
  laserBeam.userData.noOutline = true;
  laserBeam.raycast = () => {};

  /* ------------------------------------ 4. Optical Micro-Sparks & Embers */
  // GPU-driven HDR plasma sparks:
  //   mode 0 (Act I):  tangential micro-sparks spraying off the laser cutting tip
  //   mode 1 (Act II): inward-drawn plasma motes converging toward center
  //   mode 2 (Act IV): delicate luminous embers lifting off the expanding reveal wave
  const sparkCount = 150;
  const sparkSeeds = new Float32Array(sparkCount * 4); // (phase, a1, a2, speed)
  const sparkPos = new Float32Array(sparkCount * 3);
  let rng = 202611;
  const rand = () => {
    rng = (1664525 * rng + 1013904223) >>> 0;
    return rng / 4294967296;
  };
  for (let i = 0; i < sparkCount; i++) {
    sparkSeeds[i * 4 + 0] = rand();
    sparkSeeds[i * 4 + 1] = rand();
    sparkSeeds[i * 4 + 2] = rand();
    sparkSeeds[i * 4 + 3] = 0.65 + rand() * 0.95;
  }
  const sparkGeo = new THREE.BufferGeometry();
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
  sparkGeo.setAttribute('aSeed', new THREE.BufferAttribute(sparkSeeds, 4));
  const sparkMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    uniforms: {
      ...uniforms,
      uPixelRatio: { value: 1 },
      uGroundY: { value: groundY },
    },
    vertexShader: /* glsl */`
      attribute vec4 aSeed;
      uniform float uTime, uRadius, uMaxRadius, uProgress, uSparkAlpha, uSparkMode, uPixelRatio, uGroundY;
      uniform vec2 uCenter;
      varying float vLife;
      varying float vTint;

      const float TAU = 6.283185307;

      void main() {
        float age = fract(uTime * (0.75 + aSeed.w * 0.85) + aSeed.x * 7.13);
        vLife = sin(age * 3.14159265);
        vTint = aSeed.y;

        vec3 localP = vec3(uCenter.x, uGroundY, uCenter.y);

        if (uSparkMode < 0.5) {
          // Act I: tangential spray right off the moving laser focal tip
          float headAng = uProgress * TAU;
          vec2 radDir = vec2(cos(headAng), sin(headAng));
          vec2 tanDir = vec2(-radDir.y, radDir.x);
          float spreadRad = (aSeed.y - 0.5) * 0.55;
          float speedTan = -(0.35 + aSeed.z * 0.85);
          vec2 offsetXZ = radDir * (uRadius + spreadRad * age * 0.45)
                        + tanDir * (speedTan * age * 0.65);
          float liftY = age * (0.14 + aSeed.w * 0.34) - age * age * 0.26;
          localP = vec3(uCenter.x + offsetXZ.x, uGroundY + max(0.0, liftY), uCenter.y - offsetXZ.y);
        } else if (uSparkMode < 1.5) {
          // Act II: magnetic inward pull converging onto the contracting ring
          float ang = aSeed.x * TAU + uTime * 0.45 * (aSeed.y - 0.5);
          float rStart = mix(uRadius * 1.45 + 0.12, max(uRadius * 0.85, 0.02), age);
          float liftY = (1.0 - age) * (0.04 + aSeed.z * 0.28);
          localP = vec3(uCenter.x + cos(ang) * rStart, uGroundY + liftY, uCenter.y - sin(ang) * rStart);
        } else {
          // Act IV: luminous ionization embers lifting gracefully off the expanding wave
          float ang = aSeed.x * TAU + sin(uTime * 0.7 + aSeed.y * 12.0) * 0.08;
          float rRing = max(0.02, uRadius - age * 0.16 * aSeed.z);
          float liftY = age * (0.35 + aSeed.w * 1.25);
          float swirl = (aSeed.y - 0.5) * 0.14 * age;
          localP = vec3(
            uCenter.x + cos(ang) * rRing - sin(ang) * swirl,
            uGroundY + liftY,
            uCenter.y - sin(ang) * rRing - cos(ang) * swirl
          );
        }

        vec4 mv = modelViewMatrix * vec4(localP, 1.0);
        gl_Position = projectionMatrix * mv;
        float sz = (1.8 + aSeed.z * 2.8) * (0.5 + 0.5 * vLife) * uPixelRatio * 5.2 / max(2.2, -mv.z);
        gl_PointSize = clamp(sz, 1.2, 7.5 * uPixelRatio);
      }`,
    fragmentShader: /* glsl */`
      uniform float uSparkAlpha;
      varying float vLife;
      varying float vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float core = exp(-d * d * 5.2) * (1.0 - smoothstep(0.65, 1.0, d));
        float a = core * vLife * uSparkAlpha;
        if (a < 0.004) discard;
        vec3 col = mix(vec3(0.45, 0.86, 1.0), vec3(0.96, 0.99, 1.0), vTint * 0.75 + 0.25);
        gl_FragColor = vec4(col * a * 4.2, 1.0);
      }`,
  });
  const laserSparks = new THREE.Points(sparkGeo, sparkMat);
  laserSparks.name = 'Island reveal laser sparks';
  laserSparks.frustumCulled = false;
  laserSparks.renderOrder = 10002;
  laserSparks.userData.noOutline = true;
  laserSparks.raycast = () => {};
  laserSparks.onBeforeRender = (renderer) => {
    sparkMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  };

  // Mount laser rig onto world so it floats seamlessly with the diorama
  const rig = new THREE.Group();
  rig.name = 'Island reveal laser rig';
  rig.add(mesh, laserBeam, laserSparks);
  world.add(rig);

  /* ------------------------------------------- 5. 5-Act Timeline Controller */
  // Total active intro duration: 7.00s (unhurried, dramatic, precision luxury)
  const T_ETCH = 2.05;        // Act I:   0.00 -> 2.05s (perimeter laser etching)
  const T_LOCK = 2.28;        // Act IIa: 2.05 -> 2.28s (closure seam flash & resonant hold)
  const T_IMPLODE = 3.62;     // Act IIb: 2.28 -> 3.62s (accelerating magnetic implosion)
  const T_SINGULAR = 3.92;    // Act III: 3.62 -> 3.92s (optical singularity flare)
  const T_EXPAND = 7.00;      // Act IV:  3.92 -> 7.00s (3.08s majestic radial materialization)
  const T_SETTLE = 8.10;      // Act V:   7.00 -> 8.10s (post-completion lock-in echo & calm-down)

  let started = null;
  let active = false;
  let settling = false;

  return {
    mesh,
    radius,
    start(time, skip = false) {
      started = time;
      active = !skip;
      settling = false;
      uniforms.uTime.value = time;
      uniforms.uReveal.value = skip ? 999 : 0;
      uniforms.uRadius.value = radius;
      uniforms.uPrevRadius.value = radius;
      uniforms.uProgress.value = skip ? 1 : 0;
      uniforms.uAtmosphere.value = skip ? 1 : 0;
      uniforms.uCutStrength.value = 0;
      uniforms.uPhase.value = skip ? 4 : 0;
      uniforms.uPhaseT.value = skip ? 1 : 0;
      uniforms.uClosureFlash.value = 0;
      uniforms.uSingularity.value = 0;
      uniforms.uSettleEcho.value = 0;
      uniforms.uSettleT.value = skip ? 1 : 0;
      uniforms.uBeamAlpha.value = 0;
      uniforms.uSparkAlpha.value = 0;
      material.depthTest = skip;
      mesh.renderOrder = skip ? 0 : 10000;
      beamMat.depthTest = skip;
      laserBeam.visible = !skip;
      laserSparks.visible = !skip;
      sparkMat.depthTest = skip;
    },
    tick(time) {
      uniforms.uTime.value = time;
      world.updateWorldMatrix(true, false);
      uniforms.uInverse.value.copy(world.matrixWorld).invert();

      if (!active) {
        // Post-intro silky in-place rim calm-down (seamless continuation of Act IV, no sudden pop!)
        if (settling && started !== null) {
          const s = Math.min(1, Math.max(0, (time - started - T_EXPAND) / (T_SETTLE - T_EXPAND)));
          uniforms.uSettleEcho.value = 0.42 * Math.pow(1 - s, 1.8);
          uniforms.uSettleT.value = THREE.MathUtils.lerp(0.45, 1.0, THREE.MathUtils.smoothstep(s, 0.0, 1.0));
          uniforms.uSparkAlpha.value = (1 - THREE.MathUtils.smoothstep(s, 0.0, 0.45)) * 0.25;
          // Continue expanding the reveal clip smoothly past outer weather particles before unlocking to 999
          uniforms.uReveal.value = radius + 0.65 + THREE.MathUtils.smoothstep(s, 0.0, 1.0) * 4.5;
          if (s >= 1) {
            settling = false;
            uniforms.uReveal.value = 999;
            uniforms.uSettleEcho.value = 0;
            uniforms.uSettleT.value = 1;
            uniforms.uSparkAlpha.value = 0;
            laserSparks.visible = false;
          }
        }
        return false;
      }

      const t = Math.max(0, time - started);

      if (t < T_ETCH) {
        // ---- Act I: Precision Laser Perimeter Etching ----
        const p = t / T_ETCH;
        // Smooth S-curve with gentle launch & graceful landing at 360deg closure
        const eased = p < 0.5
          ? 2 * p * p
          : 1 - Math.pow(-2 * p + 2, 2) / 2;
        uniforms.uPhase.value = 0;
        uniforms.uPhaseT.value = p;
        uniforms.uProgress.value = eased;
        uniforms.uRadius.value = radius;
        uniforms.uPrevRadius.value = radius;
        uniforms.uCutStrength.value = 0;
        uniforms.uClosureFlash.value = 0;
        uniforms.uSingularity.value = 0;
        uniforms.uSettleEcho.value = 0;
        uniforms.uSettleT.value = 0;

        // Track moving focal head for descending optical laser beam
        const ang = eased * Math.PI * 2;
        // Note: PlaneGeometry rotated -PI/2 around X maps local (x, y) -> world (x, 0, -y)
        uniforms.uBeamPos.value.set(
          c.x + Math.cos(ang) * radius,
          groundY,
          c.z - Math.sin(ang) * radius,
        );
        uniforms.uBeamAlpha.value = THREE.MathUtils.smoothstep(p, 0.0, 0.06) * 0.92;
        uniforms.uBeamRadius.value = 0.011;
        laserBeam.visible = true;

        uniforms.uSparkMode.value = 0;
        uniforms.uSparkAlpha.value = THREE.MathUtils.smoothstep(p, 0.03, 0.12) * (1 - THREE.MathUtils.smoothstep(p, 0.94, 1.0)) * 0.95;
        sparkMat.depthTest = false;
        laserSparks.visible = true;
      } else if (t < T_LOCK) {
        // ---- Act IIa: Loop Closure Seam Glint & Natural Vertical Beam Fade-Out ----
        const p = (t - T_ETCH) / (T_LOCK - T_ETCH);
        uniforms.uPhase.value = 1;
        uniforms.uPhaseT.value = 0;
        uniforms.uProgress.value = 1;
        uniforms.uRadius.value = radius;
        uniforms.uPrevRadius.value = radius;
        uniforms.uClosureFlash.value = Math.sin(p * Math.PI);
        uniforms.uSingularity.value = 0;
        // Keep vertical beam right at the perimeter closure point and fade it out naturally (never jump to center!)
        uniforms.uBeamPos.value.set(c.x + radius, groundY, c.z);
        const beamFade = Math.pow(1 - THREE.MathUtils.smoothstep(p, 0.0, 1.0), 1.5);
        uniforms.uBeamAlpha.value = 0.92 * beamFade;
        uniforms.uBeamRadius.value = THREE.MathUtils.lerp(0.011, 0.004, p);
        laserBeam.visible = beamFade > 0.005;
        uniforms.uSparkMode.value = 1;
        uniforms.uSparkAlpha.value = 0.55;
      } else if (t < T_IMPLODE) {
        // ---- Act IIb: Accelerating Magnetic Compression Implosion ----
        const p = (t - T_LOCK) / (T_IMPLODE - T_LOCK);
        const shrink = 1 - Math.pow(p, 3.6);
        const echoShrink = 1 - Math.pow(Math.max(0, p - 0.11) / 0.89, 2.8);
        uniforms.uPhase.value = 1;
        uniforms.uPhaseT.value = p;
        uniforms.uProgress.value = 1;
        uniforms.uRadius.value = radius * Math.max(0, shrink);
        uniforms.uPrevRadius.value = radius * Math.max(0, echoShrink);
        uniforms.uClosureFlash.value = Math.max(0, 1 - p * 4.5) * 0.45;
        uniforms.uSingularity.value = THREE.MathUtils.smoothstep(p, 0.82, 1.0) * 0.75;

        // Vertical beam stays extinguished after perimeter etching completes
        uniforms.uBeamAlpha.value = 0;
        laserBeam.visible = false;

        uniforms.uSparkMode.value = 1;
        uniforms.uSparkAlpha.value = 0.72 * (1 - THREE.MathUtils.smoothstep(p, 0.88, 1.0));
        laserSparks.visible = true;
      } else if (t < T_SINGULAR) {
        // ---- Act III: Center Optical Singularity Flash ----
        const p = (t - T_IMPLODE) / (T_SINGULAR - T_IMPLODE);
        const pulse = Math.sin(p * Math.PI * 0.85 + 0.25);
        uniforms.uPhase.value = 2;
        uniforms.uPhaseT.value = p;
        uniforms.uRadius.value = 0.001;
        uniforms.uPrevRadius.value = 0.001;
        uniforms.uClosureFlash.value = 0;
        uniforms.uSingularity.value = 0.65 + 0.55 * pulse;

        uniforms.uBeamAlpha.value = 0;
        laserBeam.visible = false;
        uniforms.uSparkAlpha.value = 0.35 * p;
      } else {
        // ---- Act IV: Unhurried Volumetric Laser Materialization Sweep ----
        material.depthTest = true;
        mesh.renderOrder = 0;
        beamMat.depthTest = true;
        sparkMat.depthTest = true;
        laserSparks.renderOrder = 8;

        const k = Math.min(1, (t - T_SINGULAR) / (T_EXPAND - T_SINGULAR));
        // Smooth ease-out glide into the perimeter rim with seamless continuous settle
        const s = 1 - Math.pow(1 - k, 2.65);
        uniforms.uPhase.value = 3;
        uniforms.uPhaseT.value = k;
        uniforms.uRadius.value = radius * Math.max(0, s);
        uniforms.uPrevRadius.value = uniforms.uRadius.value;
        // Lead uReveal smoothly past the inset asphalt rim so outer cliff/curb/snow edges materialize
        // continuously with the sweeping wave instead of popping in at k = 1.
        const rimLead = THREE.MathUtils.smoothstep(k, 0.62, 1.0) * 0.65;
        uniforms.uReveal.value = uniforms.uRadius.value + rimLead;
        uniforms.uCutStrength.value = (1 - THREE.MathUtils.smoothstep(k, 0.72, 1.0)) * THREE.MathUtils.smoothstep(k, 0.0, 0.05);
        uniforms.uAtmosphere.value = THREE.MathUtils.smoothstep(s, 0.0, 0.90);
        // Smoothly pre-blend the in-place rim settle breath & orbiting nodes before k = 1 (zero jump!)
        uniforms.uSettleEcho.value = THREE.MathUtils.smoothstep(k, 0.84, 1.0) * 0.42;
        uniforms.uSettleT.value = THREE.MathUtils.smoothstep(k, 0.86, 1.0) * 0.45;
        // Cleanly dissolve singularity flare as the radial wave takes over
        uniforms.uSingularity.value = Math.max(0, 1 - k * 9.5);
        uniforms.uBeamAlpha.value = 0;
        laserBeam.visible = false;

        // Rising luminous optical embers along the sweeping perimeter wave
        uniforms.uSparkMode.value = 2;
        uniforms.uSparkAlpha.value = THREE.MathUtils.smoothstep(k, 0.02, 0.14) * (1 - THREE.MathUtils.smoothstep(k, 0.76, 1.0)) * 0.92;
        laserSparks.visible = true;

        if (k >= 1) {
          active = false;
          settling = true;
          uniforms.uPhase.value = 4;
          uniforms.uPhaseT.value = 1;
          uniforms.uReveal.value = radius + 0.65;
          uniforms.uRadius.value = radius;
          uniforms.uCutStrength.value = 0;
          uniforms.uSingularity.value = 0;
          uniforms.uSettleEcho.value = 0.42;
          uniforms.uSettleT.value = 0.45;
          uniforms.uBeamAlpha.value = 0;
          laserBeam.visible = false;
          material.depthTest = true;
          mesh.renderOrder = 0;
        }
      }

      return active;
    },
  };
}
