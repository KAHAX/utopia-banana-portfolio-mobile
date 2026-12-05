/**
 * haze.js — the night air.
 *
 * The .blend has a Principled Volume cube (10 x 10 x 9) called "Local night
 * haze": density 0.026, a lavender tint, lit by the same seven lamps.  It is
 * what turns a flat dark world into a night: a blue glow off the moon light
 * in the upper right, a warm bloom around the lamp, a mauve veil off the
 * front lamp, and the beam of the lamp itself hanging in the air.
 *
 * three has no volumetrics, so the volume is rebuilt from the same three
 * pieces the .blend's volume actually shows:
 *
 *   1. a glow dome — an inward-facing sphere that adds, for every view
 *      direction, the light the haze would scatter from each lamp
 *   2. the lamp's beam — a soft cone of light hanging under the shade
 *   3. a distance fog that puts the same veil in front of the diorama
 *
 * The parameters come from the .blend: the volume's density and colour, and
 * each lamp's own colour and position.
 */
import * as THREE from 'three';

/** the volume cube as the .blend has it */
export const HAZE = {
  color: [0.60, 0.55, 0.65],
  density: 0.026,
  anisotropy: 0.25,
};

/**
 * Each lamp, as the haze sees it.
 *
 *   gain  — how strongly the lamp lights the haze (relative)
 *   width — the angular size of the glow, in radians
 */
const HALO = [
  { name: 'front', pos: [-3, 4, 4], color: [0.49, 0.52, 1.0], power: 85, width: 0.34, gain: 0.010 },
  { name: 'moon', pos: [2.6, 4.0, -1.8], color: [0.26, 0.36, 1.0], power: 135, width: 0.15, gain: 8.6 },
  { name: 'rock', pos: [-3, -0.6, 4], color: [0.34, 0.32, 0.65], power: 85, width: 0.48, gain: 0.18 },
  { name: 'shelf', pos: [-0.33, 1.75, 0.51], color: [0.56, 0.82, 1.0], power: 4, width: 0.16, gain: 0.30 },
  { name: 'spill', pos: [-0.33, 1.58, 0.64], color: [0.28, 0.70, 1.0], power: 28, width: 0.22, gain: 0.50 },
  { name: 'warm', pos: [-2, 2.6, -0.5], color: [1.0, 0.33, 0.21], power: 45, width: 0.34, gain: 0.34 },
];

/** how bright the haze itself is — tuned against the .blend's render */
const HAZE_GAIN = Number(new URLSearchParams(location.search).get('haze') ?? 0.021);

/* ------------------------------------------------------------- glow dome -- */

const DOME_VERT = /* glsl */`
varying vec3 vWorldDir;
void main() {
	vec4 world = modelMatrix * vec4( position, 1.0 );
	vWorldDir = world.xyz - cameraPosition;
	gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const DOME_FRAG = /* glsl */`
uniform vec3  uHaloPos[ ${HALO.length} ];
uniform vec3  uHaloColor[ ${HALO.length} ];
uniform float uHaloWidth[ ${HALO.length} ];
uniform float uHaloGain[ ${HALO.length} ];
uniform vec3  uHazeColor;
uniform float uHazeGain;
varying vec3 vWorldDir;

void main() {
	vec3 dir = normalize( vWorldDir );
	vec3 acc = vec3( 0.0 );
	for ( int i = 0; i < ${HALO.length}; i ++ ) {
		vec3 toLight = normalize( uHaloPos[ i ] - cameraPosition );
		float c = clamp( dot( dir, toLight ), - 1.0, 1.0 );
		float a = 1.0 - c;                       // 0 straight at the lamp
		float w = uHaloWidth[ i ];
		float g = 1.0 / pow( 1.0 + ( a * a ) / ( w * w ), 2.0 );
		acc += uHaloColor[ i ] * g * uHaloGain[ i ];
	}
	gl_FragColor = vec4( acc * uHazeColor * uHazeGain, 1.0 );
}
`;

/**
 * The dome that carries the haze.  It is drawn before everything else and
 * never writes depth, so the diorama sits in front of it.
 */
export function buildHazeDome(lampPos, radius = 40) {
  const halo = [...HALO, {
    name: 'lamp',
    pos: lampPos,
    color: [1.0, 0.68, 0.38],
    power: 260,
    width: 0.30,
    gain: 0.60,
  }];
  const geo = new THREE.SphereGeometry(radius, 32, 24);
  const mat = new THREE.ShaderMaterial({
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    uniforms: {
      uHaloPos: { value: halo.map((h) => new THREE.Vector3(...h.pos)) },
      uHaloColor: { value: halo.map((h) => new THREE.Color(...h.color)) },
      uHaloWidth: { value: halo.map((h) => h.width) },
      uHaloGain: { value: halo.map((h) => h.gain) },
      uHazeColor: { value: new THREE.Color(...HAZE.color) },
      uHazeGain: { value: HAZE_GAIN },
    },
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: false,
    side: THREE.BackSide,
    toneMapped: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'haze-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.userData.noOutline = true;
  return mesh;
}

/* ------------------------------------------------------------- lamp glow -- */

const GLOW_VERT = /* glsl */`
varying vec2 vGlowUv;
void main() {
	vGlowUv = uv;
	// a billboard that always faces the eye
	vec4 mv = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );
	mv.xy += ( position.xy ) * 1.0;
	gl_Position = projectionMatrix * mv;
}
`;

const GLOW_FRAG = /* glsl */`
uniform vec3  uGlowColor;
uniform float uGlowStrength;
varying vec2 vGlowUv;

