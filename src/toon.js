/**
 * toon.js — Blender's material semantics, rebuilt in GLSL.
 *
 * The .blend builds its look out of three different tricks, and each one has
 * to be reproduced on its own terms.  The runtime reads which is which from
 * src/materials.json, which the exporter writes straight out of the node
 * graphs.
 *
 *  1. CEL BANDS  (Enamel - oxblood cherry, Enamel - burgundy trim)
 *
 *         Diffuse BSDF (0.7 grey)
 *           -> Shader to RGB
 *           -> ColorRamp (CONSTANT)
 *           -> Emission
 *         mixed 0.28 / 0.72 with a plain Principled BSDF
 *
 *     The ramp reads the *lit* surface, not the light direction.  A surface
 *     in shadow therefore lands on the ramp's darkest stop — a fixed colour —
 *     instead of fading towards black.  That is the whole reason the machine
 *     keeps its red alive at night, and it is what the previous build lost by
 *     folding the ramp into N·L.
 *
 *     Shader-to-RGB cannot be ported literally, but it does not have to be:
 *     the ramp's input is the luminance of the diffuse result, and the
 *     diffuse result is albedo/pi * irradiance.  three hands us that same
 *     number as totalDiffuse, so the ramp sees exactly what Blender's ramp
 *     saw.
 *
 *  2. NOISE SURFACES  (Concrete, Wet asphalt, PoleConcrete, Stratified rock)
 *
 *         Noise Texture -> ColorRamp -> Base Color
 *         Noise Texture -> Bump -> Normal
 *
 *     These are ordinary Principled surfaces.  Only their colour and their
 *     grain come from a texture.  The noise is evaluated in *generated*
 *     coordinates, i.e. normalised to each object's bounding box, so the
 *     web carries that coordinate in a per-vertex attribute.
 *
 *  3. INK  (Anime contour ink)
 *
 *     A plain Principled in near-black with backface culling, drawn as the
 *     inverted hull the user modelled in Blender.
 */
import * as THREE from 'three';

/* ------------------------------------------------------------------ GLSL */

/** hash + value noise, the workhorse behind Blender's Noise Texture */
const NOISE_GLSL = /* glsl */`
float procHash( vec3 p ) {
	p = fract( p * 0.3183099 + vec3( 0.71, 0.113, 0.419 ) );
	p *= 17.0;
	return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) );
}

float procValueNoise( vec3 x ) {
	vec3 i = floor( x );
	vec3 f = fract( x );
	f = f * f * ( 3.0 - 2.0 * f );
	float n000 = procHash( i );
	float n100 = procHash( i + vec3( 1.0, 0.0, 0.0 ) );
	float n010 = procHash( i + vec3( 0.0, 1.0, 0.0 ) );
	float n110 = procHash( i + vec3( 1.0, 1.0, 0.0 ) );
	float n001 = procHash( i + vec3( 0.0, 0.0, 1.0 ) );
	float n101 = procHash( i + vec3( 1.0, 0.0, 1.0 ) );
	float n011 = procHash( i + vec3( 0.0, 1.0, 1.0 ) );
	float n111 = procHash( i + vec3( 1.0, 1.0, 1.0 ) );
	return mix(
		mix( mix( n000, n100, f.x ), mix( n010, n110, f.x ), f.y ),
		mix( mix( n001, n101, f.x ), mix( n011, n111, f.x ), f.y ),
		f.z );
}

/* Blender's fBm: octaves = detail + 1, frequency doubling, amplitude halving */
float procFbm( vec3 p, float detail ) {
	float sum = 0.0;
	float amp = 0.5;
	float norm = 0.0;
	for ( int o = 0; o < 4; o++ ) {
		if ( float( o ) >= detail + 1.0 ) break;
		sum += amp * procValueNoise( p );
		norm += amp;
		amp *= 0.5;
		p *= 2.0;
	}
	return sum / max( norm, 1e-4 );
}
`;

/** three's own bump maths, under a name that cannot clash */
const BUMP_GLSL = /* glsl */`
vec3 procPerturbNormal( vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDirection ) {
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

/** the uniforms the injected code reads */
const UNIFORM_GLSL = /* glsl */`
uniform float uProcScale;
uniform float uProcDetail;
uniform float uProcBump;
uniform vec3  uProcC0;
uniform vec3  uProcC1;
uniform vec2  uProcPos;
uniform float uProcHasRamp;

uniform vec3  uCelC0;
uniform vec3  uCelC1;
uniform vec3  uCelC2;
uniform vec3  uCelC3;
uniform vec3  uCelPos;
uniform vec3  uCelProbe;
uniform float uCelBlend;

