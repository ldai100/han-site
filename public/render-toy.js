// Draws a toy's 3D model in its colors and returns a picture of it (used for order pictures).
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

// Multi-color models are STLs whose face "colors" are really labels: red = which part of the toy the
// face belongs to (0 = part 1, 1 = part 2, …) and green = a baked soft shadow (0 = none) that darkens
// the part's color in creases, so carved detail shows. paint() gives every part its picked color.
// `hexes` is one color per part (or one color for everything). Returns false for one-color models.
const toSrgb = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
const asList = (hexes) => (Array.isArray(hexes) ? hexes : [hexes]);
export function paint(geo, hexes) {
  const c = geo.attributes.color;
  if (!c) return false;
  if (!geo.userData.part) {
    const part = new Uint8Array(c.count), shade = new Float32Array(c.count);
    for (let i = 0; i < c.count; i++) {
      part[i] = Math.round(toSrgb(c.getX(i)) * 31);
      shade[i] = 1 - toSrgb(c.getY(i));
    }
    geo.userData = { part, shade }; // a fresh object: the cached model this was cloned from stays untouched
  }
  const list = asList(hexes).map((hex) => {
    const col = new THREE.Color(hex || "#9ca3af");
    return [toSrgb(col.r), toSrgb(col.g), toSrgb(col.b)];
  });
  const { part, shade } = geo.userData;
  for (let i = 0; i < c.count; i++) {
    const rgb = list[Math.min(part[i], list.length - 1)], s = shade[i];
    c.setXYZ(i, toLinear(rgb[0] * s), toLinear(rgb[1] * s), toLinear(rgb[2] * s));
  }
  c.needsUpdate = true;
  return true;
}

export function makeMaterial(geo, hexes) {
  if (paint(geo, hexes)) return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 });
  return new THREE.MeshStandardMaterial({ color: asList(hexes)[0], roughness: 0.55, metalness: 0.05 });
}

// Returns a Blob (PNG) of the model in the given colors (one per part), on a soft background.
export async function renderToyPicture(modelUrl, hexes, { size = 800, label = "", view } = {}) {
  const geo = prepareGeometry(await loadModel(modelUrl));
  const material = makeMaterial(geo, hexes);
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
    // A label with several color names can be long: shrink it until it fits.
    let px = Math.round(size / 26);
    ctx.font = `bold ${px}px system-ui, sans-serif`;
    while (px > 10 && ctx.measureText(label).width > size * 0.94) ctx.font = `bold ${--px}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(label, size / 2, size - size / 22);
  }

  renderer.dispose();
  material.dispose();
  geo.dispose();
  return new Promise((ok, fail) => out.toBlob((b) => (b ? ok(b) : fail(new Error("Couldn't make picture"))), "image/png"));
}
