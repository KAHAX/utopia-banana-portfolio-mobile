import * as THREE from 'three';

// Sample the actual support in its own coordinates. Concentric rings follow
// the silhouette, so a curved rim never inherits the steps of a square grid.
export function createFittedSnow(source, material) {
  const isPole = source.name === 'PoleShaft';
  const support = new THREE.Mesh(source.geometry, material);
  source.geometry.computeBoundingBox();
  const bounds = source.geometry.boundingBox;
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const vertices = source.geometry.attributes.position;
  let radius = size.x / 2;
  if (isPole) {
    // The shaft tapers. Only its top ring supports snow.
    radius = 0;
    for (let i = 0; i < vertices.count; i++) {
      if (vertices.getY(i) < bounds.max.y - .0001) continue;
      radius = Math.max(radius, Math.hypot(vertices.getX(i) - center.x, vertices.getZ(i) - center.z));
    }
  }

  const segments = isPole ? 48 : 80, rings = isPole ? 12 : 20;
  const bare = [], full = [], underside = [], faces = [];
  const ray = new THREE.Raycaster(), hits = [];
  ray.ray.direction.set(0, -1, 0);
  function point(r, a) {
    const c = Math.cos(a), s = Math.sin(a);
    const shoulder = Math.sqrt(Math.max(0, 1 - r*r));
    const outline = isPole ? .957+.015*Math.cos(2*a+.3)+.012*Math.sin(3*a)
      : .79+.066*Math.cos(a-.85)+.032*Math.sin(3*a+.5)+.015*Math.cos(5*a);
    const x = center.x + radius*outline*r*c;
    const z = center.z + radius*outline*r*s;
    const thickness = (isPole ? .068 : .077) * shoulder *
      (1 + r*(.20*c+.13*s) + .08*r*r*Math.cos(2*a+.4));
    ray.ray.origin.set(x, bounds.max.y+.1, z);
    hits.length=0;
    ray.intersectObject(support, false, hits);
    // The centre of the shade is the opening occupied by the gooseneck.
    const y = hits[0]?.point.y ?? bounds.max.y;
    const bed = y-.0025-.002*r*r;
    bare.push(x,bed,z);
    full.push(x,y+thickness-.001,z);
    underside.push(x,bed-.001,z);
  }
  point(0,0);
  for (let ring=1; ring<=rings; ring++) {
    // Denser samples near the curved lip.
    const r=Math.sin(ring/rings*Math.PI/2);
    for (let j=0; j<segments; j++) {
      point(r, j*2*Math.PI/segments);
      const a=1+(ring-1)*segments+j, b=1+(ring-1)*segments+(j+1)%segments;
      if (ring===1) faces.push(0,b,a);
      else faces.push(a-segments,b,a, a-segments,b-segments,b);
    }
  }
  const n=bare.length/3, topCount=faces.length;
  for(let i=0;i<topCount;i+=3)faces.push(n+faces[i],n+faces[i+2],n+faces[i+1]);
  for(let j=0;j<segments;j++){
    const a=n-segments+j,b=n-segments+(j+1)%segments;
    faces.push(a,b,b+n, a,b+n,a+n);
  }
  function surface(top) {
    const g=new THREE.BufferGeometry();
    g.setIndex(faces);
    g.setAttribute('position',new THREE.Float32BufferAttribute(top.concat(underside),3));
    g.computeVertexNormals();
    return g;
  }
  const geometry=surface(bare), grown=surface(full);
  geometry.morphAttributes.position=[grown.attributes.position];
  geometry.morphAttributes.normal=[grown.attributes.normal];
  geometry.computeBoundingSphere();
  grown.dispose();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='Snow volume on '+source.name;
  mesh.receiveShadow=true;
  mesh.userData.noOutline=true;
  mesh.userData.hit='snowRoof';
  return mesh;
}