uniform vec3  uSoftC0;
uniform vec3  uSoftC1;
uniform float uSoftMix;
uniform float uSoftGain;
`;

/**
 * The world projection, in GLSL.
 *
 * The .blend does not texture the island in UV space: it turns the *world*
 * position into texture coordinates, so the ground's grain is anchored to
 * the scene and no seam ever shows.  A glTF cannot say that, so the
 * projection is measured in Blender and rebuilt here.
 *
 * Everything below happens in Blender's axes — the web's world position is
 * turned back into Blender's on the way in, because that is the space the
 * numbers in materials.json were measured in.
 */
const WORLDMAP_GLSL = /* glsl */`
varying vec3 vProcWorld;
varying vec3 vProcWorldN;

uniform float uProcPlanes;
uniform vec4  uProcU[3];      // axis, scale, mul, add
uniform vec4  uProcV[3];
uniform vec2  uProcFrac[3];   // fract on u / on v
uniform vec3  uProcWIdx;      // the normal axis that weights each plane
uniform float uProcWPower;
uniform float uProcTint;
uniform vec4 uProcColorize; // RGB tint of luminance, alpha is recolor amount

float procPick( vec3 v, float a ) {
	return a < 0.5 ? v.x : ( a < 1.5 ? v.y : v.z );
}

float procUVAxis( vec3 p, vec4 spec, float useFract ) {
	float c = procPick( p, spec.x );
	float v = c * spec.y;
	if ( useFract > 0.5 ) v = fract( v );
	return v * spec.z + spec.w;
}

vec2 procUV( vec3 p, float i ) {
	vec4 su = uProcU[0];
	vec4 sv = uProcV[0];
	vec2 fr = uProcFrac[0];
	if ( i > 1.5 ) {
		su = uProcU[2]; sv = uProcV[2]; fr = uProcFrac[2];
	} else if ( i > 0.5 ) {
		su = uProcU[1]; sv = uProcV[1]; fr = uProcFrac[1];
	}
	return vec2(
		procUVAxis( p, su, fr.x ),
		procUVAxis( p, sv, fr.y ) );
}
`;

/** the sampling itself, spliced in where three would read the map */
const WORLDMAP_BODY = /* glsl */`
#ifdef USE_MAP
	vec3 procBP = vec3( vProcWorld.x, -vProcWorld.z, vProcWorld.y );
	vec3 procBN = vec3( vProcWorldN.x, -vProcWorldN.z, vProcWorldN.y );
	vec2 procUVv = procUV( procBP, 0.0 );
	vec4 procTex = vec4( 0.0 );
	if ( uProcPlanes < 1.5 ) {
		procTex = texture2D( map, procUVv );
	} else {
		vec3 procW = vec3(
			pow( abs( procBN.x ), uProcWPower ),
			pow( abs( procBN.y ), uProcWPower ),
			pow( abs( procBN.z ), uProcWPower ) );
		procW /= max( procW.x + procW.y + procW.z, 1e-4 );
		procTex.rgb =
			procPick( procW, uProcWIdx.x ) * texture2D( map, procUV( procBP, 0.0 ) ).rgb +
			procPick( procW, uProcWIdx.y ) * texture2D( map, procUV( procBP, 1.0 ) ).rgb +
			procPick( procW, uProcWIdx.z ) * texture2D( map, procUV( procBP, 2.0 ) ).rgb;
		procTex.a = 1.0;
	}
	// Keep the original height signal; recoloring must not flatten the rock relief.
	procHeight = procTex.r;
	float procLuma = dot( procTex.rgb, vec3(0.2126, 0.7152, 0.0722) );
	procTex.rgb = mix( procTex.rgb, procLuma * uProcColorize.rgb, uProcColorize.a );
	diffuseColor *= vec4( procTex.rgb * uProcTint, procTex.a );
