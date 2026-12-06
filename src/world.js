import { createSunAtmosphere } from './sun-atmosphere.js';
import { enhanceFloatingIsland } from './island-material.js';
import { QUALITY } from './mobile-quality.js';
import { lampBulb, lampDirection, turnLampFixture } from './lamp-pose.js';
import { sounds } from './sounds.js';
import { lampLevel, LAMP_DURATION, LAMP_SPARKS } from './lamp-interaction.js';
/**
 * world.js 鈥?scene assembly.
 *
 * This is a faithful port of the look the user dialled in inside Blender:
 * the same material colours, the same cel ramps, the same seven-light rig and
 * the same world/tonemapping. Nothing here is invented.
 *
 * The one translation the web needs is light units. Blender's area lamps are
 * given in watts, three's RectAreaLight in nits, and the relation is exact:
 *
 *     radiance (nits) = power (W) / (area (m虏) * PI)
 *
 * and for the lamp spot:
 *
 *     intensity (cd) = power (W) / (4 * PI)
 *
 * With those in place the softness the user saw in Blender 鈥?broad area
 * sources, a wide penumbra on the lamp, a faint world fill 鈥?comes across
 * for free, because it was never a trick, it was the rig.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { applyBlenderMaterial, addGeneratedCoords } from './toon.js';
import { buildHazeDome, buildLampGlow, buildSoftShaft } from './haze.js';
import * as T from './textures.js';
import materials from './materials.json';
import manifest from './manifest.json';
import lights from './lights.json';

/** the .blend's own naming, as measured by the exporter */
const ROLE = manifest.roles;

/** `?fx=noink` 鈥?the contour lines off, for telling the ink from the shading */
const NO_INK = (new URLSearchParams(location.search).get('fx') || '')
  .split(',').some((s) => s.trim() === 'noink' || s.trim() === 'safe');

/** the lamps, exactly as the exporter measured them out of the .blend */
const LAMPS = lights.lamps;

/** where the lit bulb hangs, in three space */
const BULB_POS = [-0.75, 3.198, -0.62];

/* blender (z-up, front = -y)  ->  three (y-up, front = +z) */
export const b2t = (x, y, z) => new THREE.Vector3(x, z, -y);

const BRIGHT = (c, i = 1) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), toneMapped: false });

/* ============================================================ THE LOOK ===== */

/** the world exactly as the .blend has it: a flat night dome, 38% strength */
const WORLD_COLOR = [0.045, 0.030, 0.085];
const WORLD_STRENGTH = 0.38;

/** the local night haze 鈥?a 10x10x9 volume, density 0.026, lavender tint */
const HAZE_COLOR = [0.60, 0.55, 0.65];
const HAZE_DENSITY = 0.026;

/** the ink the user modelled the contour hulls with */
const INK_COLOR = [0.012, 0.009, 0.026];

/* surfaces that are painted with a canvas instead of a flat colour */
const DECAL = { flipV: true };

/**
 * Panels the refined scene models as real geometry. In the .blend they sit
 * flush with the enamel and are not visible; the web paints the lettering
 * with extruded type instead, so they are hidden here too.
 *
 * `Suspended stone` is the small rubble hanging in the air around the island:
 * it reads as debris that escaped the diorama rather than as part of it, and
 * the street corner looks tidier without it.
 */
const HIDE = /^(HeaderSign|BrandPlate|SideDecal|MailFacePOST|MailFaceMark|MailFaceSticker|Screen selector|Screen hint|RowButton|Suspended stone)/i;

/* ============================================================ LOAD + DRESS */