void main() {
	vec2 d = vGlowUv - 0.5;
	float r = length( d ) * 2.0;
	// a wide, soft falloff — light, not a disc
	float halo = pow( max( 1.0 - r, 0.0 ), 2.6 );
	float core = pow( max( 1.0 - r * 2.6, 0.0 ), 2.0 );
	gl_FragColor = vec4( uGlowColor * ( halo * 0.55 + core * 0.45 ) * uGlowStrength, 1.0 );
}
`;

/**
 * The soft halo around a lit bulb.  This is what makes a lamp read as *on*
 * rather than as a white ball: the light spills into the haze around it.
 */
export function buildLampGlow(pos, radius, color, strength) {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: GLOW_VERT,
    fragmentShader: GLOW_FRAG,
    uniforms: {
      uGlowColor: { value: new THREE.Color(...color) },
      uGlowStrength: { value: strength },
    },
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    transparent: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'lamp-glow';
  mesh.position.set(...pos);
  mesh.renderOrder = 9;
  mesh.userData.noOutline = true;
  mesh.userData.billboard = true;
  return mesh;
}

/* ------------------------------------------------------------ soft shaft -- */

/**
 * The glow a lamp throws into the hazy air.
 *
 * This is the one thing three cannot do properly and the .blend does: the
 * scene has a volume, and the volume is what puts a soft mauve veil in the
 * upper left and a warm bloom around the street lamp.  A cone of geometry is
 * the usual stand-in and it always reads as a cone of plastic — the eye finds
 * the silhouette and stops believing it is light.
 *
 * So this is not a cone either.  It is one quad that turns to face the eye,
 * and the glow is *painted into* that quad as an elongated gaussian that is
 * already gone before it reaches any edge.  There is no outline to find, so
 * what is left is light.
 */
const SHAFT_VERT = /* glsl */`
uniform vec3  uOrigin;
uniform vec3  uDir;
uniform float uLength;
uniform float uWidth;
uniform float uStreetLamp;
varying vec2  vUv;
varying float vFade;

void main() {
	vUv = uv;

	// the quad turns around the beam's own axis to face the eye
	vec3 origin = ( modelMatrix * vec4( uOrigin, 1.0 ) ).xyz;
	vec3 axis   = normalize( mat3( modelMatrix ) * uDir );
	vec3 side   = cross( axis, cameraPosition - origin );
	float sl    = length( side );

	// looking straight down the beam there is no width left to show, so the
	// shaft fades out instead of collapsing into a line
	vFade = smoothstep( 0.02, 0.20, sl );
	side  = sl > 1e-4 ? side / sl : vec3( 1.0, 0.0, 0.0 );

	vec3 p = origin + axis * ( uLength * uv.y ) + side * ( ( uv.x - 0.5 ) * uWidth * mix( mix(0.28, 1.0, uv.y), 1.0, uStreetLamp ) );

	gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}
`;

const SHAFT_FRAG = /* glsl */`
uniform vec3  uColor;
uniform float uStrength;
uniform float uStreetLamp;
varying vec2  vUv;
varying float vFade;

void main() {
	// Both profiles are zero at the edge of the quad, and so is their slope,
	// so the quad's own boundary can never be seen.  A gaussian falls off
	// fast enough to read as a soft glow but it is not zero at the edge, and
	// that is what gives a light shaft its hard rim.
	float u = vUv.x * 2.0 - 1.0;
	float across = cos( u * 1.5707963 );
	across *= across;

	// Along the beam the .blend's volume is brightest just under the shade
	// and thins out before it reaches the ground, so that is the profile
	// here: up quickly, away slowly, gone at the far end.
	float v = vUv.y;
	// Rasterized edge UVs can exceed 1 by a float ULP. A negative base
	// to fractional pow is undefined (NaN on desktop NVIDIA); bloom then
	// spreads one bad RGB pixel over a large rectangle. Keep the zero edge.
	float along = smoothstep( 0.0, 0.07, v ) * pow( max( 1.0 - v, 0.0 ), 0.72 );

	  // A broad, feathered cone: near-source scattering fades with distance,
  // rather than keeping a narrow bright stripe all the way down.
  float coneU = u / mix(0.055,1.0,v);
  float radial = exp(-3.8*coneU*coneU) * (1.0-smoothstep(0.65,1.0,abs(coneU)));
  float distanceFade = smoothstep(0.0,0.025,v) * exp(-2.1*v)
                     * (1.0-smoothstep(0.72,1.0,v));
  float a = mix(across*along,radial*distanceFade,uStreetLamp) * uStrength * vFade;

	gl_FragColor = vec4( uColor * a, 1.0 );
}
`;

export function buildSoftShaft(origin, dir, length, width, color, strength, streetLamp = false) {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    uniforms: {
      uOrigin: { value: new THREE.Vector3(...origin) },
      uDir: { value: new THREE.Vector3(...dir).normalize() },
      uLength: { value: length },
      uStreetLamp: { value: streetLamp ? 1 : 0 },
      uWidth: { value: width },
      uColor: { value: new THREE.Color(...color) },
      uStrength: { value: strength },
    },
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    transparent: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'soft-shaft';
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.userData.noOutline = true;
  return mesh;
}
