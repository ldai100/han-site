// 🐉 Cloud Dragon: a Chinese dragon (龙) coiled around a pillar of auspicious clouds, playing with the
// flaming pearl. A display piece, sculpted from smooth shapes that melt together (see scripts/lib/sculpt.mjs).
//
// Anatomy, the way Chinese dragons are traditionally carved:
//   - a long serpent body covered in overlapping carp scales, with ridged belly plates underneath;
//   - a camel-like head: ruyi-shaped nose, open mouth with fangs and a curled tongue, bulging eyes under
//     flaming brows, ox ears, deer antlers, two long wavy whiskers, a beard and a flowing mane;
//   - four tiger-like legs: muscled shoulders and thighs, flame locks at the elbows, eagle feet with
//     jointed toes and hooked talons;
//   - a serrated fin crest down the back and a flame-shaped tail.
// Colors: 1 = body (the color the kid picks), 2 = gold (everything else, including the clouds).
// Coordinates: millimeters, z up, z = 0 is the bed; the viewer stands on the -y side; the head faces +x.
import { sub, dot, len, mix, clamp, unit, Sculpture, cells } from "../lib/sculpt.mjs";

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const scl = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const UP = [0, 0, 1];
// Rotate v about a unit axis by angle a (radians).
const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v); return [0, 1, 2].map((i) => v[i] * c + kv[i] * s + k[i] * kd * (1 - c)); };
// Two unit vectors square to d (and to each other).
const perp = (d, hint = UP) => { let a = cross(d, hint); if (len(a) < 1e-3) a = cross(d, [1, 0, 0]); a = unit(a); return [a, cross(a, d)]; };
// Catmull-Rom curve through points (any number of numbers each), n samples per span.
const spline = (pts, n) => {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, pts.length - 1)];
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push(p1.map((_, k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
};

export function cloudDragon() {
  const s = new Sculpture();
  const BT = 11; // top of the cloud base

  // A lock of hair or flame: a tapering, wavy, curling bundle of 3 twisted strands (the grooves between
  // the strands read as carved hair). bend = which way the tip curls; wave = sideways S-wiggle.
  const lock = (group, base, dir, l, r, { bend = UP, curl = 0.5, wave = 0.12, strands = 4, n = 9 } = {}) => {
    const d = unit(dir);
    let [n1, n2] = perp(d, bend);
    if (dot(n2, bend) < 0) n2 = scl(n2, -1);
    const path = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const along = l * t, lift = curl * l * 0.45 * Math.pow(t, 2.2), swing = wave * l * Math.sin(t * Math.PI * 1.6);
      // past 70% the tip rolls back on itself a little, like a flame curl
      const roll = curl * l * 0.18 * ss(0.7, 1, t);
      path.push({ p: add(add(add(base, d, along - roll), n2, lift), n1, swing), r: Math.max(0.35, r * Math.pow(1 - t, 0.6)), t });
    }
    if (strands === 1) { s.tube(group, path.map((q) => [...q.p, q.r]), 0.6); return; }
    // Strands side by side (a broad, flat lock), meeting at the tip, with a slight twist.
    for (let k = 0; k < strands; k++) {
      const pts = path.map((q) => {
        const spread = (k - (strands - 1) / 2) * q.r * 0.62 * (1 - q.t * 0.8), tw = q.t * 0.9;
        const off = add(scl(n1, Math.cos(tw)), n2, Math.sin(tw));
        return [...add(q.p, off, spread), Math.max(0.33, q.r * 0.6)];
      });
      s.tube(group, pts, 0.3);
    }
  };

  // ---------- body: 1½ turns around the cloud pillar, then the neck rising to the head ----------
  const spine = [];
  const T0 = -2 * Math.PI, T1 = Math.PI;
  for (let th = T0; th <= T1 + 1e-6; th += 0.045) {
    const tau = (th - T0) / (T1 - T0);
    const R = mix(37, 23.5, ss(0, 0.4, tau));
    const r = 0.9 + 7.7 * Math.sin(Math.min(tau / 0.42, 1) * Math.PI / 2) - 1.3 * ss(0.6, 1, tau);
    const u = clamp((tau - 0.1) / 0.9, 0, 1);
    const z = BT + r * 0.75 + 64 * (0.3 * u * u * (3 - 2 * u) + 0.7 * u);
    const o = [Math.cos(th), Math.sin(th), 0];
    spine.push({ p: [R * o[0], R * o[1], z], r, guide: unit([-o[0] * 0.3, -o[1] * 0.3, -1]), tau, th });
  }
  const H0 = [9, -11, 111];
  const end = spine[spine.length - 1], prev = spine[spine.length - 3];
  const neckCtl = [[...prev.p, prev.r], [...end.p, end.r], [-21, -10, 90, 7.1], [-14, -15, 99, 6.9], [-5, -15, 106, 6.5], [3, -13, 110, 6.2], [...H0, 6.2]];
  const neck = spline(neckCtl, 8).slice(9);
  neck.forEach((q, i) => spine.push({ p: q.slice(0, 3), r: q[3], guide: unit([mix(0.9, 0.3, i / neck.length), 0.15, -1]), tau: 1 + i / neck.length, neck: true }));
  let arc = 0;
  spine.forEach((q, i) => {
    const a = spine[Math.max(i - 1, 0)].p, b = spine[Math.min(i + 1, spine.length - 1)].p;
    q.t = unit(sub(b, a));
    q.belly = unit(sub(q.guide, scl(q.t, dot(q.guide, q.t))));
    q.side = cross(q.t, q.belly);
    if (i) arc += len(sub(q.p, spine[i - 1].p));
    q.s = arc;
  });
  s.tube("body", spine.map((q) => [...q.p, q.r]), 2.5);
  const nearestSpine = (target) => spine.reduce((a, b) => (len(sub(b.p, target)) < len(sub(a.p, target)) ? b : a));
  const atTau = (tau) => spine.reduce((a, b) => (Math.abs(b.tau - tau) < Math.abs(a.tau - tau) ? b : a));

  // Fin crest: curved serrated spines, big and small in turn, from behind the head to the tail.
  for (let i = 4, k = 0; i < spine.length - 22; i += 2, k++) {
    const q = spine[i], back = scl(q.belly, -1), h = (1.4 + q.r * 0.62) * (k % 2 ? 0.6 : 1);
    const base = add(q.p, back, q.r * 0.82);
    s.tube("fin", [[...base, Math.max(0.85, q.r * 0.2)], [...add(add(base, back, h * 0.6), q.t, -h * 0.25), Math.max(0.6, q.r * 0.11)], [...add(add(base, back, h), q.t, -h * 0.8), 0.3]], 0.6);
  }
  // Flame tail: locks fanning out from the tail tip.
  const tip = spine[0];
  for (const a of [-1, -0.55, -0.15, 0.25, 0.65, 1]) {
    const d = unit(add(add(scl(tip.t, -1), tip.side, a * 1.1), UP, 0.15));
    lock("flame", add(tip.p, tip.t, 2), d, 15 - Math.abs(a) * 4, 2.2, { bend: add(UP, tip.side, a), curl: 0.55, wave: 0.1 });
  }
  // Mane: flowing locks from the back of the head down the neck, longest at the top.
  for (let i = spine.length - 3, k = 0; i > spine.length - 46; i -= 4, k++) {
    const q = spine[i], back = scl(q.belly, -1), fall = i / spine.length;
    for (const sd of [-1, 1]) {
      const base = add(add(q.p, back, q.r * 0.5), q.side, sd * q.r * 0.5);
      const dir = add(add(scl(q.t, -1.5), back, 0.55), q.side, sd * 0.45);
      lock("mane", base, dir, 13 + 6 * fall + (k % 2) * 3, 2.5, { bend: back, curl: 0.75, wave: 0.12 * sd });
    }
  }

  // ---------- legs ----------
  // A tiger leg with an eagle foot. Joints: S shoulder/hip, E elbow/knee, W wrist/ankle.
  // r0 = thickness at the shoulder. flames = which way the elbow locks stream.
  const frameAx = (d, hint) => { const [a, b] = perp(d, hint); return [d, a, b]; };
  const limb = ({ S, E, W, r0, flames, out }) => {
    const d1 = unit(sub(E, S)), d2 = unit(sub(W, E)), l1 = len(sub(E, S)), l2 = len(sub(W, E));
    s.blob("leg", add(S, d1, l1 * 0.28), [l1 * 0.46, r0 * 1.25, r0 * 1.1], 2.5, frameAx(d1, out));    // shoulder muscle
    s.tube("leg", [[...S, r0], [...add(add(S, d1, l1 * 0.5), out, r0 * 0.15), r0 * 0.88], [...E, r0 * 0.62]], 2);
    s.blob("leg", E, [r0 * 0.75, r0 * 0.7, r0 * 0.7], 1.2);                                              // elbow
    s.tube("leg", [[...E, r0 * 0.6], [...add(E, d2, l2 * 0.3), r0 * 0.64], [...W, r0 * 0.42]], 1.5);   // forearm
    s.blob("leg", W, [r0 * 0.46, r0 * 0.46, r0 * 0.46], 0.8);                                            // wrist
    for (const [a, l] of [[-0.5, 10], [0, 13], [0.5, 10]]) lock("mane", add(E, flames, r0 * 0.3), rot(flames, d2, a), l, 2, { bend: out, curl: 0.8 });
    lock("mane", W, add(flames, d2, -0.3), 6, 1, { bend: out, curl: 0.5, strands: 1 });                // wrist tuft
  };
  // Eagle foot: palm at P, fingers forward along fwd, palm facing -up. curl = bend per knuckle (radians).
  const foot = ({ P, fwd, up, curl = 0.35, spread = 0.38, size = 1 }) => {
    const sideAx = unit(cross(fwd, up));
    s.blob("leg", add(P, fwd, 1.5 * size), [3.6 * size, 3.2 * size, 2.1 * size], 1.2, [fwd, sideAx, up]);
    const finger = (base, d0, segs, r) => {
      let p = base, d = d0, k = 0;
      for (const l of segs) {
        const ax = unit(cross(d, up));
        const q = add(p, d, l * size);
        s.tube("leg", [[...p, r * (1 - k * 0.12)], [...q, r * (0.92 - k * 0.12)]], 0.6);
        s.blob("leg", q, [r * 1.05, r * 1.05, r * 1.05], 0.4);                     // knuckle
        p = q; d = rot(d, ax, -curl); k++;
      }
      // hooked talon, continuing the curl
      const ax = unit(cross(d, up));
      const t1 = add(p, d, 1.6 * size), d3 = rot(d, ax, -0.7), t2 = add(t1, d3, 1.6 * size), t3 = add(t2, rot(d3, ax, -0.6), 1.3 * size);
      s.tube("claw", [[...p, r * 0.95], [...t1, r * 0.7], [...t2, r * 0.45], [...t3, 0.28]], 0.4);
    };
    for (let i = 0; i < 3; i++) {
      const a = (i - 1) * spread;
      finger(add(add(P, fwd, 3.2 * size), sideAx, (i - 1) * 2.1 * size), rot(fwd, up, a), [3.2, 2.6, 2.1], 1.35 * size);
    }
    finger(add(add(P, sideAx, 2.6 * size), fwd, -0.5 * size), rot(fwd, up, 1.9), [2.4, 1.8], 1.25 * size); // thumb, turned back
  };

  // Front legs grow just behind the head. The near one (viewer side) holds the pearl out under the chin;
  // the far one grips the top of the cloud pillar.
  const sh = nearestSpine([-6, -15, 105]);
  const SN = add(sh.p, sh.side, (dot(sh.side, [0, -1, 0]) > 0 ? 1 : -1) * sh.r * 0.7);
  const SF = add(sh.p, sh.side, (dot(sh.side, [0, -1, 0]) > 0 ? -1 : 1) * sh.r * 0.7);
  // Near arm: shoulder high, elbow dropped down and back, forearm rising, the hand turned up to cradle the pearl.
  const PEARL = [20, -40, 108], PR = 6;
  limb({ S: SN, E: [-6, -32.5, 91], W: [11, -38.5, 97], r0: 4.6, flames: unit([-1, -0.2, -0.4]), out: [0, -1, 0] });
  foot({ P: [14.5, -39.5, 99.5], fwd: unit([0.75, -0.1, 0.6]), up: unit([0.6, 0, -0.8]), curl: 0.55, spread: 0.55 });
  s.blob("pearl", PEARL, [PR, PR, PR], 0.5);
  // A ring of flame tongues licking up from behind the pearl, curling at the tips.
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.15 + i * 0.25), dir = [-Math.cos(a) * 0.55 - 0.35, Math.sin(a) * 0.15 + 0.35, 0.9 - Math.abs(i - 3) * 0.08];
    const base = add(PEARL, unit([-Math.cos(a) * 0.6 - 0.5, 0.45, Math.sin(a) * 0.9 - 0.1]), PR * 0.82);
    lock("flame", base, dir, 7 + (3 - Math.abs(i - 3)) * 1.8, 1.9, { bend: [Math.cos(a), 0, 0.3], curl: 0.9, wave: 0.22 * (i % 2 ? 1 : -1) });
  }
  // Far arm: bent at the elbow, the hand clutching the top of the cloud pillar.
  limb({ S: SF, E: [-7, 2, 97], W: [4, 8, 94], r0: 4.4, flames: unit([-1, 0.5, 0.2]), out: [0, 1, 0.2] });
  foot({ P: [8, 10, 90], fwd: unit([0.6, 0.6, -0.5]), up: unit([0.3, 0.3, 1]), curl: 0.6, spread: 0.45 });

  // Back legs, both from the front of the coil, crouched with both feet planted on the cloud base:
  // the near one forward and out, the far one back and in, by the pillar.
  const hp = atTau(0.5), o = unit([hp.p[0], hp.p[1], 0]), fw = unit([hp.t[0], hp.t[1], 0]);
  const at = (a, b, c) => add(add(add(hp.p, o, a), fw, b), UP, c);
  limb({ S: at(hp.r * 0.6, -1, -1), E: at(12, 9, -10), W: at(16, 1, BT + 6 - hp.p[2]), r0: 6.2, flames: unit(add(scl(fw, -1), UP, 0.4)), out: o });
  foot({ P: at(17, 5, BT + 3 - hp.p[2]), fwd: unit(add(fw, o, 0.3)), up: UP, curl: 0.3, spread: 0.45, size: 1.15 });
  limb({ S: at(hp.r * 0.1, -3, -hp.r * 0.6), E: at(2, -13, -16), W: at(-1, -16, BT + 6 - hp.p[2]), r0: 5.6, flames: unit(add(scl(fw, -1), UP, 0.6)), out: o });
  foot({ P: at(0, -14, BT + 3 - hp.p[2]), fwd: unit(add(fw, o, 0.15)), up: UP, curl: 0.3, spread: 0.45, size: 1.1 });

  // ---------- head (built in its own frame: a = forward, b = side, c = up) ----------
  // Proportions after classic Qing carvings: high forehead, bulging eyes under heavy brows, a long broad
  // snout ending in a flared ruyi nose, mouth gaping on a hinge below the eyes.
  const f = unit([1, -0.42, -0.32]), sd = unit(cross(f, UP)), up = cross(sd, f);
  const L = (a, b, c) => add(add(add(H0, f, a), sd, b), up, c);
  const AX = [f, sd, up];
  const OPEN = 0.62; // mouth opening (radians), the lower jaw swings down about a hinge under the eyes
  const J = (a, b, c) => L(5 + a * Math.cos(OPEN) + c * Math.sin(OPEN), b, -2 - a * Math.sin(OPEN) + c * Math.cos(OPEN));
  const JAX = [unit(sub(J(1, 0, 0), J(0, 0, 0))), sd, unit(sub(J(0, 0, 1), J(0, 0, 0)))];
  const B = (g, c, r, k, ax = AX) => s.blob(g, c, r, k, ax);
  B("head", L(3, 0, 3.5), [9, 7.8, 7.6], 3);                 // skull
  B("head", L(9, 0, 8.4), [6.5, 4.6, 3.2], 2);               // high forehead
  B("head", L(12.5, 0, 10.2), [2.6, 2.2, 2], 1);             // forehead knob
  B("head", L(13, 0, 2.8), [7, 6, 4.6], 2.5);                // snout, broad and flat-topped
  B("head", L(20, 0, 2.9), [6, 5, 3.8], 2);
  B("head", L(25.5, 0, 3.5), [4.5, 4.6, 3.6], 1.5);
  s.tube("head", [[...L(14, 0, 6.4), 2.2], [...L(25, 0, 6.3), 1.8]], 1.2);   // nose bridge
  B("head", L(29.5, 0, 5.2), [3.4, 6.8, 4.2], 1.2);          // ruyi nose pad
  B("head", L(28, 0, 8.6), [2.6, 3.6, 1.8], 0.8);
  B("head", J(7, 0, -2), [7.5, 5.6, 3.2], 2, JAX);           // lower jaw
  B("head", J(14, 0, -1.5), [6, 4.6, 2.6], 1.5, JAX);
  B("head", J(20, 0, -1), [3.6, 4.2, 2.8], 1, JAX);          // chin pad
  B("head", L(6, 0, -8), [8, 5.5, 3.5], 2);                  // throat
  s.tube("head", spline([[...J(3, 0, 0.6), 2.2], [...J(12, 0, 1.6), 1.9], [...J(19, 0, 3.2), 1.5], [...J(22, 0, 6.5), 1.1], [...J(20.5, 0, 9), 0.75]], 3), 0.8); // tongue, curling up
  for (const y of [1, -1]) {
    B("head", L(30, 4.3 * y, 6), [2.8, 2.6, 2.6], 0.8);                                   // nostril wing
    s.cut(L(32.3, 3.7 * y, 6.8), 1.4);                                                     // nostril
    s.tube("head", [[...L(9, 6.2 * y, -1.4), 1.6], [...L(17, 5.8 * y, -1.6), 1.5], [...L(24, 5.2 * y, -1.2), 1.4], [...L(29, 5.6 * y, 1.6), 1.5]], 0.8); // upper lip rim
    s.tube("head", [[...J(5, 5.3 * y, 0.2), 1.4], [...J(13, 4.6 * y, 0.5), 1.3], [...J(20.5, 3.9 * y, 0.8), 1.2]], 0.8); // lower lip rim
    // eyes: gold, bulging, with red pupils; heavy brow and lids
    s.tube("head", [[...L(8, 3.6 * y, 9.2), 2.7], [...L(15.5, 6.3 * y, 8.6), 2.2]], 1.2);   // brow
    B("eye", L(15, 6.4 * y, 5), [3.4, 2.8, 3.2], 0.5);
    B("head", L(17.9, 7.8 * y, 5.3), [1.1, 1.0, 1.7], 0.3);                                // pupil
    s.tube("head", [[...L(11.8, 7.2 * y, 7.6), 1.2], [...L(18, 7.2 * y, 7.2), 1.0]], 0.6);  // upper lid
    s.tube("head", [[...L(12.5, 7.3 * y, 2.4), 1.0], [...L(17.5, 7.1 * y, 2.4), 0.9]], 0.6); // lower lid
    B("head", L(6, 7.4 * y, -0.5), [6, 3.4, 5], 2);                                       // cheek
    s.tube("head", [[...L(3, 8 * y, 6.5), 2.3], [...L(-3, 11.5 * y, 8.5), 1.7], [...L(-8, 12.5 * y, 9.3), 0.5]], 1); // ox ear
    // teeth
    for (const a of [11, 13.5, 16, 18.5, 21, 23.5]) s.tube("claw", [[...L(a, 5.5 * y, -2.2), 0.95], [...L(a + 0.3, 5.3 * y, -4.5), 0.35]], 0.3);
    s.tube("claw", [[...L(26.3, 4.5 * y, -1.4), 1.6], [...L(26.7, 4.3 * y, -5), 1.1], [...L(25.6, 4.1 * y, -7.8), 0.35]], 0.4); // upper fang
    for (const a of [8, 11, 14, 17]) s.tube("claw", [[...J(a, 4.5 * y, 0.9), 0.9], [...J(a, 4.4 * y, 3), 0.35]], 0.3);
    s.tube("claw", [[...J(20.5, 3.6 * y, 1), 1.4], [...J(21, 3.6 * y, 4.4), 1], [...J(20, 3.4 * y, 7), 0.3]], 0.4); // lower fang
    // flaming brows and cheek fins
    lock("mane", L(15, 6.6 * y, 10), add(add(scl(f, -1), up, 0.9), sd, 0.45 * y), 13, 2.3, { bend: add(up, f, -0.3), curl: 0.8 });
    lock("mane", L(10.5, 5.5 * y, 11), add(add(scl(f, -1), up, 0.6), sd, 0.3 * y), 10, 1.5, { bend: up, curl: 0.8 });
    for (const [c, l, w] of [[3, 15, 0.9], [-1.5, 14, 1.1], [-5.5, 11, 1.2]]) lock("mane", L(4, 8 * y, c), add(add(scl(f, -1), sd, w * y), up, c * 0.06), l, 2.4, { bend: c > 0 ? up : scl(up, -1), curl: 0.75, wave: 0.08 * y });
    // whiskers: from the nose wings, out to the side, then streaming back in an S
    const wh = y > 0 // the near whisker sweeps up over the brow, the far one flows down and back (as in carvings)
      ? [[30.5, 6.4, 5, 1.35], [32.5, 10, 9, 1.2], [28, 12.5, 15, 1.08], [19, 13.5, 19, 0.98], [10, 15, 19.5, 0.9], [1, 17, 22, 0.8], [-7, 18, 26, 0.72], [-12, 16, 29.5, 0.62], [-11, 13, 32, 0.5]]
      : [[30.5, 6.4, 5, 1.35], [33, 12, 3, 1.2], [28.5, 17, -2, 1.08], [19, 20, -6, 0.98], [9, 22, -5, 0.9], [-1, 24, -8, 0.8], [-10, 25, -5, 0.72], [-15, 23, -1, 0.6], [-16, 20, 1.5, 0.5]];
    s.tube("whisker", spline(wh.map(([a, b, c, r]) => [...L(a, b * y, c), r]), 4), 0.5);
    // antlers: knobby base, a long beam sweeping back, three tines
    B("antler", L(5, 3.8 * y, 10), [2.8, 2.8, 2.2], 0.8);
    s.tube("antler", spline([[...L(5, 3.8 * y, 10.3), 2.3], [...L(0, 6 * y, 15.5), 2], [...L(-7, 8 * y, 20.5), 1.7], [...L(-15, 9 * y, 23.5), 1.35], [...L(-22, 8 * y, 25.5), 1], [...L(-27, 6 * y, 25), 0.55]], 3), 0.8);
    s.tube("antler", spline([[...L(0, 6 * y, 15.5), 1.4], [...L(3, 8 * y, 21.5), 1], [...L(1.5, 9.5 * y, 26), 0.5]], 3), 0.6);
    s.tube("antler", spline([[...L(-7, 8 * y, 20.5), 1.3], [...L(-6, 11 * y, 26.5), 0.9], [...L(-8.5, 12 * y, 30), 0.45]], 3), 0.6);
    s.tube("antler", spline([[...L(-15, 9 * y, 23.5), 1.1], [...L(-15, 12 * y, 28), 0.45]], 3), 0.5);
  }
  for (const b of [-2.4, 0, 2.4]) lock("mane", J(18, b, -3), add(scl(f, -0.8), up, -1), 12, 2.1, { bend: scl(f, -1), curl: 0.7, wave: 0.1 }); // beard
  for (const b of [-5, -2.5, 0, 2.5, 5]) lock("mane", L(-1, b, 8), add(add(scl(f, -1), up, 0.1), sd, b * 0.06), 16 + (b === 0 ? 3 : 0), 2.5, { bend: up, curl: 0.75, wave: 0.06 * b }); // crown

  // ---------- clouds ----------
  const puffs = []; // every cloud billow, for the carved scroll lines
  const puff = (c, r, face) => { s.blob("cloud", c, r, 3); puffs.push({ c, R: Math.max(...r), face: unit(face) }); };
  s.blob("cloud", [0, 0, 3], [50, 47, 8], 3);
  for (let i = 0; i < 14; i++) {
    const a = i * Math.PI * 2 / 14 + 0.3 * Math.sin(i * 2.3), dir = [Math.cos(a), Math.sin(a), 0];
    puff([41 * dir[0], 39 * dir[1], 6], [11.5, 11.5, 6.5], dir);
    if (i % 2) { // ruyi curl on the rim
      const c = [50.5 * dir[0], 48 * dir[1], 6.5], tg = [-dir[1], dir[0], 0], pts = [];
      for (let k = 0; k <= 16; k++) { const w = k / 16 * Math.PI * 2.4, rr = 5 * (1 - k / 20); pts.push([...add(add(c, tg, rr * Math.cos(w)), UP, rr * Math.sin(w)), 1.4 - k * 0.03]); }
      s.tube("cloud", pts, 0.6);
    }
  }
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.4, r = 22 + (i % 3) * 5; puff([r * Math.cos(a), r * Math.sin(a), 9], [9, 9, 4.5], [Math.cos(a) * 0.3, Math.sin(a) * 0.3, 1]); }
  for (let k = 0; k <= 10; k++) for (let j = 0; j < 3; j++) { // the pillar: billows stacked in a slow twist
    const a = k * 1.1 + j * 2.09, rad = 11.5 - k * 0.25, dir = [Math.cos(a), Math.sin(a), 0];
    puff([5.5 * dir[0], 5.5 * dir[1], 12 + k * 6.8], [rad, rad, 6.5], dir);
  }
  s.build();

  // ---------- surface detail ----------
  // Spine segments sorted into a coarse grid, to find the nearest body point quickly.
  const G = 6, segGrid = new Map();
  for (let i = 0; i < spine.length - 1; i++) {
    const a = spine[i].p, b = spine[i + 1].p, m = Math.max(spine[i].r, spine[i + 1].r) + 3;
    for (let x = Math.floor((Math.min(a[0], b[0]) - m) / G); x <= Math.floor((Math.max(a[0], b[0]) + m) / G); x++)
      for (let y = Math.floor((Math.min(a[1], b[1]) - m) / G); y <= Math.floor((Math.max(a[1], b[1]) + m) / G); y++)
        for (let z = Math.floor((Math.min(a[2], b[2]) - m) / G); z <= Math.floor((Math.max(a[2], b[2]) + m) / G); z++) {
          const key = `${x},${y},${z}`; if (!segGrid.has(key)) segGrid.set(key, []); segGrid.get(key).push(i);
        }
  }
  const nearest = (p) => {
    const list = segGrid.get(`${Math.floor(p[0] / G)},${Math.floor(p[1] / G)},${Math.floor(p[2] / G)}`);
    if (!list) return null;
    let best = 1e9, out = null;
    for (const i of list) {
      const a = spine[i], b = spine[i + 1], ab = sub(b.p, a.p), t = clamp(dot(sub(p, a.p), ab) / dot(ab, ab), 0, 1);
      const c = add(a.p, ab, t), d = len(sub(p, c));
      if (d < best) { best = d; const q = t < 0.5 ? a : b; out = { c, r: mix(a.r, b.r, t), belly: q.belly, side: q.side, s: mix(a.s, b.s, t) }; }
    }
    return out;
  };
  const GOLD = ["mane", "fin", "antler", "claw", "whisker", "eye", "flame", "cloud", "pearl"];
  const minOf = (g, ks) => { let m = 99; for (const k of ks) if (g[k] !== undefined && g[k] < m) m = g[k]; return m; };
  const onBody = (g) => (g.body ?? 99) <= Math.min(g.leg ?? 99, g.head ?? 99) + 0.5;
  const bellyOf = (p) => { const n = nearest(p); if (!n) return null; const d = sub(p, n.c); n.cos = dot(d, n.belly) / (len(d) || 1); n.d = d; return n; };

  // Carp scales: rows along the body, staggered; each scale's rounded free edge faces the tail and
  // stands proud of the scale under it.
  const LS = 2.5, LW = 2.7, A = 0.42;
  const scales = (n) => {
    const back = scl(n.belly, -1), v = Math.atan2(dot(n.d, n.side), dot(n.d, back)) * n.r;
    const U = n.s / LS, i0 = Math.floor(U);
    for (let i = i0 + 1; i >= i0 - 1; i--) {           // headward scales lie on top
      const V = v / LW + (i & 1) * 0.5, j0 = Math.floor(V);
      for (let j = j0 - 1; j <= j0 + 1; j++) {
        const du = (U - (i + 0.5)) * 1.05, dv = V - (j + 0.5), q = Math.hypot(du, dv);
        if (q < 0.74) return A * (0.25 + 0.75 * clamp(0.5 - du / 1.4, 0, 1)) - (q > 0.64 ? 0.12 : 0);
      }
    }
    return 0;
  };
  return {
    id: "dragon3d", title: "Cloud Dragon", sculpt: s, simplify: 0.05,
    description: "Multi-color Chinese dragon display piece: a long scaly dragon coiled around a pillar of golden clouds, playing with the flaming pearl. Color 1 = body, color 2 = gold clouds, pearl, belly, mane, fins, antlers, whiskers, claws and flames.",
    colors: [{ label: "Body (picked color)", hex: "#b91c1c" }, { label: "Gold clouds and details", hex: "#f5b82e" }],
    color: (p, g) => {
      const skin = minOf(g, ["body", "head", "leg"]), gold = minOf(g, GOLD);
      if (gold < skin - 0.15) return 1;
      if (!onBody(g)) return 0;
      const n = bellyOf(p);
      return n && n.cos > 0.3 ? 1 : 0;
    },
    detail: (p, d, g) => {
      if (Math.abs(d) > 1.2) return d;
      const skin = minOf(g, ["body", "head", "leg"]), gold = minOf(g, GOLD);
      if (gold < skin - 0.2) {
        if ((g.cloud ?? 99) > minOf(g, ["pearl", "mane", "flame", "fin", "antler", "claw", "whisker", "eye"]) + 0.2) return d;
        // cloud scrolls: a spiral line carved into each billow's face
        let best = null, bd = 1e9;
        for (const pf of puffs) { const e = len(sub(p, pf.c)) - pf.R; if (e < bd) { bd = e; best = pf; } }
        if (!best) return d;
        const q = sub(p, best.c), facing = dot(q, best.face) / (len(q) || 1);
        if (facing < 0.35) return d;
        const [e1, e2] = perp(best.face, Math.abs(best.face[2]) > 0.9 ? [1, 0, 0] : UP);
        const x = dot(q, e1), y = dot(q, e2), rr = Math.hypot(x, y) / best.R;
        if (rr > 0.85) return d;
        const ph = Math.atan2(y, x) / (Math.PI * 2) + rr * 2.3, fr = ph - Math.floor(ph);
        return d + 0.45 * ss(0.14, 0.03, Math.min(fr, 1 - fr)) * ss(0.85, 0.65, rr);
      }
      if (onBody(g)) {
        const n = bellyOf(p);
        if (n) {
          if (n.cos > 0.3) { const f = n.s / 2.4 - Math.floor(n.s / 2.4); return d - 0.4 * (1 - f) + 0.2 - (n.cos < 0.38 ? -0.25 : 0); } // belly plates, with a border
          return d - scales(n) + A * 0.5;
        }
      }
      if ((g.leg ?? 99) <= (g.head ?? 99)) { const [f1, f2] = cells(p, 1.15); return d + 0.2 * clamp((f2 - f1) * 3, 0, 1) - 0.1; } // small leg scales
      return d;
    },
  };
}
