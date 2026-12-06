import {cassetteLabelMaterial} from './cassette-label.js';
/**
 * goods.js — the products in the machine.
 *
 * The scene the user built is a real vending machine, not a shelf: behind
 * every product there is a *queue* of more, stacked back into the case the
 * way a spiral coil feeds them.  When something is bought the queue has to
 * step forward, and the back has to be filled again, or the case looks
 * picked-over.
 *
 * So a "slot" here is not one object but a line of them, and this module
 * hands the interaction layer that line rather than a single group.
 *
 * The geometry itself comes from the .blend.  Its object transforms are
 * already frozen into the meshes, which means the copies sit in the world
 * through their *geometry*, not through their node positions — so every copy
 * gets a pivot placed on its own centre.  Moving the pivot moves the copy;
 * turning the pivot turns it about its middle, which is what a product
 * tipping over in a chute has to do.
 */
import * as THREE from 'three';
import { softToonMaterial } from './toon.js';
import * as T from './textures.js';
import manifest from './manifest.json';

/** where the work's name goes on each kind of product */
const LABEL_SPEC = {
  book: { vertical: true, fw: 0.86, fh: 0.80 },
  tape: { vertical: false, fw: 0.84, fh: 0.62 },
  can: { vertical: false, fw: 0.80, fh: 0.46 },
  pouch: { vertical: false, fw: 0.82, fh: 0.54 },
  capsule: { vertical: false, fw: 0.50, fh: 0.32 },
};

/**
 * Group the product geometry out of the model into 25 queues.
 *
 * @param {THREE.Object3D} root   the loaded scene
 * @param {(r,c)=>object} workAt  the work in a given slot
 * @returns {{slots: Map, order: string[]}}
 */
export function buildProducts(root, workAt) {
  root.updateMatrixWorld(true);

  const byName = new Map();
  root.traverse((o) => { if (o.name) byName.set(o.name, o); });

  const stocks = manifest.stocks || {};
  const slots = new Map();
  const order = [];

  for (const code of Object.keys(manifest.slots)) {
    const slot = manifest.slots[code];
    const queue = stocks[code];
    if (!queue || !queue.length) continue;

    const copies = [];
    for (const entry of queue) {
      const src = byName.get(entry.name);
      if (!src) continue;
      const pivot = makePivot(root, src, code, entry.index);
      copies.push(pivot);
    }
    if (!copies.length) continue;

    /* how far apart the copies stand, front to back */
    let spacing = 0;
    for (let i = 0; i < copies.length - 1; i++) {
      spacing += copies[i].centre.z - copies[i + 1].centre.z;
    }
    spacing /= Math.max(1, copies.length - 1);

    const front = copies[0];
    const work = workAt(slot.row, slot.col);
    if (work) {
      front.pivot.userData.work = work;
      const label = makeWorkLabel(work, front.pivot);
      if (label) front.pivot.add(label);
    }

    const rec = {
      code,
      row: slot.row,
      col: slot.col,
      work,
      copies,
      master: front,
      front,
      spacing,
      restZ: copies.map((c) => c.centre.z),
      label: front.pivot.children.find((c) => c.userData.isWorkLabel) || null,
      taken: 0,
    };
    slots.set(code, rec);
    order.push(code);
  }

  return { slots, order };
}

/**
 * Put a pivot on a copy's own centre and hang the copy's geometry inside it.
 *
 * The geometry in the .blend already sits at its world position, and the
 * nodes carry no transform of their own.  So the pivot has to be placed at
 * the centre of the thing, and the copy's node has to be offset back by the
 * same amount — otherwise the copy would jump to the origin the moment it
 * was re-parented.
 */
function makePivot(root, src, code, index) {
  const bb = new THREE.Box3().setFromObject(src);
  const centre = bb.getCenter(new THREE.Vector3());

  const pivot = new THREE.Group();
  pivot.name = `stock_${code}_${index}`;
  pivot.position.copy(centre);
  root.add(pivot);
  pivot.updateMatrixWorld(true);
  pivot.attach(src);

  return { pivot, src, index, centre: centre.clone(), home: centre.clone() };
}