export async function loadWorld(onProgress = () => {}) {
  const loader = new GLTFLoader();
  const grassFile=QUALITY.mobile?'roadside-grass-mobile-v151.glb':'roadside-grass-v151.glb';
  const grassReady=loader.loadAsync(new URL('models/'+grassFile,document.baseURI).href)
    .catch(error=>{console.warn('[grass] Using the base scene grass',error);return null;});
  const islandFile = QUALITY.mobile ? 'survey-island-mobile-v166.glb' : 'survey-island-v166.glb';
  const terrainReady = loader.loadAsync(new URL('models/' + islandFile, document.baseURI).href);
  /* 鏄庣‘鍦版妸妯″瀷鍦板潃瑙ｅ埌鏂囨。鏍逛笅锛氭瀯寤轰骇鐗╁彲浠ユ斁鍦ㄤ换鎰忚矾寰勪笅锛?     鑰屾姤閿欐椂涔熻兘鎶?鍒板簳娌℃嬁鍒板摢涓枃浠?璇存竻妤氥€?     鍗曟枃浠剁増鎶婃暣涓ā鍨嬪杩涗簡涓€涓?data uri锛岀敤 __MODEL_URL__ 鎸囪繃鏉ャ€?     鏃х増鏈綊妗ｆ斁鍦?/versions/<鍚嶅瓧>/ 閲岋紝妯″瀷鏄叡鐢ㄧ殑锛屽線涓婇€€涓€绾у氨鎵惧緱鍒般€?*/
  const url = window.__MODEL_URL__ || new URL('models/scene-web-v95.gltf', document.baseURI).href;
  const fallbacks = [
    new URL('models/scene.gltf', document.baseURI).href,
    new URL('../models/scene.gltf', document.baseURI).href,
    new URL('../../models/scene.gltf', document.baseURI).href,
  ].filter((u) => u !== url);

  let gltf = null;
  let lastErr = null;
  for (const candidate of [url, ...fallbacks]) {
    try {
      gltf = await loader.loadAsync(candidate, (e) => {
        if (e.total) onProgress(e.loaded / e.total);
      });
      break;
    } catch (err) {
      lastErr = err;
    }
  }
  if (!gltf) {
    const e = new Error('scene.glb 鍔犺浇澶辫触');
    e.cause = lastErr;
    e.modelUrl = url;
    e.offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw e;
  }
  const root = gltf.scene;

  /* three sanitises node names ("Book A1" -> "Book_A1"), so the original
     Blender name is parked in userData.name. Put it back, because every
     lookup in this file is written against the name a human typed. */
  const byLoadName = new Map();
  root.traverse((o) => {
    const key = loadName(o.name);
    if (key && !byLoadName.has(key)) byLoadName.set(key, o);
    const meta = resolveMeta(o, root);
    if (meta.name) o.name = meta.name;
    o.userData.isText = meta.isText;
    if (!o.isMesh) return;
    // glTF puts object extras on the parent when a mesh has multiple materials.
    for (const key of ['utopiaAction','utopiaIndex','utopiaWater','utopiaHinge']) {
      for (let n=o; n && n!==root; n=n.parent) {
        if (n.userData[key] !== undefined) { o.userData[key]=n.userData[key]; break; }
      }
    }
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = true;
  });

  /* --- the clips that came with the model --------------------------------
   *
   * The .blend carries a cat with a forty second performance and a bird that
   * turns its head.  Those clips arrive inside the glTF, and their tracks
   * name the nodes the way three named them on the way in ("spine001",
   * "12001") 鈥?names that no longer exist, because the loop above put the
   * Blender names back.
   *
   * The tracks are therefore rewritten to the uuid of the object they belong
   * to.  A uuid is the one name three's mixer can always find, and it also
   * tells the two "eye" nodes apart: the cat has a bone called eye and a mesh
   * called eye, and both want the same name.
   */
  const clips = [];
  for (const clip of gltf.animations || []) {
    for (const track of clip.tracks) {
      const dot = track.name.indexOf('.');
      if (dot < 0) continue;
      const obj = byLoadName.get(track.name.slice(0, dot));
      if (obj) track.name = obj.uuid + track.name.slice(dot);
    }
    clips.push(clip);
  }
  root.userData.clips = clips;

  dress(root);
  const [terrain, grassAsset] = await Promise.all([terrainReady, grassReady]);
  const oldRock = root.getObjectByName('V4 elongated irregular floating geology');
  if (oldRock) oldRock.removeFromParent();
  // Keep the surveyed asphalt surface in place. Only its old deep cut face
  // is compressed into a wearing course, whose underside overlaps bedrock.
  const pavement = root.getObjectByName('Street island - asphalt');
  if (pavement) {
    const top = new THREE.Box3().setFromObject(pavement).max.y;
    const thicknessFactor = .23;
    pavement.position.y += (top - pavement.position.y) * (1 - thicknessFactor);
    pavement.scale.y *= thicknessFactor;
  }
  const cliff = terrain.scene;
  cliff.name = 'Guigui bored island geology';
  cliff.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.userData.noOutline = true;
    if (mesh.userData.islandCollision) {
      mesh.visible = false;
      return;
    }
    mesh.castShadow = mesh.receiveShadow = true;
    for (const map of [mesh.material.map, mesh.material.normalMap]) {
      if (map) map.anisotropy = QUALITY.mobile ? 2 : 8;
    }
  });
  root.add(cliff);
  enhanceFloatingIsland(root, cliff);
  const oldGrass=root.getObjectByName('Edge grass clusters');
  if(grassAsset && oldGrass){
    grassAsset.scene.traverse(o=>{
      if(!o.isMesh)return;
      o.receiveShadow=true;
      o.castShadow=!QUALITY.mobile;
      o.userData.noOutline=true;
    });
    oldGrass.parent.add(grassAsset.scene);
    oldGrass.visible=false;
  }
  turnLampFixture(root);
  onProgress(1);
  return root;
}

/**
 * The name three gives a node when it loads a glTF: spaces turn into
 * underscores and the characters the track syntax reserves are dropped.
 * It has to be the same rule the loader uses, or the animation tracks cannot
 * be matched back to their nodes.
 */
function loadName(name) {
  return name.replace(/\s/g, '_').replace(/[\[\]\.:\/]/g, '');
}

/** the glTF node an object came from, and whether it was extruded type */
function resolveMeta(o, root) {
  let name = null;
  let isText = false;
  let n = o;
  while (n && n !== root) {
    if (n.userData) {
      if (!name && n.userData.name) name = n.userData.name;
      if (n.userData.is_text) isText = true;
    }
    n = n.parent;
  }
  return { name, isText };
}

const texCache = new Map();
const once = (k, fn) => {
  if (!texCache.has(k)) texCache.set(k, fn());
  return texCache.get(k);
};

/**
 * Give a flat panel a UV of its own.
 *
 * The .blend's LCD is a bare quad: it carries a colour and a material, but it
 * never needed a picture, so the exporter had no UV layer to write and the
 * glTF comes out with POSITION and NORMAL only.  A mesh with no UVs samples
 * one texel of whatever map it is given, which for the purchase screen means
 * every state 鈥?asleep, "insert a coin", the 5x5 grid 鈥?looks like the same
 * flat dark rectangle.  Nothing breaks loudly; the screen just never wakes up.
 *
 * The panel stands upright and faces the viewer, so the layout is simply
 * "x across, y up", measured in the scene's own coordinates.
 */
