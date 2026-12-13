// 3D preview of the picked toy, in the picked color. Drag to spin it!
// Uses three.js from /vendor (no outside servers).
import * as THREE from "three";
import { STLLoader } from "/vendor/STLLoader.js";
import { OrbitControls } from "/vendor/OrbitControls.js";

const box = document.getElementById("preview");
const canvasBox = document.getElementById("preview-canvas");
const sizeText = document.getElementById("preview-size");
const fallback = document.getElementById("preview-fallback");

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
canvasBox.append(renderer.domElement);

const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(60, 120, 80);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.8);
fill.position.set(-80, 40, -60);
scene.add(fill);

const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 2.5;
controls.addEventListener("start", () => (controls.autoRotate = false)); // stop spinning once they grab it

const material = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.55, metalness: 0.05 });
const loader = new STLLoader();
const cache = new Map();
let mesh = null;
let current = null;

function resize() {
  const w = canvasBox.clientWidth;
  const h = canvasBox.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvasBox);

function load(url) {
  if (!cache.has(url)) {
    cache.set(url, new Promise((ok, fail) => loader.load(url, ok, undefined, fail)));
  }
  return cache.get(url);
}

function describeSize(geo) {
  const s = new THREE.Vector3();
  geo.boundingBox.getSize(s);
  const cm = (mm) => (mm / 10).toFixed(1).replace(/\.0$/, "");
  return `About ${cm(s.x)} × ${cm(s.z)} cm, ${cm(s.y)} cm thick`;
}

async function show({ model, hex }) {
  if (hex) material.color.set(hex);
  if (model === current) return;
  current = model;
  box.hidden = false;

  if (!model) {
    if (mesh) mesh.visible = false;
    canvasBox.hidden = true;
    fallback.hidden = false;
    sizeText.textContent = "3D model coming soon!";
    return;
  }
  try {
    const source = await load(model);
    if (model !== current) return; // they picked something else while it loaded
    const geo = source.clone();
    geo.rotateX(-Math.PI / 2); // printer files are Z-up; the screen is Y-up
    geo.computeBoundingBox();
    const center = new THREE.Vector3();
    geo.boundingBox.getCenter(center);
    geo.translate(-center.x, -center.y, -center.z);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    if (mesh) scene.remove(mesh);
    mesh = new THREE.Mesh(geo, material);
    scene.add(mesh);

    const r = geo.boundingSphere.radius;
    camera.position.set(r * 1.6, r * 1.5, r * 2.2);
    camera.near = r / 50;
    camera.far = r * 50;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.autoRotate = true;

    canvasBox.hidden = false;
    fallback.hidden = true;
    sizeText.textContent = describeSize(geo);
    resize();
  } catch {
    canvasBox.hidden = true;
    fallback.hidden = false;
    sizeText.textContent = "Couldn't load the 3D model.";
  }
}

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// shop.js tells us what to show.
document.addEventListener("toy-preview", (e) => show(e.detail));
if (window.lastToyPreview) show(window.lastToyPreview);
