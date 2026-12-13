// Makes the simple starter 3D models (STL, millimeters, flat on the print bed).
// Run: npm run models   → writes public/models/star.stl and public/models/spinner.stl
//
// ✏️ Han: change the numbers below to change the shapes, then run it again.
import { writeFileSync, mkdirSync } from "node:fs";
import * as THREE from "three";
import { STLExporter } from "three/examples/jsm/exporters/STLExporter.js";

const OUT = new URL("../public/models/", import.meta.url);
mkdirSync(OUT, { recursive: true });

// A round hole as a clean polygon (no repeated points, so the mesh stays watertight).
function circlePath(x, y, r, segments = 64) {
  const p = new THREE.Path();
  for (let i = 0; i < segments; i++) {
    const a = -(i / segments) * Math.PI * 2; // clockwise, as holes should be
    const [px, py] = [x + r * Math.cos(a), y + r * Math.sin(a)];
    i ? p.lineTo(px, py) : p.moveTo(px, py);
  }
  p.closePath();
  return p;
}

function save(name, shape, thickness, bevel) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 48,
  });
  geo.translate(0, 0, bevel); // sit flat on the bed (z = 0)
  const stl = new STLExporter().parse(new THREE.Mesh(geo), { binary: true });
  writeFileSync(new URL(name, OUT), Buffer.from(stl.buffer));
  geo.computeBoundingBox();
  const s = new THREE.Vector3();
  geo.boundingBox.getSize(s);
  console.log(`${name}: ${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} mm`);
}

// ⭐ Star keychain: 5-point star with a hole for the key ring in the top arm.
{
  const OUTER = 28, INNER = 13, THICK = 4, HOLE_R = 2.4, HOLE_Y = 11;
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? INNER : OUTER;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    i ? star.lineTo(x, y) : star.moveTo(x, y);
  }
  star.closePath();
  star.holes.push(circlePath(0, HOLE_Y, HOLE_R));
  save("star.stl", star, THICK, 0.6);
}

// 🌀 Spinner ring: a gear-edged ring you can wear or spin on the table.
{
  const TEETH = 14, OUTER = 14, TOOTH = 1.6, HOLE_R = 8.5, THICK = 6;
  const ring = new THREE.Shape();
  const steps = TEETH * 16;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = OUTER - TOOTH + TOOTH * (0.5 + 0.5 * Math.cos(a * TEETH));
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    i ? ring.lineTo(x, y) : ring.moveTo(x, y);
  }
  ring.closePath();
  ring.holes.push(circlePath(0, 0, HOLE_R));
  save("spinner.stl", ring, THICK, 0.8);
}