function planarUV(mesh) {
  const g = mesh.geometry;
  const pos = g.getAttribute('position');
  if (!pos) return;
  mesh.updateWorldMatrix(true, false);
  const m = mesh.matrixWorld;
  const v = new THREE.Vector3();
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m);
    uv[i * 2] = (v.x - minX) / w;
    uv[i * 2 + 1] = (v.y - minY) / h;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function setBasic(mesh, texture, opts = {}) {
  let map = texture;
  if (opts.flipU || opts.flipV) {
    map = texture.clone();
    map.needsUpdate = true;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(opts.flipU ? -1 : 1, opts.flipV ? -1 : 1);
    map.offset.set(opts.flipU ? 1 : 0, opts.flipV ? 1 : 0);
  }
  mesh.material = new THREE.MeshBasicMaterial({
    map,
    toneMapped: false,
    transparent: !!opts.transparent,
    opacity: opts.opacity ?? 1,
    side: opts.side ?? THREE.FrontSide,
    depthWrite: opts.depthWrite ?? true,
  });
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.noOutline = true;
  mesh.renderOrder = opts.renderOrder ?? 0;
}

/** a printed panel: lit like the machine, but the ink carries a little glow */
function setPrinted(mesh, texture, opts = {}) {
  let map = texture;
  if (opts.flipV) {
    map = texture.clone();
    map.needsUpdate = true;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, -1);
    map.offset.set(0, 1);
  }
  const m = new THREE.MeshStandardMaterial({
    map,
    roughness: opts.rough ?? 0.62,
    metalness: 0.0,
    emissive: new THREE.Color(opts.emissive ?? 0x101820),
    emissiveMap: map,
    emissiveIntensity: opts.emissiveIntensity ?? 0.35,
  });
  mesh.material = m;
  mesh.userData.noOutline = true;
  mesh.castShadow = false;
}

