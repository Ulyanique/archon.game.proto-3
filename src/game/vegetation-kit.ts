// Растительность через призм: всё из плоскостей/ примитивов, но с реальными силуэтами.
import * as THREE from 'three';

// Плющ — плоскость с текстурой листьев (пока однотонная, но с cutout)
export function ivyPlane(w: number, h: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(w, h);
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a5a2a, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 1 });
  const m = new THREE.Mesh(geo, mat);
  // рваный край через вершины
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) + (Math.random() - 0.5) * 0.08);
  pos.needsUpdate = true;
  return m;
}

export function weedCluster(scale = 1): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x4a6a2a, side: THREE.DoubleSide, alphaTest: 0.4, roughness: 1 });
  for (let k = 0; k < 3; k++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.35 * scale, 0.55 * scale), mat);
    p.position.set((Math.random() - 0.5) * 0.3, 0.28 * scale, (Math.random() - 0.5) * 0.2);
    p.rotation.y = Math.random() * Math.PI; p.rotation.x = 0.1; g.add(p);
    const p2 = p.clone(); p2.rotation.y += Math.PI / 2; g.add(p2);
  }
  return g;
}

export function mossPatch(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CircleGeometry(0.5 + Math.random() * 0.4, 6), new THREE.MeshStandardMaterial({ color: 0x354a2a, roughness: 1, transparent: true, opacity: 0.85 }));
  m.rotation.x = -Math.PI / 2;
  return m;
}
