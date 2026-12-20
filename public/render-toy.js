// Draws a toy's 3D model in a color and returns a picture of it (used for order pictures).
// Same lighting as the shop preview, so the picture matches what the kid saw.
import * as THREE from "three";
import { STLLoader } from "/vendor/STLLoader.js";

const loader = new STLLoader();
const models = new Map();

export function loadModel(url) {
  if (!models.has(url)) {
    models.set(url, new Promise((ok, fail) => loader.load(url, ok, undefined, fail)));
  }
  return models.get(url);
}

// Printer files are Z-up; the screen is Y-up. Center the model on the origin.
export function prepareGeometry(source) {
  const geo = source.clone();
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const center = new THREE.Vector3();
  geo.boundingBox.getCenter(center);
  geo.translate(-center.x, -center.y, -center.z);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

export function addLights(scene) {
  // A clear main light from the upper front, a soft sky, and a rim light from behind: carved detail
  // (scales, fur) shows as light and shadow instead of washing out.
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.15));
  const sun = new THREE.DirectionalLight(0xfff4e0, 3.0);
  sun.position.set(70, 130, 90);
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xdbe7ff, 0.7);
  fill.position.set(-90, 30, 40);
  scene.add(fill);
  const rim = new THREE.DirectionalLight(0xffffff, 1.3);
  rim.position.set(-40, 90, -110);
  scene.add(rim);
}

// Put the camera at a high 3/4 view (most toys are flat, so look down on them), far enough back that the whole toy fits with some margin.
export function frameCamera(camera, radius, margin = 1.2, view = [1.1, 2.4, 1.7]) {
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const fitHeight = radius / Math.sin(halfFov);
  const fitWidth = radius / Math.sin(Math.atan(Math.tan(halfFov) * camera.aspect));
  const dist = Math.max(fitHeight, fitWidth) * margin;
  camera.position.set(...view).normalize().multiplyScalar(dist);
  camera.near = radius / 50;
  camera.far = dist + radius * 10;
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
}

export function sizeText(geo) {
  const s = new THREE.Vector3();
  geo.boundingBox.getSize(s);
  const cm = (mm) => (mm / 10).toFixed(1).replace(/\.0$/, "");
  return `About ${cm(s.x)} × ${cm(s.z)} cm, ${cm(s.y)} cm thick`;
}

// Multi-color models are STLs with face colors. Faces in the toy's main color come in as magenta
// (red and blue full); paint them the color the kid picked. Their green value, if any, is a baked
// soft shadow (0 = none): it darkens the picked color in creases, so carved detail shows.
// Returns false for ordinary one-color models.
const toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export function paint(geo, hex) {
  const c = geo.attributes.color;
  if (!c) return false;
  if (!geo.userData.main) {
    const main = [], shade = [];
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.99 && c.getZ(i) > 0.99 && c.getY(i) < 0.25) {
      main.push(i);
      shade.push(1 - toSrgb(c.getY(i)) * (31 / 15));
    }
    geo.userData.main = main;
    geo.userData.shade = shade;
  }
  const col = new THREE.Color(hex);
  const sr = toSrgb(col.r), sg = toSrgb(col.g), sb = toSrgb(col.b);
  const { main, shade } = geo.userData;
  for (let k = 0; k < main.length; k++) {
    const s = shade[k];
    if (s > 0.999) c.setXYZ(main[k], col.r, col.g, col.b);
    else c.setXYZ(main[k], toLinear(sr * s), toLinear(sg * s), toLinear(sb * s));
  }
  c.needsUpdate = true;
  return true;
}

export function makeMaterial(geo, hex) {
  if (paint(geo, hex)) return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 });
  return new THREE.MeshStandardMaterial({ color: hex, roughness: 0.55, metalness: 0.05 });
}

// Returns a Blob (PNG) of the model in the given color, on a soft background.
export async function renderToyPicture(modelUrl, hex, { size = 800, label = "", view } = {}) {
  const geo = prepareGeometry(await loadModel(modelUrl));
  const material = makeMaterial(geo, hex);
  const scene = new THREE.Scene();
  addLights(scene);
  scene.add(new THREE.Mesh(geo, material));

  const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
  // Flat toys (most of them) look small inside their bounding sphere from above, so zoom in a bit.
  const sz = geo.boundingBox.getSize(new THREE.Vector3());
  const flat = sz.y < 0.25 * Math.max(sz.x, sz.z) ? 0.86 : 1;
  frameCamera(camera, geo.boundingSphere.radius * flat, label ? 1.25 : 1.15, view);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  renderer.render(scene, camera);

  // Soft background + the model + an optional label at the bottom.
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const ctx = out.getContext("2d");
  const bg = ctx.createRadialGradient(size / 2, size * 0.4, size * 0.05, size / 2, size / 2, size * 0.75);
  bg.addColorStop(0, "#ffffff");
  bg.addColorStop(1, "#e0e7ff");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(renderer.domElement, 0, 0);
  if (label) {
    ctx.fillStyle = "#312e81";
    ctx.font = `bold ${Math.round(size / 26)}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, size / 2, size - size / 22);
  }

  renderer.dispose();
  material.dispose();
  geo.dispose();
  return new Promise((ok, fail) => out.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't make picture"))), "image/png"));
}