/** rebuild the .blend's node graphs, then paint every decal / screen / label */
function dress(root) {
  const find = (re) => {
    let hit = null;
    root.traverse((o) => { if (!hit && o.isMesh && re.test(o.name)) hit = o; });
    return hit;
  };

  /* the meshes the exporter assigned to a role */
  const byRole = (role) => {
    const names = new Set(ROLE[role]?.names || []);
    const out = [];
    root.traverse((o) => { if (o.isMesh && names.has(o.name)) out.push(o); });
    return out;
  };

  /* --- materials: the .blend's own semantics, rebuilt in GLSL ------------
   * src/materials.json is written straight out of the node graphs, so the
   * cel bands, the noise surfaces and the glass mix all come from the same
   * place the user dialled them in.  Nothing here is invented.
   */
  const byName = new Map();
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) if (m && !byName.has(m.name)) byName.set(m.name, m);
  });

  for (const [name, m] of byName) {
    const spec = materials[name];
    if (spec) applyBlenderMaterial(m, spec);
    const emissionGain={'V3 cool white fluorescent':2.05,'Porcelain cyan light':1.65,'Warm lamp phosphor':1.2}[name];
    if(emissionGain) m.emissiveIntensity*=emissionGain;
    /* a decal whose picture carries an alpha channel: the parts that were
       torn away are transparent in the .blend, and the glTF is written with
       the alpha mode the scene actually wants.  Without this the web paints
       the holes in black, and a worn poster turns into a black rectangle. */
    if (spec && spec.alphaTex && m.map) {
      if (spec.alphaCutout) {
        /* a cut-out decal: the ground of the mask is simply gone, so the
           picture is clipped away instead of faded.  It stays in the opaque
           pass with a hard clip, which keeps the depth right and stops the
           sign from sorting against the glass or the ink shell. */
        m.transparent = false;
        m.alphaTest = 0.5;
      } else {
        m.transparent = true;
        m.alphaTest = 0.04;
      }
      m.depthWrite = true;
      m.needsUpdate = true;
    }
    m.envMapIntensity = 1.0;
  }

  /* --- the noise surfaces need Blender's generated coordinates ---------- */
  root.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => (m?.userData?.blenderSpec?.noise || m?.userData?.blenderSpec?.worldMap))) addGeneratedCoords(o);
  });

  /* --- hide the panels the refined scene already models in 3D --------- */
  /* their names are remembered: the ink of a hidden panel has to go with it */
  const hiddenNames = new Set();
  for (const o of iterate(root, HIDE)) {
    o.visible = false;
    o.castShadow = false;
    o.userData.noOutline = true;
    hiddenNames.add(o.name);
  }

  /* --- the scene's own ink lines: inverted hulls, back faces only -------
   *
   * The .blend draws its contour lines with an inverted hull: a copy of the
   * shape, pushed out a few millimetres, with the near faces culled so that
   * only the *far* faces are drawn 鈥?the ones that peek out around the
   * silhouette.
   *
   * Which faces those are depends on which way the hull's normals point.  A
   * hull whose normals face outwards needs BackSide; one whose normals face
   * inwards needs FrontSide.  Getting it wrong does not look like a broken
   * outline 鈥?it looks like the ink shell has been laid over the model, and
   * the model disappears under it.  So the direction is measured instead of
   * assumed: the sign of the mesh's signed volume says which way its normals
   * face.
   */
  const inkFor = (side) => new THREE.MeshStandardMaterial({
    color: new THREE.Color(INK_COLOR[0], INK_COLOR[1], INK_COLOR[2]),
    roughness: 1.0,
    metalness: 0.0,
    side,
  });
  const inkOut = inkFor(THREE.BackSide);
  const inkIn = inkFor(THREE.FrontSide);

  /** which way do this hull's normals face? */
  function normalsFaceOutward(geo) {
    const nrm = geo.getAttribute('normal');
    const pos = geo.getAttribute('position');
    if (!nrm || !pos) return true;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    const cx = (bb.min.x + bb.max.x) * 0.5;
    const cy = (bb.min.y + bb.max.y) * 0.5;
    const cz = (bb.min.z + bb.max.z) * 0.5;
    // the vertex furthest from the middle is the one whose normal decides the
    // question: it is on the hull's skin, so its normal points either away
    // from the middle (outward) or into it (inward)
    let best = -1;
    let bi = 0;
    for (let i = 0; i < pos.count; i++) {
      const dx = pos.getX(i) - cx;
      const dy = pos.getY(i) - cy;
      const dz = pos.getZ(i) - cz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d > best) { best = d; bi = i; }
    }
    const dx = pos.getX(bi) - cx;
    const dy = pos.getY(bi) - cy;
    const dz = pos.getZ(bi) - cz;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dot = (dx * nrm.getX(bi) + dy * nrm.getY(bi) + dz * nrm.getZ(bi)) / len;
    return dot >= 0;
  }

  for (const o of iterate(root, /^Contour - /i)) {
    /* `?fx=noink` turns the ink off altogether 鈥?the way to see whether the
       black shapes on the panels are the ink or the shading */
    if (NO_INK) {
      o.visible = false;
      o.userData.noOutline = true;
      continue;
    }
    /* The ink of a panel we hid has to go with it.  A hidden panel leaves its
       hull behind, and a hull with nothing under it is a black rectangle
       floating in the picture 鈥?and it flickers, because whether it is
       covered depends on where the camera happens to be. */
    const base = o.name.replace(/^Contour\s*-\s*/i, '').trim();
    if (hiddenNames.has(o.name) || hiddenNames.has(base)) {
      o.visible = false;
      o.userData.noOutline = true;
      continue;
    }
    const outward = normalsFaceOutward(o.geometry);
    o.material = outward ? inkOut : inkIn;
    o.castShadow = false;
    o.receiveShadow = false;
    o.userData.noOutline = true;
    o.renderOrder = -1;
    if (new URLSearchParams(location.search).get('debug') === 'ink') {
      console.log('[debug:ink]', o.name, outward ? 'outward -> BackSide' : 'inward -> FrontSide');
    }
  }

  /* --- the display window: Blender's "restrained reflection" mix -------
   * In the .blend the pane is 95.5% Transparent BSDF and 4.5% glossy
   * Principled.  In three that is exactly what an alpha of 0.045 on a
   * standard material does: 4.5% of the pane's own shading shows up over
   * the goods behind it, and the rest passes through untouched.
   */
  const glass = byRole('glass')[0];
  if (glass) {
    const gspec = materials[glass.material?.name]?.glass;
    glass.material.transparent = true;
    glass.material.opacity = gspec?.mix ?? 0.045;
    glass.material.depthWrite = false;
    glass.material.side = THREE.FrontSide;
    glass.material.envMapIntensity = 2.2;
    glass.castShadow = false;
    glass.receiveShadow = false;
    glass.userData.noOutline = true;
    glass.renderOrder = 5;
    glass.userData.isGlass = true;
  }

  /* --- printed panels -------------------------------------------------- */
  for (const o of byRole('price')) {
    const n = Number((o.name.match(/(\d+)/) || [])[1] || 1);
    // PriceStrip_1 is the bottom rail (row E) and _5 is the top one (row A)
    setPrinted(o, once(`price${n}`, () => T.priceRailTexture(5 - n)), { ...DECAL, emissive: 0x0d1220, emissiveIntensity: 0.30 });
  }

  /* --- the purchase screen -------------------------------------------- */
  const screen = byRole('screen')[0];
  if (screen) {
    screen.userData.isScreen = true;
    screen.castShadow = false;
    screen.receiveShadow = false;
    screen.userData.noOutline = true;
    /* The .blend puts the five mint row bars 2-5 mm *in front of* the LCD
     * panel (panel 0.5745..0.5775, bars 0.5785..0.5795).  Nudging the panel
     * forward the way the old build did buries them behind it, and the
     * machine loses the one lit thing on its right-hand side.  The panel
     * keeps the place the .blend gave it. */
    planarUV(screen);
    setBasic(screen, once('screen:standby', () => T.screenTexture('standby')), { renderOrder: 4 });
    screen.userData.restY = screen.position.y;

    /* the five glowing row bars, given their own material so that waking
     * the machine up (which paints a grid on the panel) can dim them
     * without touching the twenty-five mint lamps on the shelves */
    const rows = byRole('screen_rows');
    for (const r of rows) {
      if (r.material) r.material = r.material.clone();
      r.userData.isScreenRow = true;
      r.userData.isScreen = true;
    }
    screen.userData.rows = rows;
  }

  /* --- `?hide=<regex>` takes meshes out of the picture -----------------
   * When something should be on screen and is not, the fastest way to find
   * out what is in front of it is to take the suspects away one at a time.
   */
  const hidePat = new URLSearchParams(location.search).get('hide');
  if (hidePat) {
    const re = new RegExp(hidePat, 'i');
    for (const o of iterate(root, re)) {
      o.visible = false;
      o.userData.noOutline = true;
    }
    console.log('[hide]', hidePat, '->', root.getObjectByName('Contour - MachineBody') ? 'ok' : '?');
  }

  /* --- animated bits --------------------------------------------------- */
  const flap = byRole('flap')[0];
  if (flap) { flap.userData.isFlap = true; flap.userData.restX = flap.rotation.x; }
  const door = byRole('mail_door')[0];
  if (door) { door.userData.isMailDoor = true; door.userData.restX = door.rotation.x; }

  /* --- `?debug=text` says where the extruded type ended up --------------
   * Type is the one thing that can be *in* the file and still not be on the
   * screen, and guessing about it from a screenshot is expensive.
   */
  if (new URLSearchParams(location.search).get('debug') === 'text') {
    const found = [];
    root.traverse((o) => {
      if (!o.isMesh || !/glyph|text|sign|decal/i.test(o.name)) return;
      o.geometry.computeBoundingBox();
      const bb = o.geometry.boundingBox;
      found.push({
        name: o.name,
        visible: o.visible,
        parentVisible: o.parent ? o.parent.visible : null,
        mat: o.material && o.material.name,
        side: o.material && o.material.side,
        min: bb.min.toArray().map((v) => +v.toFixed(4)),
        max: bb.max.toArray().map((v) => +v.toFixed(4)),
        world: o.getWorldPosition(new THREE.Vector3()).toArray().map((v) => +v.toFixed(4)),
      });
    });
    console.log('[debug:text]', JSON.stringify(found, null, 1));
  }
}