#endif
`;

/** where three computes the final surface colour */
const OUTGOING_ANCHOR = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';

/* ---------------------------------------------------------- cel bands ---- */

const CEL_BODY = /* glsl */`
	// the Diffuse BSDF's own contribution: probe * irradiance / PI
	vec3 procAlbedo = max( diffuseColor.rgb * ( 1.0 - metalnessFactor ), vec3( 1e-4 ) );
	vec3 procIrr = totalDiffuse / procAlbedo;
	float celFac = dot( uCelProbe * procIrr, vec3( 0.2126, 0.7152, 0.0722 ) );

	// CONSTANT interpolation, softened by a pixel so the band edge does not
	// crawl the way a hard step does
	float celAA = max( fwidth( celFac ), 1e-5 ) * 0.75;
	vec3 celCol = uCelC0;
	celCol = mix( celCol, uCelC1, smoothstep( uCelPos.x - celAA, uCelPos.x + celAA, celFac ) );
	celCol = mix( celCol, uCelC2, smoothstep( uCelPos.y - celAA, uCelPos.y + celAA, celFac ) );
	celCol = mix( celCol, uCelC3, smoothstep( uCelPos.z - celAA, uCelPos.z + celAA, celFac ) );

	// the Mix Shader: 0.28 cel + 0.72 physical
	outgoingLight = mix( celCol, outgoingLight, uCelBlend );
`;

/* ------------------------------------------------------- noise surface --- */

const NOISE_COLOR_BODY = /* glsl */`
	{
		// Blender's TAA averages the noise away once it falls below a pixel.
		// A browser has no such pass, so the same fade is applied by hand:
		// when the noise is finer than the pixel it resolves to its mean.
		vec3 procP = vProcCoord * uProcScale;
		float procFreq = max( fwidth( procP.x ), max( fwidth( procP.y ), fwidth( procP.z ) ) );
		float procFade = 1.0 - smoothstep( 0.10, 0.32, procFreq );
		float procH = mix( 0.5, procFbm( procP, uProcDetail ), procFade );
		if ( uProcHasRamp > 0.5 ) {
			float procW = clamp( ( procH - uProcPos.x ) / max( uProcPos.y - uProcPos.x, 1e-5 ), 0.0, 1.0 );
			diffuseColor.rgb = mix( uProcC0, uProcC1, procW );
		}
		procHeight = procH;
		procFadeV = procFade;
	}
`;

const NOISE_BUMP_BODY = /* glsl */`
	{
		// Blender's Bump node: the height field is scaled by Distance, the
		// perturbation is scaled by Strength.
		vec2 procD = vec2( dFdx( procHeight ), dFdy( procHeight ) ) * uProcBump;
		normal = procPerturbNormal( - vViewPosition, normal, procD, faceDirection );
	}
`;

/** the bump of a world-projected surface: the picture itself is the height */
const WORLDMAP_BUMP_BODY = /* glsl */`
#ifdef USE_MAP
	{
		vec2 procD = vec2( dFdx( procHeight ), dFdy( procHeight ) ) * uProcBump;
		normal = procPerturbNormal( - vViewPosition, normal, procD, faceDirection );
	}
#endif
`;

/* --------------------------------------------------------- soft cel ------ */

const SOFT_BODY = /* glsl */`
	{
		vec3 softAlbedo = max( diffuseColor.rgb * ( 1.0 - metalnessFactor ), vec3( 1e-4 ) );
		vec3 softIrr = totalDiffuse / softAlbedo;
		float softFac = clamp( dot( softIrr, vec3( 0.2126, 0.7152, 0.0722 ) ) * uSoftGain, 0.0, 1.0 );
		vec3 softShade = mix( uSoftC0, uSoftC1, smoothstep( 0.30, 0.70, softFac ) );
		outgoingLight = outgoingLight * mix( vec3( 1.0 ), softShade, uSoftMix );
	}
