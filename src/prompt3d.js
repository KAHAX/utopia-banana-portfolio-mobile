/**
 * prompt3d.js — the chalk notes that stand in the diorama.
 *
 * The notes used to be <canvas> elements floating over the picture: always
 * square to the screen, always the same size, never part of the world.  They
 * read as interface that happened to be written by hand.
 *
 * These are the same words, drawn as chalk and hung in the street at an
 * angle.  Each one is a real object in the scene: it leans, it catches the
 * bloom, and it keeps pointing at what it is talking about even while the
 * camera swings away.
 *
 * They keep a steady size on screen — a note you have to lean back to read
 * is no use — but they are anchored to a point in the world, so when the
 * machine turns, the note turns with it.
 */
import * as THREE from 'three';
import { QUALITY } from './mobile-quality.js';

/** the generated chalk art, already keyed to alpha */
const FILES = {
  start: 'prompts/prompt_start_w.png',
  coin: 'prompts/prompt_coin_w.png',
  work: 'prompts/prompt_work_w.png',
  select: 'prompts/prompt_select_w.png',
  switch: 'prompts/prompt_switch_w.png',
  resume: 'prompts/prompt_resume_w.png',
  profile: 'prompts/prompt_profile_w.png',
};

/** how tall each drawing is, in pixels of its own texture */
const ASPECT = {
  start: 512 / 512,
  coin: 512 / 512,
  work: 512 / 512,
  select: 512 / 286,
  switch: 512 / 286,
  resume: 512 / 286,
  profile: 512 / 286,
};

/* the notes are brighter than white on purpose: the bloom pass has a
 * threshold of 0.95, and a chalk stroke that sits exactly at white would
 * never glow at all */
const CHALK = 2.15;

const _anchor = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _pos = new THREE.Vector3();

const clamp = (v, lo, hi) => (v < lo ? lo : (v > hi ? hi : v));