function* iterate(root, re) {
  const hits = [];
  root.traverse((o) => { if (o.isMesh && re.test(o.name)) hits.push(o); });
  for (const h of hits) yield h;
}

/* ============================================================== ENV MAP === */

/**
 * The world is a flat colour, so the environment is a flat colour too 鈥? * pre-filtered into a PMREM so every surface picks up the same soft
 * directional fill Blender's world gives for free.
 *
 * `withBackground` is off for the little canvas the product stands in: that
 * one has to stay transparent, or it would paint a slab of night over the
 * deck it is standing on.
 */
export function buildEnvMap(renderer, scene, withBackground = true) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(
    WORLD_COLOR[0] * WORLD_STRENGTH,
    WORLD_COLOR[1] * WORLD_STRENGTH,
    WORLD_COLOR[2] * WORLD_STRENGTH,
  );
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(envScene, 0, 0.1, 100);
  pmrem.dispose();
  scene.environment = rt.texture;
  scene.environmentIntensity = 1.0;
  if (withBackground) scene.background = envScene.background.clone();
  return rt.texture;
}

/* ============================================================== ATMOSPHERE */

/**
 * Light-unit calibration.
 *
 * Blender states an area lamp in watts and three wants a radiance in nits;
 * the exporter does that conversion, in the file that owns the truth, and
 * writes the answer to src/lights.json.  All this file has to do is read it.
 *
 * The two renderers still do not agree exactly on the result, so the gains
 * below are measured against a render of the .blend taken from the browser's
 * own camera.  The URL can override them (?area=1.4&spot=2) while calibrating.
 */
const Q = new URLSearchParams(location.search);
const AREA_GAIN = Number(Q.get('area') ?? 1.45);
const SPOT_GAIN = Number(Q.get('spot') ?? 1.35);
/** how much light the lamps throw into the hazy air */
const SHAFT_GAIN = Number(Q.get('shaft') ?? 1.25);
/** `?lamp=warm` keeps only the lamps whose name contains "warm" */
const ONLY_LAMP = Q.get('lamp');