`;

/* ======================================================================== */

/**
 * Apply a Blender material description to a three material.
 *
 * @param {THREE.Material} material
 * @param {object} spec
 *   cel   — { stops, blend, probe } as written by the exporter
 *   noise — { scale, detail, ramp, bump, bumpDistance }
 */
export function applyBlenderMaterial(material, spec = {}) {
  const cel = spec.cel || null;
  const noise = spec.noise || null;
  const world = spec.worldMap || null;
  if (!cel && !noise && !world) return material;

  const uniforms = {
    uProcScale: { value: noise ? noise.scale : 1 },
    uProcDetail: { value: noise ? noise.detail : 2 },
    uProcBump: { value: 0 },
    uProcC0: { value: new THREE.Color(0, 0, 0) },
    uProcC1: { value: new THREE.Color(0, 0, 0) },
    uProcPos: { value: new THREE.Vector2(0, 1) },
    uProcHasRamp: { value: 0 },
    uCelC0: { value: new THREE.Color(0, 0, 0) },
    uCelC1: { value: new THREE.Color(0, 0, 0) },
    uCelC2: { value: new THREE.Color(0, 0, 0) },
    uCelC3: { value: new THREE.Color(0, 0, 0) },
    uCelPos: { value: new THREE.Vector3(0, 0, 0) },
    uCelProbe: { value: new THREE.Vector3(0.7, 0.7, 0.7) },
    uCelBlend: { value: 0.72 },
    uSoftC0: { value: new THREE.Color(0.55, 0.55, 0.62) },
    uSoftC1: { value: new THREE.Color(1, 1, 1) },
    uSoftMix: { value: 0 },
    uSoftGain: { value: 1 },
  };

  if (world) {
    const AXIS = { X: 0, Y: 1, Z: 2 };
    const planes = world.planes || [];
    const u = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    const v = [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()];
    const fr = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
    const wIdx = new THREE.Vector3();
    for (let i = 0; i < Math.min(3, planes.length); i++) {
      const p = planes[i];
      u[i].set(AXIS[p.u.axis] ?? 0, p.u.scale, p.u.mul, p.u.add);
      v[i].set(AXIS[p.v.axis] ?? 1, p.v.scale, p.v.mul, p.v.add);
      fr[i].set(p.u.fract ? 1 : 0, p.v.fract ? 1 : 0);
      wIdx.setComponent(i, AXIS[p.weight?.axis] ?? 0);
    }
    uniforms.uProcPlanes = { value: world.type === 'triplanar' ? 3 : 1 };
    uniforms.uProcU = { value: u };
    uniforms.uProcV = { value: v };
    uniforms.uProcFrac = { value: fr };
    uniforms.uProcWIdx = { value: wIdx };
    uniforms.uProcWPower = { value: planes[0]?.weight?.power || 4.0 };
    uniforms.uProcTint = { value: world.tint ?? 1 };
    const colorize = world.colorize;
    uniforms.uProcColorize = { value: new THREE.Vector4(
      ...(colorize?.rgb ?? [1, 1, 1]), colorize?.amount ?? 0,
    ) };
    uniforms.uProcBump = { value: (world.bump?.distance ?? 0) * (world.bump?.strength ?? 0) };
  }

  if (cel) {
    const s = cel.stops;
    const c = (i) => new THREE.Color(s[Math.min(i, s.length - 1)][1][0], s[Math.min(i, s.length - 1)][1][1], s[Math.min(i, s.length - 1)][1][2]);
    uniforms.uCelC0.value = c(0);
    uniforms.uCelC1.value = c(1);
    uniforms.uCelC2.value = c(2);
    uniforms.uCelC3.value = c(3);
    uniforms.uCelPos.value.set(s[1]?.[0] ?? 0.25, s[2]?.[0] ?? 0.5, s[3]?.[0] ?? 0.8);
    if (cel.probe) uniforms.uCelProbe.value.set(cel.probe[0], cel.probe[1], cel.probe[2]);
    uniforms.uCelBlend.value = cel.blend ?? 0.72;

    // `?cel=off` drops the bands and leaves the plain physical surface, `?cel=full`
    // leaves nothing but the bands.  Both are here because the difference
    // between "the lamp is too weak" and "the ramp lands on the wrong band"
    // is invisible until one of them is taken away.
    // NOTE: mix(a, b, 0) is a and mix(a, b, 1) is b, so "no bands" is a
    // blend of 1, not of 0.
    const mode = new URLSearchParams(location.search).get('cel');
    if (mode === 'off') uniforms.uCelBlend.value = 1;
    if (mode === 'full') uniforms.uCelBlend.value = 0;
    const gain = Number(new URLSearchParams(location.search).get('celgain') ?? 1);
    if (Number.isFinite(gain) && gain !== 1) {
      uniforms.uCelProbe.value.multiplyScalar(gain);
    }
  }

  if (noise) {
    if (noise.ramp) {
      const s = noise.ramp.stops;
      uniforms.uProcHasRamp.value = 1;
      uniforms.uProcC0.value.setRGB(s[0][1][0], s[0][1][1], s[0][1][2]);
      uniforms.uProcC1.value.setRGB(s[s.length - 1][1][0], s[s.length - 1][1][1], s[s.length - 1][1][2]);
      uniforms.uProcPos.value.set(s[0][0], s[s.length - 1][0]);
    }
    if (noise.bump && !world) {
      // Blender's Bump node scales the height field by Distance and the
      // perturbation by Strength.  The noise already carries its own spatial
      // frequency, so the screen-space derivative is a world-space slope.
      uniforms.uProcBump.value = (noise.bumpDistance ?? 0.01) * noise.bump;
    }
  }

  const key = `blender-mat-${cel ? 'cel' : ''}${noise ? 'noise' : ''}${world ? 'world' : ''}-v2`;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    let head = UNIFORM_GLSL;
    if (world) head += WORLDMAP_GLSL;
    if (noise) {
      // three's fragment prefix has no `attribute` alias, and a varying is
      // read-only there — so the fragment only declares the varying it reads
      // and keeps the sampled height in a plain global.
      head += '\nvarying vec3 vProcCoord;';
    }
    if (noise || world) head += '\nfloat procHeight;\nfloat procFadeV;';
    shader.fragmentShader = head + '\n' + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\n' + NOISE_GLSL + BUMP_GLSL,
    );

    if (noise) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aProcCoord;\nvarying vec3 vProcCoord;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvProcCoord = aProcCoord;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n' + NOISE_COLOR_BODY)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + NOISE_BUMP_BODY);
    }

    if (world) {
      /* Freeze the authored world projection in rest-space. Recomputing it
         from modelMatrix each frame makes rock grain slide during island idle. */
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aProcCoord;\nattribute vec3 aProcNormal;\nvarying vec3 vProcWorld;\nvarying vec3 vProcWorldN;')
        .replace('#include <begin_vertex>',
          '#include <begin_vertex>\n\tvProcWorld = aProcCoord;\n\tvProcWorldN = aProcNormal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_fragment>', WORLDMAP_BODY)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + WORLDMAP_BUMP_BODY);
    }

    if (cel) {
      shader.fragmentShader = shader.fragmentShader.replace(
        OUTGOING_ANCHOR,
        `${OUTGOING_ANCHOR}\n${CEL_BODY}`,
      );
    }
  };
  material.customProgramCacheKey = () => key;
  material.userData.blenderSpec = spec;
  material.needsUpdate = true;
  return material;
}

/* ---------------------------------------------------------- soft cel ----- */

/**
 * A gentle cel for the few surfaces the web builds itself (the 100-yen coin,
 * the printed work labels).  Unlike the Blender cel this one keeps the
 * surface's own colour and only bands the light, so a sticker reads as
 * printed paper rather than as a flat swatch.
 */
export function softToonMaterial(params = {}) {
  const { cel = 0.4, gain = 1, ...rest } = params;
  const m = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
    ...rest,
  });
  if (cel > 0) {
    const uniforms = {
      uSoftC0: { value: new THREE.Color(0.52, 0.52, 0.60) },
      uSoftC1: { value: new THREE.Color(1, 1, 1) },
      uSoftMix: { value: cel },
      uSoftGain: { value: gain },
    };
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = `
uniform vec3 uSoftC0;
uniform vec3 uSoftC1;
uniform float uSoftMix;
uniform float uSoftGain;
` + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        OUTGOING_ANCHOR,
        `${OUTGOING_ANCHOR}\n${SOFT_BODY}`,
      );
    };
    m.customProgramCacheKey = () => 'soft-cel-v1';
  }
  return m;
}

/* ------------------------------------------------------ generated coords -- */

/**
 * Blender's Noise Texture runs in the *object* coordinate — the position in
 * metres, not a position normalised to the object's bounding box.  The two
 * look identical on a small object and completely different on a big one:
 * the island is four and a half metres across, so a noise scaled to 100
 * cycles per *bounding box* is four centimetres of gravel, while the same
 * noise scaled to 100 cycles per *metre* is one centimetre — which is smaller
 * than a pixel, exactly as the .blend's render shows it.
 *
 * So this writes the position in metres into the mesh, and the shader
 * reproduces the .blend's grain at the .blend's scale.
 */
export function addGeneratedCoords(mesh) {
  const geo = mesh.geometry;
  if (!geo || !geo.getAttribute) return;
  if (geo.getAttribute('aProcCoord') && geo.getAttribute('aProcNormal')) return;
  const pos = geo.getAttribute('position');
  if (!pos) return;
  mesh.updateWorldMatrix(true, false);
  const out = new Float32Array(pos.count * 3);
  const normals=new Float32Array(pos.count*3),srcNormal=geo.getAttribute('normal');
  const normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(mesh.matrixWorld);
    out[i * 3 + 0] = v.x;
    out[i * 3 + 1] = v.y;
    out[i * 3 + 2] = v.z;
    if(srcNormal)v.fromBufferAttribute(srcNormal,i).applyNormalMatrix(normalMatrix);else v.set(0,1,0);
    v.toArray(normals,i*3);
  }
  geo.setAttribute('aProcCoord', new THREE.BufferAttribute(out, 3));
  geo.setAttribute('aProcNormal',new THREE.BufferAttribute(normals,3));
}