/**
 * A printed sticker carrying the work's name, sized to the product it sits
 * on and pushed just in front of the product's face.
 */
function makeWorkLabel(work, group) {
  group.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return null;

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const spec = LABEL_SPEC[work.kind] || LABEL_SPEC.can;

  const w = work.kind === 'tape' ? size.x * .59 : size.x * spec.fw;
  const h = work.kind === 'tape' ? w / 2.9 : size.z * spec.fh;

  let labelMap=T.workLabelTexture(work, { vertical: spec.vertical });
  if(work.kind==='tape'){
    labelMap.dispose();
    labelMap=new THREE.TextureLoader().load(new URL('img/cassette-titles-v106.png',document.baseURI).href);
    labelMap.colorSpace=THREE.SRGBColorSpace;
    // One fifth of the atlas, with transparent top/bottom margins removed by UVs.
    labelMap.repeat.set(.2,.46);labelMap.offset.set((Number(work.code[1])-1)*.2,.28);
    labelMap.anisotropy=4;
  }
  const geo = new THREE.PlaneGeometry(w, h);
  let mat = softToonMaterial({
    map: labelMap,
    roughness: 0.68,
    metalness: 0.0,
    emissive: 0x2a2418,
    emissiveIntensity: 0.35,
    cel: 0.45,
    transparent: true,
    alphaTest: 0.02,
    side: THREE.FrontSide,
  });

  if(work.kind==='tape'){
    mat.dispose();mat=cassetteLabelMaterial(labelMap);
  }
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  m.receiveShadow = true;
  m.userData.noOutline = true;
  m.userData.isWorkLabel = true;

  /* the machine faces +Z, so the sticker sits on the max-Z face */
  const front = group.worldToLocal(new THREE.Vector3(center.x, center.y, box.max.z + 0.0022));
  m.position.copy(front);
  if(work.kind==='tape')m.position.y+=size.y*.17;
  m.renderOrder = 2;
  return m;
}

/* ------------------------------------------------------------------ hero */

/**
 * The single large product that flies to the middle of the screen.  It is a
 * clone of the slot's real model, re-centred and scaled up, so what the
 * visitor receives is exactly what was in the machine.
 *
 * @param {object} work
 * @param {string} code
 * @param {object} slot   the queue, as buildProducts made it
 */
export function createHero(work, code, slot) {
  const g = new THREE.Group();
  g.name = 'hero';
  // Always clone the authored master copy (copies[0]) so recycled back-row copies never lose book-cover/book-page/can-bend rigs.
  const src = (slot?.master || slot?.front)?.pivot;
  if (!src) return g;

  const inner = src.clone(true);
  inner.position.set(0, 0, 0);
  inner.quaternion.identity();
  inner.scale.set(1, 1, 1);
  inner.userData.slot = { r: slot.row, c: slot.col };
  g.add(inner);

  inner.traverse((o) => {
    if (o.isMesh) {
      if (o.userData.mobileCulled) o.visible = true;
      o.castShadow = true; o.receiveShadow = true;
    }
  });

  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  const size = bb.getSize(new THREE.Vector3());
  const center = bb.getCenter(new THREE.Vector3());

  /* Re-centre on the product and scale it so its largest side lands at 0.40.
   *
   * The order matters: a node's matrix is T(position) * S(scale), so the
   * scale is applied to the *children* and the position is not scaled with
   * it.  Moving the group by -centre and then scaling leaves the product
   * at -centre + s * centre instead of s * (child - centre).
   */
  const maxDim = Math.max(size.x, size.y, size.z);
  const s = 0.40 / Math.max(maxDim, 1e-4);
  inner.scale.setScalar(s);
  inner.position.copy(center).multiplyScalar(-s);

  g.userData.work = work;
  g.userData.slot = { r: slot.row, c: slot.col };
  g.userData.isHero = true;
  return g;
}