export function buildEnvironment(scene, layout, renderer, root = scene) {
  if (!QUALITY.mobile) RectAreaLightUniformsLib.init();

  const rig = new THREE.Group();
  rig.name = 'rig';

  /* the haze: a thin lavender volume over the whole diorama */
  scene.fog = new THREE.FogExp2(
    new THREE.Color(
      HAZE_COLOR[0] * 0.055,
      HAZE_COLOR[1] * 0.058,
      HAZE_COLOR[2] * 0.085,
    ),
    HAZE_DENSITY * 3.2,
  );

  buildEnvMap(renderer, scene);

  /* the night air itself: the glow it throws, the halo around the bulb.
     The halo belongs to the diorama, not to the world: it is hung on the
     lamp, so it has to float with it. */
  const lamp = LAMPS.find((l) => l.type === 'SPOT') || LAMPS[0];
  const lampPos = lamp ? lamp.pos : [-0.75, 3.12, -0.62];
  const bulb = lampBulb.toArray();
  const lampEffects=[];
  const addLampEffect=o=>{root.add(o);lampEffects.push(o);};
  const hazeDome=buildHazeDome(lampPos);scene.add(hazeDome);
  addLampEffect(buildLampGlow(bulb, 0.66, [1.0, 0.74, 0.46], 0.90));
  addLampEffect(buildLampGlow(bulb, 1.55, [1.0, 0.70, 0.42], 0.24));
  addLampEffect(buildLampGlow(bulb, 3.10, [0.95, 0.66, 0.46], 0.065));

  /* How each lamp's haze is sized.
   *
   * The .blend has a volume - a 10 x 10 x 9 box of lavender air, density
   * 0.026 - and every lamp in the scene lights it.  What that volume shows
   * is not a cone under the street lamp and nothing else: it is the lamp's
   * own narrow warm cone, the moon's broad periwinkle wash coming down from
   * the upper right, a mauve veil off the front lamp on the left, and a cool
   * wash from the rock fill down below.  Each is sized here the way the
   * .blend's own lighting sizes it. */
  const SHAFTS = {
    'Moon - periwinkle rim': { len: 9.0, wid: 8.0, str: 0.075 },
    'Front - soft lavender': { len: 6.5, wid: 5.5, str: 0.030 },
    'Warm enamel edge':      { len: 3.4, wid: 2.6, str: 0.012 },
    'Rock - indigo fill':    { len: 4.0, wid: 3.6, str: 0.012 },
  };

  /* the haze each lamp throws into the air: a soft, edgeless shaft.  The
     .blend has a volume doing this, and the volume is what puts the mauve
     veil on the left and the warm bloom around the street lamp. */
  for (const spec of LAMPS) {
    if (spec.type === 'SPOT') {
      addLampEffect(buildSoftShaft(bulb, lampDirection.toArray(), 3.05, 3.55, [1.0, 0.78, 0.54], 0.42 * SHAFT_GAIN, true));
    } else if (spec.watts >= 45) {
      const c = spec.color;
      const s = SHAFTS[spec.name] || { len: 4.0, wid: 3.0, str: 0.010 };
      root.add(buildSoftShaft(
        spec.pos, spec.aim, s.len, s.wid,
        [c[0] * 0.9 + 0.1, c[1] * 0.8 + 0.08, c[2] * 0.8 + 0.1],
        s.str * SHAFT_GAIN,
      ));
    }
  }

  /* The .blend's EEVEE runs with Fast GI on: the world light plus one bounce
   * of the direct light.  three has no ray-traced bounce, so without this the
   * shadow side of every surface stays flat and cold, and the night reads as
   * a lit set rather than as air.  A hemisphere light is the same idea in
   * closed form - a cool sky above, the warm bounce of the lamp off the
   * ground below - and it lights nothing you can point at. */
  const gi = new THREE.HemisphereLight(
    new THREE.Color(0.42, 0.40, 0.62),
    new THREE.Color(0.40, 0.28, 0.26),
    QUALITY.mobile ? 2.55 : 2.0,
  );
  gi.name = 'fast-gi';
  rig.add(gi);

  // Broad moonlit bounce over the street, leaving the sky/background untouched.
  // On mobile, use a lightweight DirectionalLight instead of RectAreaLight to eliminate LTC shader overhead.
  const streetFill = QUALITY.mobile
    ? new THREE.DirectionalLight(0xb8cbff, 1.35)
    : new THREE.RectAreaLight(0xb8cbff, 6.0, 4.5, 4.5);
  streetFill.name = 'street-night-fill';
  streetFill.position.set(0, 4.0, 2.4);
  if (QUALITY.mobile) {
    streetFill.target.position.set(0, 0.6, 0);
    rig.add(streetFill, streetFill.target);
  } else {
    streetFill.lookAt(0, 0.6, 0);
    rig.add(streetFill);
  }

  /* ------------------------------------------------------------- lights
   * Every lamp below is the one in the .blend: same watts, same colour, same
   * place, same aim.  The exporter measured all of it.
   */
  const made = {};
  let key = null;
  let spotIntensity = 0;

  for (const spec of LAMPS) {
    if (ONLY_LAMP && !spec.name.toLowerCase().includes(ONLY_LAMP.toLowerCase())) continue;
    const color = new THREE.Color(spec.color[0], spec.color[1], spec.color[2]);
    const aim = spec.type === 'SPOT' ? lampDirection.clone() : new THREE.Vector3(...spec.aim).normalize();

    if (spec.type === 'AREA') {
      if (QUALITY.mobile) {
        // Mobile zero-RectAreaLight rig: replace expensive LTC area lights with cheap analytical lights
        // so NUM_RECT_AREA_LIGHTS compiles to 0 across all PBR shaders (~5x faster mobile fragment cost).
        if (spec.name === 'Vending - cyan spill' || spec.name === 'Shelf product fill') {
          const isShelf = spec.name === 'Shelf product fill';
          const l = new THREE.PointLight(color, isShelf ? 1.85 : 3.1, isShelf ? 3.2 : 5.2, 2);
          l.position.set(...spec.pos);
          rig.add(l);
          made[spec.name] = l;
        } else if (spec.name === 'Moon - periwinkle rim') {
          const l = new THREE.DirectionalLight(color, 1.45);
          l.position.set(...spec.pos);
          l.target.position.set(spec.pos[0] + aim.x * 4, spec.pos[1] + aim.y * 4, spec.pos[2] + aim.z * 4);
          rig.add(l, l.target);
          made[spec.name] = l;
        }
        // Broad fill area lights (Front lavender, Warm enamel, Rock indigo) are absorbed into HemisphereLight + streetFill.
      } else {
        const l = new THREE.RectAreaLight(color, spec.radiance * AREA_GAIN * (spec.name === "Vending - cyan spill" ? 1.55 : spec.name === "Shelf product fill" ? 2.2 : 1), spec.size, spec.size_y);
        l.position.set(...spec.pos);
        // The lamp's own axes come out of the .blend: a strip lamp's long axis
        // decides which surfaces it can reach, and three's lookAt() would
        // rebuild the roll from the world up vector and quietly disagree with
        // the scene the user dialled in.
        const zAxis = new THREE.Vector3(...spec.aim).negate();  // the lamp shines along its local -Z
        const xAxis = new THREE.Vector3(...spec.right);
        const yAxis = new THREE.Vector3(...spec.up);
        const m = new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis);
        l.quaternion.setFromRotationMatrix(m);
        rig.add(l);
        made[spec.name] = l;
      }
    } else if (spec.type === 'SPOT') {
      spotIntensity = spec.intensity * SPOT_GAIN;
      const l = new THREE.SpotLight(
        color,
        spotIntensity,
        16,
        spec.angle / 2,
        0.85,
        2.0,
      );
      l.position.copy(lampBulb);
      const target = new THREE.Object3D();
      target.position.set(
        lampBulb.x + aim.x * 3.2,
        lampBulb.y + aim.y * 3.2,
        lampBulb.z + aim.z * 3.2,
      );
      rig.add(target);
      l.target = target;
      l.castShadow = true;
      l.shadow.mapSize.set(QUALITY.shadowSize, QUALITY.shadowSize);
      l.shadow.camera.near = 0.6;
      l.shadow.camera.far = 11;
      l.shadow.bias = -0.0006;
      l.shadow.normalBias = 0.026;
      l.shadow.radius = 3;
      rig.add(l);
      key = l;
    }
  }

  /* the lamps belong to the diorama: they stand on the island, so they have
     to float with it.  A light rig that stays put while the set drifts under
     it is what makes a locked-off close-up shimmer. */
  // A warm directional sun supplies highlight/shadow structure instead of flat fill.
  // Keep the light in the rig at night (zero energy) to avoid recompiling materials
  // on the first toggle. Its shadow map is refreshed only during daytime.
  const sun = new THREE.DirectionalLight(0xffdda1, 0);
  sun.name = 'day-sun';
  // The home camera sees the source just over the left shoulder of the
  // cabinet, so its roof interrupts the core of the forward-scattered light.
  sun.position.set(1.32, 1.51, -3.53);
  sun.target.position.set(-.12, .98, .38);
  sun.castShadow = true;
  sun.shadow.mapSize.set(QUALITY.shadowSize, QUALITY.shadowSize);
  Object.assign(sun.shadow.camera, {left:-3.1,right:3.1,top:3.6,bottom:-3.6,near:.5,far:14});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias = -.0002;
  sun.shadow.normalBias = .012;
  sun.shadow.radius = 1.2;
  sun.shadow.autoUpdate = false;
  rig.add(sun, sun.target);
  root.add(rig);
  const sunAir=createSunAtmosphere(root,sun);

  const lampTargets=[],bulbMaterials=new Map(),bulbColors=new Map();
  for(const role of ['pole','bulb','shade']){
    for(const name of manifest.roles[role]?.names||[]){
      const object=root.getObjectByName(name)||root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
      object?.traverse(o=>{
        if(!o.isMesh||o.userData.isOutline)return;
        o.userData.hit='streetLamp';lampTargets.push(o);
        if(role==='bulb')for(const mat of Array.isArray(o.material)?o.material:[o.material]){
          if(mat && mat.emissiveIntensity!==undefined){bulbMaterials.set(mat,mat.emissiveIntensity);if(mat.color)bulbColors.set(mat,mat.color.clone());}
        }
      });
    }
  }
  const effectLevels=lampEffects.map(o=>{
    const u=o.material.uniforms.uGlowStrength||o.material.uniforms.uStrength;
    return [u,u.value];
  });
  // Keep immutable night baselines: returning to night restores the original rig exactly.
  let daylight=0;
  const nightBackground=scene.background.clone(),nightFog=scene.fog.color.clone(),nightDensity=scene.fog.density;
  // A screen-aligned HDR sky behind the scene. Its clear depth stays available
  // to the ray pass, including between individual props and over the island rim.
  const skyStops = [
    new THREE.Color(.018,.082,.198),
    new THREE.Color(.042,.132,.258),
    new THREE.Color(.118,.236,.368),
    new THREE.Color(.35,.49,.64),
    new THREE.Color(1.62,1.64,1.66),
    new THREE.Color(3.45,3.38,3.26),
  ];
  const skyPixels = new Uint16Array(skyStops.length * 4);
  const skyTexture = new THREE.DataTexture(skyPixels,1,skyStops.length,THREE.RGBAFormat,THREE.HalfFloatType);
  skyTexture.colorSpace = THREE.LinearSRGBColorSpace;
  skyTexture.minFilter = skyTexture.magFilter = THREE.LinearFilter;
  const skyMix = new THREE.Color();
  const dayFog=skyStops[3],unlitBulb=new THREE.Color(.55,.57,.55);
  const nightSky=gi.color.clone(),nightGround=gi.groundColor.clone(),nightFill=streetFill.color.clone();
  const daySky=new THREE.Color(.84,.93,1.),dayGround=new THREE.Color(.34,.44,.58),dayFill=new THREE.Color(.98,.99,1);
  const nightArea=Object.entries(made).filter(([name])=>!/Vending|Shelf/.test(name)).map(([name,light])=>({light,color:light.color.clone(),intensity:light.intensity,
   dayColor:new THREE.Color(name.includes('Warm')?0xffeed8:0xe3edfa),gain:name.includes('Front')?.035:name.includes('Moon')?.05:name.includes('Rock')?.18:.08}));
  // Interior fluorescent light must not overpower outdoor daylight. Save exact
  // night baselines once so repeated day/night changes never compound the gain.
  const dayCabinetLights=Object.entries(made).filter(([name])=>/Vending|Shelf/.test(name))
    .map(([name,light])=>({light,base:light.intensity,gain:name.includes('Shelf')?.55:.30}));
  const cabinetEmission=new Map();
  root.traverse(o=>{for(const mat of (Array.isArray(o.material)?o.material:[o.material])){
    if(mat?.name==='V3 cool white fluorescent'&&!cabinetEmission.has(mat))cabinetEmission.set(mat,mat.emissiveIntensity);
  }});
  const nightShafts=[];
  root.traverse(o=>{if(o.name==='soft-shaft'&&!lampEffects.includes(o))nightShafts.push([o.material.uniforms.uStrength,o.material.uniforms.uStrength.value]);});
  const domeGain=hazeDome.material.uniforms.uHazeGain.value;
  let lampClock=0,blinkStart=-10,sparkIndex=LAMP_SPARKS.length;
  return {
    rig, key, lights: made, lampTargets, sun,
    lamp: lampBulb.clone(),
    setDaylight(value){
      daylight=THREE.MathUtils.clamp(value,0,1);
      if (daylight > 0) {
        skyStops.forEach((stop,i)=>{
          skyMix.copy(nightBackground).lerp(stop,daylight);
          skyPixels[i*4] = THREE.DataUtils.toHalfFloat(skyMix.r);
          skyPixels[i*4+1] = THREE.DataUtils.toHalfFloat(skyMix.g);
          skyPixels[i*4+2] = THREE.DataUtils.toHalfFloat(skyMix.b);
          skyPixels[i*4+3] = 0x3c00;
        });
        skyTexture.needsUpdate = true;
        scene.background = skyTexture;
      } else {
        scene.background = nightBackground;
      }
      scene.fog.color.copy(nightFog).lerp(dayFog,daylight);scene.fog.density=nightDensity*(1-daylight);
      scene.environmentIntensity=1-daylight*.72;
      sun.intensity=25.5*daylight;
      sunAir.setDaylight(daylight);
      sun.shadow.needsUpdate=daylight>0;
      if(key)key.shadow.autoUpdate=daylight<1;
      for(const [mat,color] of bulbColors)mat.color.copy(color).lerp(unlitBulb,daylight);
      gi.color.copy(nightSky).lerp(daySky,daylight);gi.groundColor.copy(nightGround).lerp(dayGround,daylight);gi.intensity=(QUALITY.mobile?2.55:2)-daylight*(QUALITY.mobile?1.85:1.38);
      streetFill.color.copy(nightFill).lerp(dayFill,daylight);streetFill.intensity=(QUALITY.mobile?1.35:6)-daylight*(QUALITY.mobile?1.22:5.72);
      for(const b of nightArea){b.light.color.copy(b.color).lerp(b.dayColor,daylight);b.light.intensity=b.intensity*(1+(b.gain-1)*daylight);}
      for(const b of dayCabinetLights)b.light.intensity=b.base*(1+(b.gain-1)*daylight);
      for(const [mat,base] of cabinetEmission)mat.emissiveIntensity=base*(1-.55*daylight);
      for(const [u,base] of nightShafts)u.value=base*(1-daylight);
      hazeDome.material.uniforms.uHazeGain.value=domeGain*(1-daylight);
    },
    updateSunShadow(){if(daylight>0)sun.shadow.needsUpdate=true;},
    reset(){blinkStart=-10;sparkIndex=LAMP_SPARKS.length;this.tick(lampClock);},
    blink(){if(daylight>.01||lampClock-blinkStart<LAMP_DURATION)return;blinkStart=lampClock;sparkIndex=0;},
    tick(t) {
      sunAir.tick(t);
      const previous=lampClock;lampClock=t;
      const age=t-blinkStart;
      while(sparkIndex<LAMP_SPARKS.length && age>=LAMP_SPARKS[sparkIndex][0]){
        const [at,duration]=LAMP_SPARKS[sparkIndex++];
        if(daylight<.01 && t-previous<.25 && age-at<.15)sounds.play('electric',duration);
      }
      const level=lampLevel(t-blinkStart)*(1-daylight);
      if(key)key.intensity=spotIntensity*level;
      for(const [uniform,base] of effectLevels)uniform.value=base*level;
      for(const [mat,base] of bulbMaterials)mat.emissiveIntensity=base*level;
    },
  };
}

