import * as THREE from 'three';

// Read actual vertices, not rotated AABBs: a thin tilted envelope's AABB
// is 105 mm high even though the paper itself is only a few mm thick.
export function localVertices(object) {
  object.updateWorldMatrix(true, true);
  const inverse = object.matrixWorld.clone().invert();
  const points = [];
  object.traverse(o => {
    const a = o.geometry?.attributes.position;
    if (!a || o.userData.isOutline) return;
    const m = inverse.clone().multiply(o.matrixWorld);
    for (let i = 0; i < a.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m));
  });
  return points;
}

export function poseBounds(points, pitch = 0, scale = 1) {
  const box = new THREE.Box3();
  const c = Math.cos(pitch), s = Math.sin(pitch), v = new THREE.Vector3();
  for (const p of points) box.expandByPoint(v.set(p.x * scale,
    (p.y * c - p.z * s) * scale, (p.y * s + p.z * c) * scale));
  return box;
}

export function lowestPitch(points, scale = 1) {
  let result = { pitch: 0, box: poseBounds(points, 0, scale) };
  for (let deg = -90; deg <= 90; deg++) {
    const pitch = deg * Math.PI / 180;
    const box = poseBounds(points, pitch, scale);
    if (box.max.y - box.min.y < result.box.max.y - result.box.min.y) result = { pitch, box };
  }
  return result;
}

export function envelopeDock(points) {
  // Preserve as much of the original readable tilt as the 59 mm slot allows.
  let pitch = 0, box = poseBounds(points);
  while (box.max.y - box.min.y > .045 && pitch > -Math.PI / 2) {
    pitch -= Math.PI / 180;
    box = poseBounds(points, pitch);
  }
  // GLB: back plate front z=.305; sill y=1.088; lintel y=1.147.
  // Keep 4 mm clear of the decorative back plate; do not pretend it is a hole.
  const home = new THREE.Vector3(1.01, 1.113 - (box.min.y + box.max.y) / 2, .309 - box.min.z);
  const outside = home.clone();
  outside.z = .373 + points.reduce((r, p) => Math.max(r, p.length()), 0);
  return { pitch, box, home, outside };
}

export function productTransit(points, scale) {
  const { pitch, box } = lowestPitch(points, scale);
  // Measured tray floor .545, ceiling .691, open door hinge .684.
  const start = new THREE.Vector3(-.31, .552 - box.min.y, .342 - box.min.z);
  const outside = start.clone();
  // Entire full-size bounding sphere clears the open flap before any growth.
  const radius = points.reduce((r, p) => Math.max(r, p.length()), 0);
  outside.z = .72 + radius;
  return { pitch, box, start, outside, radius };
}
