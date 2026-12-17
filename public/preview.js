// 3D preview of the picked toy, in the picked color. Drag to spin it!
// Uses three.js from /vendor (no outside servers).
import * as THREE from "three";
import { OrbitControls } from "/vendor/OrbitControls.js";
import { loadModel, prepareGeometry, addLights, sizeText, renderToyPicture, frameCamera } from "/render-toy.js";

const box = document.getElementById("preview");
const canvasBox = document.getElementById("preview-canvas");
const sizeLine = document.getElementById("preview-size");
const fallback = document.getElementById("preview-fallback");

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
canvasBox.append(renderer.domElement);

const scene = new THREE.Scene();
addLights(scene);

const camera = new THREE.PerspectiveCamera(35, 1, 1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.enablePan = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 2.5;
controls.addEventListener("start", () => (controls.autoRotate = false)); // stop spinning once they grab it

const material = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.55, metalness: 0.05 });
let mesh = null;
let current = null;

function resize() {
  const w = canvasBox.clientWidth;
  const h = canvasBox.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(canvasBox);

async function show({ model, hex }) {
  if (hex) material.color.set(hex);
  if (model === current) return;
  current = model;
  box.hidden = false;

  if (!model) {
    if (mesh) mesh.visible = false;
    canvasBox.hidden = true;
    fallback.hidden = false;
    sizeLine.textContent = "3D model coming soon!";
    return;
  }
  try {
    const geo = prepareGeometry(await loadModel(model));
    if (model !== current) return; // they picked something else while it loaded
    if (mesh) scene.remove(mesh);
    mesh = new THREE.Mesh(geo, material);
    scene.add(mesh);

    resize();
    frameCamera(camera, geo.boundingSphere.radius, 1.1);
    controls.target.set(0, 0, 0);
    controls.autoRotate = true;

    canvasBox.hidden = false;
    fallback.hidden = true;
    sizeLine.textContent = sizeText(geo);
    resize();
  } catch {
    canvasBox.hidden = true;
    fallback.hidden = false;
    sizeLine.textContent = "Couldn't load the 3D model.";
  }
}

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});

// The "Order sent!" screen shows a picture of exactly what was ordered.
async function showOrderPicture({ model, hex, label }) {
  const img = document.getElementById("done-picture");
  img.hidden = true;
  if (!model) return;
  try {
    const blob = await renderToyPicture(model, hex, { size: 600, label });
    img.src = URL.createObjectURL(blob);
    img.hidden = false;
  } catch {}
}

// shop.js tells us what to show.
document.addEventListener("toy-preview", (e) => show(e.detail));
document.addEventListener("order-done", (e) => showOrderPicture(e.detail));
if (window.lastToyPreview) show(window.lastToyPreview);