/**
 * Step the queue forward: every copy moves up one place, and the back is
 * filled again with a fresh copy of the last one.
 *
 * @param {object} slot
 * @param {number} k   0 -> 1
 */
export function advanceQueue(slot, k) {
  if (!slot) return;
  const copies = slot.copies;
  for (let i = 1; i < copies.length; i++) {
    const c = copies[i];
    const prev = copies[i - 1];
    /* each copy takes the place of the one in front of it, a moment after
     * that one moved — a queue lets go in a wave, not all at once */
    const lag = Math.min(1, Math.max(0, k * (copies.length + 1) - i));
    const e = lag * lag * (3 - 2 * lag);
    c.pivot.position.z = c.home.z + (prev.home.z - c.home.z) * e;
  }
}

/**
 * Put a copy back where it came from.
 */
export function resetQueue(slot) {
  if (!slot) return;
  for (const c of slot.copies) {
    c.pivot.position.copy(c.home);
    c.pivot.quaternion.identity();
    c.pivot.visible = true;
  }
}

/* ----------------------------------------------------------------- props */

/**
 * The 100-yen coin.
 *
 * It goes in on its edge: a coin that drops flat into the slot is a coin
 * that would not fit, and the whole point of the little animation is that
 * it would.  So the disc stands up, its face across the machine, and rolls
 * the last centimetres into the slit.
 */
export function createCoin() {
  const geo = new THREE.CylinderGeometry(0.028, 0.028, 0.0035, 28);
  const m = new THREE.Mesh(geo, softToonMaterial({
    map: T.coinTexture(),
    roughness: 0.30,
    metalness: 0.70,
    cel: 0.35,
  }));
  m.material.emissive=new THREE.Color(0xffc65c);
  m.material.emissiveIntensity=2.8;
  /* the cylinder's axis runs along Y by default; standing it on edge means
   * turning it so the axis lies across the machine, and the face of the
   * coin points left and right */
  m.rotation.z = Math.PI / 2;
  m.castShadow = true;
  m.userData.isCoin = true;
  m.userData.noOutline = true;

  const g = new THREE.Group();
  g.add(m);
  g.userData.isCoin = true;
  return g;
}

/**
 * The letter that comes out of the postbox.
 *
 * The model is the user's own: a painted front, a plain back and a folded
 * seam.  It is taken out of the scene and cloned so the original can stay
 * hidden, and its centre is put on the group so the letter can be turned
 * about its middle.
 */
export function buildEnvelope(root, names) {
  const byName = new Map();
  root.traverse((o) => { if (o.name) byName.set(o.name, o); });

  const parts = names.map((n) => byName.get(n)).filter(Boolean);
  if (!parts.length) return null;

  /* the original stays in the box until it is needed */
  for (const p of parts) p.visible = false;

  const g = new THREE.Group();
  g.name = 'envelope';
  root.add(g);
  g.updateMatrixWorld(true);

  for (const p of parts) {
    const c = p.clone(true);
    c.visible = true;
    g.attach(c);
  }

  g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  if (bb.isEmpty()) return null;
  const centre = bb.getCenter(new THREE.Vector3());
  /* the geometry sits at its world position; the group has to sit on the
   * letter's middle instead */
  for (const c of g.children) c.position.sub(centre);

  g.position.copy(centre);
  g.userData.isLetter = true;
  g.userData.size = bb.getSize(new THREE.Vector3());
  /* the box the letter actually fills, so the caller can place it by
     measurement instead of by eye */
  g.userData.box = { min: bb.min.clone(), max: bb.max.clone() };
  /* the face of the letter that is on show — the clone inside the group, not
     the original still lying in the postbox: only this one moves with the
     letter, and the defocus is measured off it */
  g.userData.front = g.children[0] || parts[0];
  return g;
}