/* ==================================================================== IDLE */

export function makeIdle(root) {
  const rocks = root.getObjectByName('FloatingRocks');
  if (rocks) rocks.visible = new URLSearchParams(location.search).has('rocks');
  let calm = 0;
  let lastY = 0;
  let lastR = 0;
  return {
    /** `calm` 0 = full float, 1 = hold still (used once the camera is close) */
    setCalm(v) { calm = v; },
    /** returns true when the diorama actually moved, so shadows can follow */
    tick(t) {
      /* Everything that drifts, drifts together.  The rocks left drifting on
       * their own while the island held still, and a rock that slides past a
       * lamp changes every shadow in the picture 鈥?which is a flicker with
       * a very small cause. */
      const k = 1 - calm;
      if (rocks) {
        rocks.rotation.y = t * 0.030 * k;
        rocks.position.y = Math.sin(t * 0.5) * 0.030 * k;
      }
      // the whole diorama breathes 鈥?this is what sells "a collectible model,
      // caught mid-float" rather than "a building in a city". It stops when
      // the camera is right in front of the machine: a scene that moves under
      // a locked-off close-up is what made the old build shimmer.
      root.position.y = Math.sin(t * 0.42) * 0.045 * k;
      root.rotation.y = Math.sin(t * 0.17) * 0.013 * k;
      const moved = Math.abs(root.position.y - lastY) > 1e-6
        || Math.abs(root.rotation.y - lastR) > 1e-6;
      lastY = root.position.y;
      lastR = root.rotation.y;
      return moved;
    },
  };
}
