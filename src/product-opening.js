import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, t) => {
  const k = clamp((t - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};
const easePage = (a, b, t) => {
  const k = clamp((t - a) / (b - a), 0, 1);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
const out = (k) => 1 - Math.pow(1 - k, 4);

const PAGE_COPY = [
  {
    header: 'UTOPIA BANANA · ARCHIVE',
    chapter: '01 / URBAN GRID & RHYTHM',
    lines: [
      'A street corner is rarely designed all at once. It accumulates',
      'through layers of asphalt, painted curbs, weathered enamel signs,',
      'and the quiet geometry of everyday objects left behind at dusk.',
      '',
      'When we translate a physical space into screen proportions, the',
      'grid becomes less of a cage and more of a musical stave—holding',
      'light, shadow, and typography in deliberate visual tension.',
      '',
      'Notes on proportion: keep margins generous, let headlines breathe,',
      'and allow small technical annotations to anchor the composition.',
    ],
    folio: '— 014 —',
  },
  {
    header: 'FIELD STUDIES · VOL. II',
    chapter: '02 / LIGHT ON PAPER & METAL',
    lines: [
      'Warm sodium streetlamps cut a narrow amber cone across cool',
      'indigo rain. Against that contrast, matte paper absorbs glow',
      'while brushed steel catches razor-thin highlights along its rim.',
      '',
      'Every edition in this cabinet began as a tactile experiment:',
      'folding paper dummies, measuring ink density under desk lamps,',
      'and testing how type reads when tilted forty degrees from view.',
      '',
      'Fig. 2.4 — Modular typographic spacing derived from vending',
      'machine price strips, ticket stubs, and nocturnal signage.',
    ],
    folio: '— 028 —',
  },
  {
    header: 'DESIGN MONOGRAPH · 2026',
    chapter: '03 / MOTION, DEPTH & SILENCE',
    lines: [
      'Good interaction feels unhurried. A cover lifts before the first',
      'leaf turns; a cassette settles into its deck before the tape rolls.',
      'These micro-delays give digital forms the weight of real matter.',
      '',
      'Between stillness and motion lies the space where curiosity lives.',
      'Small details—a printed folio, a faint gutter shadow, a slight',
      'curve along a turning page—reward anyone who looks closely.',
      '',
      'Colophon: set in humanist sans & monospace, printed on archival',
      'ivory stock, bound for the midnight corner portfolio machine.',
    ],
    folio: '— 042 —',
  },
];

const pageTextureCache = new Map();

function getBookPageTexture(variant = 0) {
  const idx = Math.abs(variant) % PAGE_COPY.length;
  if (pageTextureCache.has(idx)) return pageTextureCache.get(idx);
  if (typeof document === 'undefined') return null;

  const w = 512;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Warm archival paper stock
  ctx.fillStyle = '#f3ede0';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper fiber speckling
  ctx.fillStyle = 'rgba(110, 96, 76, 0.045)';
  for (let i = 0; i < 420; i++) {
    const px = ((i * 73 + idx * 131) % w);
    const py = ((i * 197 + idx * 59) % h);
    ctx.fillRect(px, py, 2, 1);
  }

  // Soft spine gutter shadow on left & subtle outer edge shading on right
  const gutter = ctx.createLinearGradient(0, 0, 56, 0);
  gutter.addColorStop(0, 'rgba(38, 30, 22, 0.24)');
  gutter.addColorStop(0.45, 'rgba(38, 30, 22, 0.06)');
  gutter.addColorStop(1, 'rgba(38, 30, 22, 0)');
  ctx.fillStyle = gutter;
  ctx.fillRect(0, 0, 56, h);

  const spec = PAGE_COPY[idx];
  const left = 54;
  const right = w - 42;

  // Running header & hairline rule
  ctx.fillStyle = 'rgba(42, 38, 34, 0.56)';
  ctx.font = '600 13px monospace';
  ctx.fillText(spec.header, left, 56);
  ctx.strokeStyle = 'rgba(42, 38, 34, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, 68);
  ctx.lineTo(right, 68);
  ctx.stroke();

  // Chapter heading
  ctx.fillStyle = '#201d1a';
  ctx.font = '700 21px Georgia, serif';
  ctx.fillText(spec.chapter, left, 114);

  // Accent bar
  ctx.fillStyle = '#c84b31';
  ctx.fillRect(left, 128, 36, 3);

  // Small editorial body text
  ctx.fillStyle = 'rgba(34, 30, 26, 0.84)';
  ctx.font = '14px Georgia, serif';
  let y = 166;
  for (const line of spec.lines) {
    if (line) ctx.fillText(line, left, y);
    y += line ? 23 : 14;
  }

  // Editorial mini-figure box in lower third
  const boxY = Math.max(y + 18, 468);
  ctx.strokeStyle = 'rgba(42, 38, 34, 0.24)';
  ctx.strokeRect(left, boxY, right - left, 136);
  ctx.fillStyle = 'rgba(42, 38, 34, 0.05)';
  ctx.fillRect(left + 1, boxY + 1, right - left - 2, 134);

  // Simple architectural/grid line art inside the figure box
  ctx.strokeStyle = 'rgba(42, 38, 34, 0.35)';
  ctx.beginPath();
  for (let gx = left + 32; gx < right - 16; gx += 36) {
    ctx.moveTo(gx, boxY + 16);
    ctx.lineTo(gx, boxY + 120);
  }
  for (let gy = boxY + 34; gy < boxY + 120; gy += 32) {
    ctx.moveTo(left + 16, gy);
    ctx.lineTo(right - 16, gy);
  }
  ctx.stroke();
  ctx.fillStyle = '#c84b31';
  ctx.beginPath();
  ctx.arc(left + 110 + idx * 45, boxY + 66, 18, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(42, 38, 34, 0.58)';
  ctx.font = '11px monospace';
  ctx.fillText(`FIG. 0${idx + 1} · PRINTED SPREAD / ARCHIVAL EDITION`, left, boxY + 156);

  // Footer folio
  ctx.fillStyle = 'rgba(42, 38, 34, 0.55)';
  ctx.font = '12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(spec.folio, w * 0.5, h - 42);
  ctx.textAlign = 'left';

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false; // glTF book-page UVs use top-left origin (V=0 at top)
  // Mirror U horizontally so text reads left-to-right on the opened inner page spread.
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(-1, 1);
  tex.offset.set(1, 0);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  pageTextureCache.set(idx, tex);
  return tex;
}

function applyPrintedPageMaterial(leafMeshes, pageIndex) {
  const tex = getBookPageTexture(pageIndex);
  if (!tex) return;
  for (const mesh of leafMeshes) {
    if (!mesh.isMesh || mesh.userData.printedPageApplied) continue;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    mesh.material = mat;
    mesh.userData.printedPageApplied = true;
  }
}

// Each pose is a reversible function of progress. The same meshes survive travel.
export function createOpening(hero, kind) {
  hero.updateWorldMatrix(true, true);
  const parts = [];
  hero.traverse((o) => { if (o.isMesh && !o.userData.isOutline) parts.push(o); });
  const labels = parts.filter((o) => o.userData.isWorkLabel);
  const rigs = [];
  const invHero = new THREE.Matrix4().copy(hero.matrixWorld).invert();
  const matrix = (o) => new THREE.Matrix4().copy(invHero).multiply(o.matrixWorld);
  const box = (o) => {
    o.updateWorldMatrix(true, false);
    o.geometry.computeBoundingBox();
    return o.geometry.boundingBox.clone().applyMatrix4(matrix(o));
  };
  const action = (a) => parts.filter((o) => o.userData.utopiaAction === a);
  const hinge = (o, fallback) => (
    o.userData.utopiaHinge
      ? new THREE.Vector3().fromArray(o.userData.utopiaHinge).applyMatrix4(matrix(o))
      : fallback
  );

  function pivot(objects, point, axis, angle, start, end, opts = {}) {
    if (!objects.length) return;
    const g = new THREE.Group();
    hero.add(g);
    g.position.copy(point);
    g.updateWorldMatrix(true, false);
    objects.forEach((o) => g.attach(o));
    rigs.push({
      g,
      basePos: point.clone(),
      objects,
      axis,
      angle,
      start,
      end,
      scale: Boolean(opts.scale),
      archLift: Number(opts.archLift) || 0,
      zBias: Number(opts.zBias) || 0,
      isPage: Boolean(opts.isPage),
    });
  }

  const x = new THREE.Vector3(1, 0, 0);
  const y = new THREE.Vector3(0, 1, 0);
  const z = new THREE.Vector3(0, 0, 1);

  if (kind === 'book') {
    const cover = action('book-cover');
    const b = new THREE.Box3();
    cover.forEach((o) => b.union(box(o)));
    // Open hardcover first to a natural 138deg resting angle so leaves never clip through it.
    if (cover.length) {
      const coverHinge = hinge(cover[0], new THREE.Vector3(b.max.x, b.min.y, b.max.z));
      pivot(cover, coverHinge, y, 2.42, 0.06, 0.42, { archLift: 0.002 });
    }
    // Sort leaves cleanly by index, apply printed book text, and fan them with non-clipping spacing & lift.
    const leaves = new Map();
    for (const o of action('book-page')) {
      const i = Number(o.userData.utopiaIndex) || 0;
      if (!leaves.has(i)) leaves.set(i, []);
      leaves.get(i).push(o);
    }
    const sortedLeaves = [...leaves.entries()].sort((a, b2) => a[0] - b2[0]);
    const totalLeaves = Math.max(1, sortedLeaves.length);
    sortedLeaves.forEach(([, leaf], idx) => {
      applyPrintedPageMaterial(leaf, idx);
      const lb = box(leaf[0]);
      const leafHinge = hinge(leaf[0], new THREE.Vector3(lb.max.x, lb.min.y, lb.max.z));
      const start = 0.24 + idx * (0.42 / totalLeaves);
      const end = Math.min(0.98, start + 0.30);
      const targetAngle = 2.26 - idx * 0.085;
      pivot(leaf, leafHinge, y, targetAngle, start, end, {
        isPage: true,
        archLift: 0.0045 + idx * 0.0005,
        zBias: (totalLeaves - idx) * 0.0009,
      });
    });
  } else if (kind === 'tape') {
    const spools = parts.filter((o) => /S3 ivory spool/.test(o.name));
    for (const spool of spools) {
      const c = box(spool).getCenter(new THREE.Vector3());
      const members = parts.filter(
        (o) => /S3 (ivory spool|wound magnetic tape|spindle tooth|spindle aperture)/.test(o.name)
          && spools.every(
            (other) => box(o).getCenter(new THREE.Vector3()).distanceToSquared(c)
              <= box(o).getCenter(new THREE.Vector3()).distanceToSquared(box(other).getCenter(new THREE.Vector3())) + 1e-10,
          ),
      );
      pivot(members, c, z, Math.PI * 8, 0, 1);
    }
  } else if (kind === 'can') {
    // Blender-authored morph bends only the free loop; the rivet stays fixed.
    for (const o of action('can-bend')) {
      const index = o.morphTargetDictionary?.Tab_Bend;
      if (index !== undefined) rigs.push({ morph: o, index, start: 0.32, end: 0.9 });
    }
  } else if (kind === 'pouch') {
    const body = parts.filter((o) => !o.userData.isWorkLabel);
    const b = new THREE.Box3();
    body.forEach((o) => b.union(box(o)));
    pivot(body, b.getCenter(new THREE.Vector3()), z, 0, 0.06, 0.9, { scale: true });
  } else if (kind === 'capsule') {
    const top = action('capsule-top');
    const dome = top.find((o) => /clear capsule dome/.test(o.name));
    if (dome) {
      const b = box(dome);
      pivot(top, new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, b.min.z), x, -1.85, 0, 1);
    }
  }

  const api = {
    duration: kind === 'book' ? 1.55 : kind === 'can' ? 1.35 : 1.1,
    progress: 0,
    count: rigs.length,
    tick(t) {
      const p = clamp(t, 0, 1);
      api.progress = p;
      for (const label of labels) label.visible = p < 0.015;
      for (const r of rigs) {
        if (r.morph) {
          r.morph.morphTargetInfluences[r.index] = smooth(r.start, r.end, p);
          continue;
        }
        const k = kind === 'capsule'
          ? out(p)
          : kind === 'book'
            ? easePage(r.start, r.end, p)
            : smooth(r.start, r.end, p);
        r.g.quaternion.setFromAxisAngle(r.axis, r.angle * k);
        if (r.archLift || r.zBias) {
          const arc = Math.sin(Math.PI * k) * r.archLift;
          r.g.position.set(r.basePos.x, r.basePos.y, r.basePos.z + r.zBias * k + arc);
        }
        r.g.scale.set(1, 1, r.scale ? 1 - 0.78 * k : 1);
        if (r.isPage) {
          for (const o of r.objects) o.visible = p > 0.03;
        }
      }
    },
    reset() { api.tick(0); },
    facing(t, mix = 0) {
      const k = smooth(0, 0.25, t);
      return {
        weight: k,
        yaw: kind === 'book' ? Math.PI / 5 : kind === 'can' ? 0 : null,
        pitch: kind === 'can' ? 0.48 * (1 - mix) : kind === 'book' ? 0.06 : null,
      };
    },
  };
  return api;
}