export function createPrompts(renderer) {
  const notes = new Map();
  const dayShadow = {value:0};
  const loader = new THREE.TextureLoader();

  /* The notes live in a scene of their own, and they are drawn after the
   * focus has been applied.  A note is an instruction, not part of the street:
   * if it is blurred with the shopfront behind it, nobody can read it — and
   * the shopfront is exactly what is out of focus when the note is telling
   * you to go somewhere else. */
  const scene = new THREE.Scene();

  let key = null;
  let anchor = new THREE.Vector3();
  let opts = {};
  let want = 0;
  let shown = 0;
  let enabled = true;

  for (const name of Object.keys(FILES)) {
    const tex = loader.load(FILES[name], (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() ?? 1);
      t.needsUpdate = true;
    });
    tex.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      color: new THREE.Color(CHALK, CHALK, CHALK),
      toneMapped: false,
    });

    // A short cool shadow follows the alpha of each chalk stroke on bright sky.
    mat.onBeforeCompile = shader => {
      shader.uniforms.uDayShadow = dayShadow;
      shader.fragmentShader = 'uniform float uDayShadow;\n' + shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
         float inkAlpha = diffuseColor.a;
         float shade = texture2D(map,vMapUv+vec2(-.005,.006)).a * opacity * uDayShadow * .68;
         float coverage = inkAlpha + shade * (1.0-inkAlpha);
         diffuseColor.rgb = mix(vec3(.025,.05,.085),diffuseColor.rgb,inkAlpha/max(coverage,.00001));
         diffuseColor.a = coverage;`
      );
    };
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.name = `prompt_${name}`;
    mesh.renderOrder = 30;
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.userData.prompt = name;
    scene.add(mesh);
    notes.set(name, mesh);
  }

  /**
   * Put a note on screen.
   *
   * @param {string} name        which drawing
   * @param {THREE.Vector3} at   the thing it points at
   * @param {object} o
   *   dx, dy   screen pixels away from the anchor (the arrow lives in the
   *            drawing, so the note itself is nudged clear of the target)
   *   size     how tall it should read, in screen pixels
   *   tilt     extra lean, in radians
   *   yaw      how far it is turned away from the eye
   */
  function show(name, at, o = {}) {
    if (!notes.has(name)) return;
    if (key !== name) {
      key = name;
      for (const [n, m] of notes) if (n !== name) m.userData.fade = 0;
    }
    anchor.copy(at);
    opts = o;
    want = enabled ? 1 : 0;
  }

  function hide() {
    key = null;
    want = 0;
  }

  function setEnabled(v) {
    enabled = v;
    if (!v) want = 0;
  }

  /**
   * Put every note where it belongs.
   *
   * The note is a real object, but it is not a real object *in* the street:
   * it is parked a fixed distance in front of the eye and pushed sideways
   * until it lands over the thing it is pointing at.  So it keeps its size
   * on screen, it follows the target across the picture, and it still leans
   * like a piece of paper taped to a wall.
   *
   * `anchorCam` is the camera *without* the mouse parallax.  The anchor is
   * measured through it, so moving the mouse does not slide the note across
   * the picture; the note is still placed in front of the real eye, so it
   * lands on exactly the pixel the anchor was measured at.
   */
  function tick(dt, elapsed, camera, anchorCam) {
    for (const [, mesh] of notes) {
      const target = mesh === current() ? want : 0;
      const cur = mesh.material.opacity;
      mesh.material.opacity = cur + (target - cur) * Math.min(1, dt * 7);
      if (mesh.material.opacity < 0.004) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
    }

    const mesh = current();
    if (!mesh || !camera) return;

    const ac = anchorCam || camera;
    _anchor.copy(anchor).project(ac);

    /* behind the eye, or so far off that the note would be a speck */
    if (_anchor.z > 1 || Math.abs(_anchor.x) > 2.2 || Math.abs(_anchor.y) > 2.2) {
      mesh.visible = false;
      return;
    }
    mesh.visible = true;

    const ax = (_anchor.x * 0.5 + 0.5) * window.innerWidth;
    const ay = (-_anchor.y * 0.5 + 0.5) * window.innerHeight;

    /* the size of the picture plane, this far from the eye */
    const dist = 2.4;
    const viewH = 2 * Math.tan((camera.fov * Math.PI) / 360) * dist;
    const viewW = viewH * (window.innerWidth / window.innerHeight);

    /* Keep chalk prompts legible in tall portrait windows (e.g. 3:4) while
       gently scaling horizontal nudges so notes never clip off narrow edges. */
    const refDim = Math.max(window.innerWidth, window.innerHeight * 0.78);
    const sizeK = Math.max(0.84, Math.min(1.06, refDim / 1440));
    const nudgeK = Math.max(0.56, Math.min(1, window.innerWidth / 1600));
    const worldH = viewH * (((opts.size || 190) * sizeK) / window.innerHeight);
    const worldW = worldH * (ASPECT[mesh.userData.prompt] || 1);
    mesh.scale.set(worldW, worldH, 1);

    /* and it is never allowed to hang half outside the picture */
    const halfW = (worldW / viewW) * window.innerWidth * 0.5;
    const halfH = (worldH / viewH) * window.innerHeight * 0.5;
    const pad = 16;
    const px = clamp(ax + (opts.dx || 0) * nudgeK, pad + halfW, window.innerWidth - pad - halfW);
    const py = clamp(ay + (opts.dy || 0) * nudgeK, pad + halfH, window.innerHeight - pad - halfH);

    const ox = ((px - window.innerWidth / 2) / window.innerWidth) * viewW;
    const oy = -((py - window.innerHeight / 2) / window.innerHeight) * viewH;

    const placeCam = anchorCam || camera;
    placeCam.getWorldDirection(_dir);
    _right.crossVectors(_dir, placeCam.up).normalize();
    _up.crossVectors(_right, _dir).normalize();

    _pos.copy(placeCam.position)
      .addScaledVector(_dir, dist)
      .addScaledVector(_right, ox)
      .addScaledVector(_up, oy);

    /* the note breathes, the way handwriting on a wall does not but chalk in
     * the air does (locked rock-steady on mobile so gyro tilt never shifts prompts) */
    const sway = QUALITY.mobile ? 0 : Math.sin(elapsed * 1.15) * 0.006;
    _pos.addScaledVector(_up, sway);
    mesh.position.copy(_pos);
    mesh.lookAt(placeCam.position);
    mesh.rotateZ(opts.tilt ?? -.10);
    mesh.rotateY(opts.yaw ?? -.48);
    mesh.rotateX(-.13);
  }

  function current() {
    return key ? notes.get(key) : null;
  }

  /** is there a note on the picture at the moment? */
  function showing() {
    const m = current();
    return !!(m && m.visible && m.material.opacity > 0.004);
  }

  function setDaylight(value) {
    dayShadow.value=value;
  }
  return { show, hide, tick, setEnabled, showing, scene, setDaylight };
}
