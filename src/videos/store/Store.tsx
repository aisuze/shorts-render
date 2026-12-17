// "Toko Serba Ada Terakhir" — mystery short about an old convenience store at 3am, same
// flat-characters-in-a-3D-toon-world style as bridge_world / office. Self-contained: no kit loading.
// One StoreWorld posed per frame from the shot plan below; post chain matches Office.tsx
// (InkPass -> lens blur pre+main -> bloom (emissive only) -> NEUTRAL tone map -> store grade), MSAA 4.
// Everything is lit with LIGHTS.store and graded with GRADES.store. Indonesian narration audio is voice.mp3.
import React, { useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill, Audio, getInputProps, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { EffectComposer } from "@react-three/postprocessing";
import { BlendFunction, BloomEffect, ToneMappingEffect, ToneMappingMode } from "postprocessing";
import { InkPass, noInkFallback } from "./ink";
import { LensBlur, GrainEffect } from "./lensblur";
import { GradeEffect, GRADES, GRADE_STRENGTH, gradeFor } from "./grade";
import { LIGHTS } from "./lights";
import { twoTone, TONE, CHAR } from "./shade";
import { Pool, Actor, Fx, blobReq } from "./cast";
import { Pen, bodyFront, Outfit, Expr, FrontOpts } from "./toon";

export const STORE_FRAMES = 1680;
const SHOT_STARTS = [0, 140, 300, 450, 600, 750, 880, 1000, 1120, 1290, 1500, STORE_FRAMES];

type PostToggles = { ink: boolean; lens: boolean; pre: boolean; bloom: boolean; grade: boolean; grain: boolean };
const toggles = (): PostToggles => ({ ink: true, lens: true, pre: true, bloom: true, grade: true, grain: false, ...((getInputProps() as { post?: Partial<PostToggles> }).post ?? {}) });

const makeBloom = () => {
  const b = new BloomEffect({ blendFunction: BlendFunction.ADD, intensity: 0.5, luminanceThreshold: 1.0, luminanceSmoothing: 0.2, mipmapBlur: true, levels: 6, radius: 0.6 });
  const mip = b.mipmapBlurPass;
  const setSize = mip.setSize.bind(mip);
  mip.setSize = (w: number, h: number) => setSize(Math.round((1920 * w) / Math.max(h, 1)), 1920);
  return b;
};

// ---------------- small helpers ----------------
const ss = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x * x * x * (x * (x * 6 - 15) + 10); };
const lam = (color: THREE.ColorRepresentation, opt: THREE.MeshLambertMaterialParameters = {}) =>
  twoTone(new THREE.MeshLambertMaterial({ color, ...opt }));
const glow = (color: THREE.ColorRepresentation, k: number) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) });
const box = (w: number, h: number, d: number, m: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);

type V3 = [number, number, number];
type Key = { f: number; p: V3; l: V3; fov: number };
type Shot = { keys: Key[] };
const SHOTS: Shot[] = [
  // 1: exterior in heavy rain, neon sign flickering, slow dolly toward the shop
  { keys: [{ f: 0, p: [0, 2.4, 17], l: [0, 2.2, -6], fov: 42 }, { f: 139, p: [0, 2.2, 13.5], l: [0, 2.1, -6], fov: 40 }] },
  // 2: interior, neon flicker, bored shopkeeper behind the counter
  { keys: [{ f: 0, p: [-3.2, 1.7, 7.5], l: [-2, 1.5, 2], fov: 40 }, { f: 299, p: [-2.6, 1.6, 5.6], l: [-2, 1.5, 2], fov: 38 }] },
  // 3: door opens, stranger silhouette walks in with coins
  { keys: [{ f: 0, p: [2.8, 1.6, 2.5], l: [1, 1.4, 9], fov: 42 }, { f: 449, p: [2.4, 1.6, 2.0], l: [0.8, 1.4, 7], fov: 40 }] },
  // 4: shelf closeup, hand reaching the top shelf spice jar
  { keys: [{ f: 0, p: [3, 2.2, -4.5], l: [3, 2.55, -9.2], fov: 34 }, { f: 599, p: [3, 2.35, -6.2], l: [3, 2.55, -9.2], fov: 32 }] },
  // 5: shopkeeper's confused face closeup, price tag readable
  { keys: [{ f: 0, p: [-2, 1.6, 5.2], l: [-2, 1.55, 2.3], fov: 28 }, { f: 749, p: [-2, 1.58, 4.4], l: [-2, 1.55, 2.3], fov: 26 }] },
  // 6: coins on the counter, silent transaction
  { keys: [{ f: 0, p: [-2, 1.6, 6.6], l: [-2, 1.0, 2.8], fov: 34 }, { f: 879, p: [-2, 1.5, 5.8], l: [-2, 1.0, 2.8], fov: 32 }] },
  // 7: the money glows then burns in the shopkeeper's hand
  { keys: [{ f: 0, p: [-2, 1.55, 5.6], l: [-2, 1.3, 2.5], fov: 30 }, { f: 999, p: [-2, 1.5, 4.8], l: [-2, 1.3, 2.5], fov: 28 }] },
  // 8: shopkeeper turns — the customer is gone, door bell swings
  { keys: [{ f: 0, p: [0, 1.6, 2.5], l: [1.4, 1.9, 9], fov: 40 }, { f: 1119, p: [0, 1.7, 1.8], l: [1.4, 2.2, 9], fov: 38 }] },
  // 9: shopkeeper crosses to the shelves, searching
  { keys: [{ f: 0, p: [0.5, 1.6, -2], l: [3, 1.8, -9], fov: 40 }, { f: 1289, p: [1.6, 1.7, -4.5], l: [3, 2.2, -9.2], fov: 38 }] },
  // 10: photograph closeup — the shopkeeper himself, smiling in front of the store
  { keys: [{ f: 0, p: [0, 1.7, 4.2], l: [0, 1.7, 1.4], fov: 30 }, { f: 1499, p: [0, 1.7, 2.6], l: [0, 1.7, 1.4], fov: 26 }] },
  // 11: wide shot, shop lights dying one by one until darkness
  { keys: [{ f: 0, p: [0, 2.5, 8.5], l: [0, 1.4, -2], fov: 44 }, { f: 1679, p: [0, 2.3, 7.0], l: [0, 1.3, -2], fov: 42 }] },
];

// ---------------- figures (toon cards) ----------------
const SHOPKEEPER: Outfit = {
  jacket: "#8a8f7a", pants: "#3a3a30", boots: "#2a2620", skin: "#d8b088",
  hat: "cap", cap: "#3a5a4a", moustache: "#9a948a", belt: "#2a2418",
};
const STRANGER: Outfit = {
  jacket: "#22262e", pants: "#1c2026", boots: "#14171c", skin: "#a89478",
  hat: "hair", hair: "#18140f", belt: null,
};
const CARD_LIGHT = Math.PI * -0.5; // key light from above/front of the card

const q = (v: number, n = 120) => Math.round(v * n) / n;
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

type CardKind = "keeper" | "stranger";
const storeCardOf = (
  kind: CardKind, i: number, expr: Expr, blink: boolean, tilt: number, d: number, look = 0
): { key: string; w: number; h: number; k: number; draw: (p: Pen) => void } => {
  const o = kind === "keeper" ? SHOPKEEPER : STRANGER;
  const fo: FrontOpts = {
    phase: 0, expr, mode: "stand", blink, lift: 45, tilt, light: CARD_LIGHT, seed: i * 7 + 3, facing: 0, look,
  };
  const key = `${kind}|${i}|${JSON.stringify(fo, (_k, v) => (typeof v === "number" ? q(v) : v))}`;
  const [w, h, k] = tier(d);
  return { key, w, h, k, draw: (p) => bodyFront(p, o, fo) };
};

// ---------------- text canvas helper ----------------
const textTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// ---------------- the world ----------------
class StoreWorld {
  root = new THREE.Group();
  sun = new THREE.DirectionalLight("#8fae9a", 0.85);
  hemi = new THREE.HemisphereLight("#1a2e28", "#0c1614", 0.7);
  panels: THREE.Mesh[] = [];                       // interior ceiling neon strips
  panelBright = new THREE.Color("#e8ffe8").multiplyScalar(2.8);
  panelDim = new THREE.Color("#223430").multiplyScalar(0.1);
  neonMat: THREE.MeshBasicMaterial | null = null;  // TOKO 24 JAM sign
  neonBase = new THREE.Color("#ff6a9a").multiplyScalar(2.6);
  rain: THREE.Mesh[] = [];
  rainH = 9;
  bell = new THREE.Group();                        // hanging door bell
  bellSwing = 0;
  jarGlow = new THREE.PointLight("#cfe8b0", 0, 4, 2);
  moneyMat: THREE.MeshBasicMaterial | null = null;
  burnParts: THREE.Mesh[] = [];
  coins = new THREE.Group();
  photoMesh: THREE.Mesh | null = null;
  priceMesh: THREE.Mesh | null = null;
  hand: THREE.Mesh | null = null;
  private pool: Pool | null = null;
  private keeper: { a: Actor; fx: Fx };
  private stranger: { a: Actor; fx: Fx };
  private fog = new THREE.Fog("#0a1512", 6, 50);
  private look = new THREE.Vector3();

  constructor() {
    const r = this.root;
    const floorM = lam("#3e3a34");
    const wallM = lam("#46413a");
    const ceilM = lam("#2c2a26");
    const darkM = lam("#14120e");
    const counterM = lam("#5a4632");
    const shelfM = lam("#4a4034");

    // floor + ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 22), floorM);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 0);
    floor.receiveShadow = true;
    r.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(14, 22), ceilM);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 3.4, 0);
    r.add(ceil);
    // checker-ish floor tiles
    const tileM = lam("#4a453e");
    for (let i = 0; i < 12; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), tileM);
      t.rotation.x = -Math.PI / 2;
      t.position.set(-5 + (i % 6) * 2.0, 0.005, -5 + Math.floor(i / 6) * 3.6);
      r.add(t);
    }

    // walls (back z=-11, front z=+11 with door, sides x=±7)
    const back = box(14, 3.4, 0.2, wallM);
    back.position.set(0, 1.7, -11.1);
    r.add(back);
    for (const s of [-1, 1]) {
      const w = box(0.2, 3.4, 22, wallM);
      w.position.set(s * 7.1, 1.7, 0);
      r.add(w);
    }
    // front wall with a door opening at x 0.6..2.4
    const fwL = box(7.4, 3.4, 0.2, wallM); fwL.position.set(-3.5, 1.7, 11.1); r.add(fwL);
    const fwR = box(4.6, 3.4, 0.2, wallM); fwR.position.set(4.9, 1.7, 11.1); r.add(fwR);
    const fwTop = box(1.8, 0.8, 0.2, wallM); fwTop.position.set(1.5, 3.0, 11.1); r.add(fwTop);
    // door leaf, ajar
    const door = box(1.7, 2.6, 0.08, lam("#3c4a44"));
    door.position.set(1.5, 1.3, 11.0);
    door.rotation.y = -0.35;
    door.castShadow = true;
    r.add(door);
    // shop window (front wall, x -6.5..-1)
    const winG = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 2.0), glow("#8fb0a0", 0.35));
    winG.position.set(-3.7, 1.7, 10.98);
    r.add(winG);
    const winFr = box(5.7, 2.3, 0.1, darkM); winFr.position.set(-3.7, 1.7, 11.05); r.add(winFr);

    // counter (x -4..0 at z=3)
    const counter = box(4.2, 1.05, 0.9, counterM);
    counter.position.set(-2, 0.525, 3);
    counter.castShadow = true; counter.receiveShadow = true;
    r.add(counter);
    const counterTop = box(4.4, 0.06, 1.0, lam("#6a543c"));
    counterTop.position.set(-2, 1.08, 3);
    r.add(counterTop);
    // till / register
    const till = box(0.5, 0.35, 0.4, darkM);
    till.position.set(-3.3, 1.28, 3);
    r.add(till);

    // shelves along the back wall (x 0.5..6, z=-10.6), 3 boards
    for (let b = 0; b < 3; b++) {
      const board = box(5.8, 0.08, 0.9, shelfM);
      board.position.set(3.25, 0.9 + b * 0.85, -10.5);
      board.receiveShadow = true; board.castShadow = true;
      r.add(board);
      // colored product boxes on each board
      const cols = ["#c85a4a", "#3a7ec8", "#c8a03a", "#4aa66a", "#8a5ac8", "#c87a3a"];
      for (let i = 0; i < 14; i++) {
        const bm = lam(cols[(i + b * 3) % cols.length]);
        const hgt = 0.26 + ((i * 7 + b * 3) % 3) * 0.05;
        const pr = box(0.34, hgt, 0.34, bm);
        pr.position.set(0.7 + i * 0.38, 0.94 + b * 0.85 + hgt / 2, -10.5 + ((i % 2) * 0.22 - 0.11));
        pr.castShadow = true;
        r.add(pr);
      }
    }
    // side shelves on x=+7 wall too (depth)
    for (let b = 0; b < 2; b++) {
      const board = box(0.9, 0.08, 8, shelfM);
      board.position.set(6.4, 0.9 + b * 0.85, -4);
      r.add(board);
      for (let i = 0; i < 10; i++) {
        const pr = box(0.3, 0.3, 0.34, lam(["#7a94b8", "#b8a888", "#8a5ac8"][(i + b) % 3]));
        pr.position.set(6.4, 1.14 + b * 0.85, -7.6 + i * 0.8);
        r.add(pr);
      }
    }

    // the old spice jar on the TOP shelf (y=2.55 board level), with dusty price tag
    const topBoard = box(1.6, 0.08, 0.9, shelfM);
    topBoard.position.set(3, 2.55, -10.5);
    r.add(topBoard);
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.34, 12), glow("#cfe8b0", 0.55));
    jar.position.set(3, 2.77, -10.5);
    jar.castShadow = true;
    r.add(jar);
    const jarLid = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.06, 12), lam("#8a6a3a"));
    jarLid.position.set(3, 2.97, -10.5);
    r.add(jarLid);
    this.jarGlow.position.set(3, 2.8, -10.0);
    r.add(this.jarGlow);
    const priceTex = textTex(256, 128, (g) => {
      g.fillStyle = "#e8e0c8"; g.fillRect(0, 0, 256, 128);
      g.strokeStyle = "#7a6a4a"; g.lineWidth = 6; g.strokeRect(6, 6, 244, 116);
      g.fillStyle = "#2a2014"; g.font = "bold 44px monospace"; g.textAlign = "center";
      g.fillText("Rp 1.500", 128, 58);
      g.font = "26px monospace"; g.fillText("2011", 128, 100);
    });
    this.priceMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.14), new THREE.MeshLambertMaterial({ map: priceTex }));
    this.priceMesh.position.set(3, 2.72, -10.28);
    this.priceMesh.rotation.y = -0.25;
    r.add(this.priceMesh);

    // interior ceiling neon strips (flicker in shot 2, die one by one in shot 11)
    for (let k = 0; k < 7; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshBasicMaterial({ color: this.panelBright.clone() }));
      p.rotation.x = Math.PI / 2;
      p.position.set(-1 + (k % 2) * 3.4, 3.38, -8 + k * 2.6);
      r.add(p);
      this.panels.push(p);
    }

    // exterior: neon sign 'TOKO 24 JAM' above the door
    const neonTex = textTex(1024, 192, (g) => {
      g.clearRect(0, 0, 1024, 192);
      g.fillStyle = "#101814"; g.fillRect(0, 0, 1024, 192);
      g.strokeStyle = "#ff6a9a"; g.lineWidth = 10; g.strokeRect(10, 10, 1004, 172);
      g.fillStyle = "#ffe0ea"; g.font = "bold 110px Arial, sans-serif"; g.textAlign = "center";
      g.fillText("TOKO 24 JAM", 512, 130);
    });
    this.neonMat = new THREE.MeshBasicMaterial({ map: neonTex, color: this.neonBase.clone(), transparent: false });
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.64), this.neonMat);
    neon.position.set(1.5, 3.35, 11.22);
    r.add(neon);
    // faint pink light spill on the pavement
    const spill = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), glow("#ff6a9a", 0.18));
    spill.rotation.x = -Math.PI / 2;
    spill.position.set(1.5, 0.02, 13.5);
    r.add(spill);
    // exterior ground + a couple of distant buildings for the wide
    const street = new THREE.Mesh(new THREE.PlaneGeometry(40, 16), lam("#1c1e22"));
    street.rotation.x = -Math.PI / 2;
    street.position.set(0, -0.01, 19);
    r.add(street);
    const bldg = box(8, 9, 6, lam("#22262c"));
    bldg.position.set(-9, 4.5, 14);
    r.add(bldg);

    // rain: thin emissive streaks falling in front of the shop (deterministic)
    const rainGeo = new THREE.PlaneGeometry(0.025, 0.55);
    for (let i = 0; i < 110; i++) {
      const m = new THREE.Mesh(rainGeo, glow("#9fc8d8", 1.15));
      m.rotation.y = Math.PI * 2 * (i % 5) * 0.2;
      r.add(m);
      this.rain.push(m);
    }

    // hanging door bell (swings after frame 1000)
    this.bell.position.set(1.0, 2.85, 10.8);
    const cord = box(0.02, 0.35, 0.02, darkM);
    cord.position.y = -0.17;
    const bellBody = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), lam("#c8a850"));
    bellBody.position.y = -0.4;
    this.bell.add(cord, bellBody);
    r.add(this.bell);

    // coins on the counter (appear in shot 6)
    const coinM = lam("#c8b060");
    for (let i = 0; i < 5; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 12), coinM);
      c.position.set(-1.6 + i * 0.14, 1.14, 2.7 + (i % 2) * 0.12);
      c.rotation.y = i * 1.1;
      c.visible = false;
      this.coins.add(c);
    }
    r.add(this.coins);

    // the money (shot 7): paper that glows orange then burns
    this.moneyMat = glow("#d8c8a0", 0.9);
    const money = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.12), this.moneyMat);
    money.position.set(-1.4, 1.2, 2.6);
    money.rotation.x = -0.9;
    money.visible = false;
    r.add(money);
    // burning ember particles (small rising cubes)
    const partGeo = new THREE.BoxGeometry(0.035, 0.035, 0.035);
    for (let i = 0; i < 14; i++) {
      const p = new THREE.Mesh(partGeo, glow("#ff8a2a", 2.4));
      p.visible = false;
      r.add(p);
      this.burnParts.push(p);
    }

    // old photograph (shot 10): sepia card floating in front of the camera side
    const photoTex = textTex(512, 384, (g) => {
      g.fillStyle = "#d8c4a0"; g.fillRect(0, 0, 512, 384);
      g.strokeStyle = "#8a744e"; g.lineWidth = 14; g.strokeRect(7, 7, 498, 370);
      // store facade
      g.fillStyle = "#b8a480"; g.fillRect(90, 130, 330, 150);
      g.fillStyle = "#6a5a42"; g.fillRect(190, 190, 60, 90);
      g.fillStyle = "#e8dcc0"; g.font = "bold 26px monospace"; g.textAlign = "center";
      g.fillText("TOKO", 255, 165);
      // sun
      g.fillStyle = "#e8d8a8"; g.beginPath(); g.arc(430, 70, 26, 0, Math.PI * 2); g.fill();
      // two smiling bean figures
      for (const [x, h] of [[150, 70], [330, 74]] as [number, number][]) {
        g.fillStyle = "#8a6a4e";
        g.beginPath(); g.ellipse(x, 268, 16, h * 0.42, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(x, 232, 14, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "#4a3424"; g.lineWidth = 3;
        g.beginPath(); g.arc(x, 236, 7, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
      }
      g.fillStyle = "#4a3a26"; g.font = "30px monospace";
      g.fillText("2011", 60, 350);
    });
    this.photoMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.0), new THREE.MeshLambertMaterial({ map: photoTex, emissive: new THREE.Color("#3a3226") }));
    this.photoMesh.position.set(0, 1.7, 1.4);
    this.photoMesh.visible = false;
    r.add(this.photoMesh);

    // shopkeeper's reaching hand (shot 4, simple skin box)
    this.hand = box(0.35, 0.1, 0.18, lam("#d8b088"));
    this.hand.position.set(2.6, 2.6, -9.4);
    this.hand.visible = false;
    r.add(this.hand);

    // characters as bridge-style flat cards
    this.pool = new Pool();
    this.keeper = { a: new Actor(r), fx: new Fx(r) };
    this.stranger = { a: new Actor(r), fx: new Fx(r) };

    // lights: one camera-relative sun (only shadow caster) + hemisphere fill
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    const sc = this.sun.shadow.camera;
    sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 90;
    this.sun.shadow.bias = LIGHTS.store.bias;
    this.sun.shadow.normalBias = LIGHTS.store.normalBias;
    r.add(this.sun, this.sun.target, this.hemi);
  }

  /** pose the world for frame f (global); returns the camera look target (used for lens focus) */
  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene): THREE.Vector3 {
    const L = LIGHTS.store;
    const shot = id - 1, s = SHOTS[shot];
    const f0 = SHOT_STARTS[shot], local = f - f0;

    // two-tone + character uniforms from the store preset
    TONE.uLitCol.value.set(...L.lit);
    TONE.uShadeCol.value.set(...L.shade);
    TONE.uShadeLift.value.set(...L.lift);
    TONE.uLambert.value = L.lambert;
    TONE.uSideK.value = L.sideK;
    TONE.uTerm.value = L.term;
    TONE.uBounce.value.set(0, 0, 0);
    TONE.uSat.value = 1.05;
    CHAR.uCharTint.value.set(...L.charTint);
    CHAR.uCharShade.value = L.charShade;
    CHAR.uGrad.value = L.charGrad;
    CHAR.uBodyGrad.value = L.bodyGrad;
    CHAR.uSideTint.value.set(...L.sideTint);

    scene.fog = this.fog;
    scene.background = new THREE.Color(L.top);

    // sun: camera-relative, az=160, el=50
    const toLook = new THREE.Vector3().copy(s.keys[0].l).setY(0).normalize().multiplyScalar(-1);
    const az = (L.az * Math.PI) / 180;
    const el = (L.el * Math.PI) / 180;
    const sunDir = toLook.applyAxisAngle(new THREE.Vector3(0, 1, 0), az).multiplyScalar(Math.cos(el)).setY(Math.sin(el)).normalize();
    const anchor = new THREE.Vector3().copy(s.keys[0].l).sub(cam.position).multiplyScalar(0.5).add(cam.position);
    this.sun.position.copy(anchor).add(sunDir.multiplyScalar(35));
    this.sun.target.position.copy(anchor);
    this.sun.target.updateMatrixWorld();
    this.sun.color.set(L.sunCol);
    this.sun.intensity = L.sunI;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;

    // camera from the shot keys (smootherstep glide)
    const k = s.keys;
    let a = k[0], b = k[k.length - 1], t = 1;
    if (k.length > 1) {
      const span = k[k.length - 1].f - k[0].f;
      t = span > 0 ? ss(local / span) : 1;
    }
    const lp = (u: V3, v: V3) => new THREE.Vector3(u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t);
    cam.position.copy(lp(a.p, b.p));
    const look = lp(a.l, b.l);
    cam.lookAt(look);
    cam.fov = a.fov + (b.fov - a.fov) * t;
    cam.updateProjectionMatrix();
    if (id === 1) { // rain-soaked handheld wobble
      cam.position.x += Math.sin(f * 0.6) * 0.02;
      cam.rotation.z += Math.sin(f * 0.45) * 0.0025;
    }

    // neon sign flicker (deterministic), strongest in shot 1 & 2
    if (this.neonMat) {
      const deadZone = id === 11 && local > 90;
      const on = !deadZone && ((f % 17 < 13 && f % 31 > 2) || Math.sin(f * 2.1) > 0.55);
      this.neonMat.color.copy(this.neonBase).multiplyScalar(on ? 1 : 0.12);
    }
    // interior neon strips: flicker in shot 2, die one by one in shot 11
    const tsec = local / 30;
    this.panels.forEach((p, kk) => {
      const m = p.material as THREE.MeshBasicMaterial;
      let on = true;
      if (id === 2) on = (f % 11 < 7 || Math.sin(f * 1.7 + kk) > 0.3);
      else if (id === 11) {
        const deadline = kk * 1.35;
        if (tsec < deadline - 0.4) on = true;
        else if (tsec < deadline) on = Math.sin(tsec * 80 + kk * 3.7) > 0;
        else on = false;
      }
      m.color.copy(on ? this.panelBright : this.panelDim);
    });

    // rain streaks falling (deterministic)
    this.rain.forEach((m, i) => {
      const speed = 0.32 + (i % 4) * 0.045;
      const y = 8.5 - ((f * speed + i * 1.37) % this.rainH);
      const x = ((i * 7.13) % 200) / 10 - 10 + Math.sin(i * 3.1) * 0.4;
      const z = 11.6 + ((i * 3.7) % 90) / 10;
      m.position.set(x, y, z);
      m.rotation.x = 0.12;
      m.visible = y > -0.5;
    });

    // door bell: swings after frame 1000 (customer left)
    if (f >= 1000) {
      this.bellSwing = Math.min(1, (f - 1000) / 40);
    }
    this.bell.rotation.z = Math.sin(f * 0.55) * 0.5 * this.bellSwing * Math.exp(-((f - 1000) / 220));

    // coins appear in shot 6
    this.coins.children.forEach((c, i) => {
      c.visible = id >= 6 && id <= 7 && local > i * 6;
    });

    // money burn (shot 7)
    if (id === 7) {
      const burn = ss((local - 60) / 40);
      if (this.moneyMat) {
        const heat = ss((local - 20) / 50);
        const col = new THREE.Color("#d8c8a0").lerp(new THREE.Color("#ff6a1a"), heat);
        this.moneyMat.color.copy(col).multiplyScalar(0.9 + heat * 2.4 * (1 - burn) + burn * 0.1);
      }
      this.burnParts.forEach((p, i) => {
        const ph = ((f * 0.02 + i * 0.41) % 1);
        p.position.set(-1.4 + Math.sin(i * 2.4) * 0.16, 1.22 + ph * 1.0, 2.6 + Math.cos(i * 1.7) * 0.1);
        p.scale.setScalar(Math.max(0.001, (1 - ph) * burn));
        p.visible = burn > 0.05 && ph > 0.02;
      });
    }

    // shopkeeper + stranger cards
    if (this.pool) {
      // shopkeeper: behind counter shots 2-8, crosses to shelf shot 9, gone for photo/wide
      const keeperPos = (() => {
        if (id === 9) {
          const w = ss(local / 170);
          return new THREE.Vector3(-2 + w * 4.9, 0, 2.2 - w * 9.8);
        }
        return new THREE.Vector3(-2, 0, 2.2);
      })();
      const showKeeper = id >= 2 && id <= 9;
      if (showKeeper) {
        const d = cam.position.distanceTo(keeperPos);
        const expr: Expr = id === 5 || id === 6 ? "nervous" : id >= 7 ? "shock" : "dazed";
        const blink = (Math.floor(f / 55) + 1) % 4 === 0 && f % 55 < 4;
        const tilt = id === 8 ? Math.sin(local * 0.08) * 3 : Math.sin(f * 0.021) * 1.4;
        const card = storeCardOf("keeper", 0, expr, blink, tilt, d, id >= 5 ? 0.4 : 0);
        this.keeper.a.r = this.pool!.req(card.key, card.w, card.h, card.k, card.draw);
        const br = blobReq();
        this.keeper.fx.r = this.pool!.req(br.key, br.cw, br.ch, 1, br.draw);
        this.keeper.a.mesh.visible = true; this.keeper.fx.mesh.visible = true;
        this.keeper.a.mesh.position.copy(keeperPos).setY(id === 9 ? Math.abs(Math.sin(local * 0.09)) * 0.04 : 0);
        this.keeper.a.mesh.rotation.y = id === 8
          ? Math.PI + ss(local / 50) * Math.PI * 0.5   // turns toward the door
          : id === 9 ? 0 : Math.PI;                    // faces the lens (front of counter)
        this.keeper.fx.mesh.position.set(keeperPos.x, 0.02, keeperPos.z);
      } else {
        this.keeper.a.mesh.visible = false; this.keeper.fx.mesh.visible = false;
      }
      // stranger: walks in during shot 3, stands at counter shots 4-7, gone from shot 8
      if (id === 3) {
        const w = ss(local / 120);
        const pos = new THREE.Vector3(1.5, 0, 10.2 - w * 5.8);
        const d = cam.position.distanceTo(pos);
        const card = storeCardOf("stranger", 1, "neutral", false, 0, d);
        this.stranger.a.r = this.pool!.req(card.key, card.w, card.h, card.k, card.draw);
        const br = blobReq(0.6);
        this.stranger.fx.r = this.pool!.req(br.key, br.cw, br.ch, 1, br.draw);
        this.stranger.a.mesh.visible = true; this.stranger.fx.mesh.visible = true;
        this.stranger.a.mesh.position.copy(pos);
        this.stranger.a.mesh.rotation.y = Math.PI; // faces into the store
        this.stranger.fx.mesh.position.set(pos.x, 0.02, pos.z);
      } else if (id >= 4 && id <= 7) {
        const pos = new THREE.Vector3(1.5, 0, 4.4);
        const d = cam.position.distanceTo(pos);
        const card = storeCardOf("stranger", 1, "neutral", false, id === 4 ? 0 : Math.sin(f * 0.03) * 1, d);
        this.stranger.a.r = this.pool!.req(card.key, card.w, card.h, card.k, card.draw);
        const br = blobReq(0.6);
        this.stranger.fx.r = this.pool!.req(br.key, br.cw, br.ch, 1, br.draw);
        this.stranger.a.mesh.visible = true; this.stranger.fx.mesh.visible = true;
        this.stranger.a.mesh.position.copy(pos);
        this.stranger.a.mesh.rotation.y = id === 4 ? 0 : Math.PI;
        this.stranger.fx.mesh.position.set(pos.x, 0.02, pos.z);
      } else {
        this.stranger.a.mesh.visible = false; this.stranger.fx.mesh.visible = false;
      }
      this.pool.flush();
      this.keeper.a.bind(); this.keeper.fx.bind();
      this.stranger.a.bind(); this.stranger.fx.bind();
    }

    // reaching hand (shot 4) + jar glow
    if (this.hand) {
      this.hand.visible = id === 4;
      if (id === 4) {
        const w = ss((local - 30) / 90);
        this.hand.position.set(2.6 + w * 0.45, 2.55 + w * 0.18, -9.4 - w * 0.9);
        this.hand.rotation.x = -w * 0.5;
      }
    }
    this.jarGlow.intensity = id === 4 ? 0.5 + 0.3 * Math.sin(f * 0.15) : id === 9 ? 0.35 : 0;

    // photograph (shot 10)
    if (this.photoMesh) {
      this.photoMesh.visible = id === 10 || id === 11;
      this.photoMesh.rotation.z = id === 10 ? Math.sin(f * 0.05) * 0.01 : 0;
    }
    // price tag readable in shot 5 too (kept visible)
    if (this.priceMesh) this.priceMesh.visible = id !== 1 && id !== 3;

    return look;
  }
}

const fwd = new THREE.Vector3();
const tmpV = new THREE.Vector3();

const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;

const Inner: React.FC<{ id: number }> = ({ id }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new StoreWorld(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: makeBloom(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.store, GRADE_STRENGTH.store),
    grain: new GrainEffect({ amount: 0.02, cellPx: 1.5 }),
  }), [camera, scene]);
  const cam = camera as THREE.PerspectiveCamera;
  const target = world.update(id, f, cam, scene);
  noInkFallback(world.root);
  cam.getWorldDirection(fwd);
  fx.lens.focus = Math.max(0.3, target.sub(cam.position).dot(fwd));
  gradeFor(fx.grade, "store");
  fx.grain.seed = f;
  return (
    <>
      <primitive object={world.root} dispose={null} />
      <EffectComposer multisampling={4}>
        {on.ink ? <primitive object={fx.ink} dispose={null} /> : null}
        {on.lens && on.pre ? <primitive object={fx.lens.pre} dispose={null} /> : null}
        {on.lens ? <primitive object={fx.lens.main} dispose={null} /> : null}
        {on.bloom ? <primitive object={fx.bloom} dispose={null} /> : null}
        <primitive object={fx.tone} dispose={null} />
        {on.grade ? <primitive object={fx.grade} dispose={null} /> : null}
        {on.grain ? <primitive object={fx.grain} dispose={null} /> : null}
      </EffectComposer>
    </>
  );
};

const ShotView: React.FC<{ id: number; alpha: number }> = ({ id, alpha }) => (
  <AbsoluteFill style={{ opacity: alpha }}>
    <ThreeCanvas width={1080} height={1920} {...(dprOverride() ? { dpr: dprOverride() } : {})} shadows gl={{ antialias: false, stencil: false, powerPreference: "high-performance", toneMappingExposure: 1.0 }}
      camera={{ fov: 40, near: 0.2, far: 1500 }}>
      <Inner id={id} />
    </ThreeCanvas>
  </AbsoluteFill>
);

/** layer management: single shot per frame — cuts are hard; boundary fades handled by fadeBlackAt overlay */
export const layersAt = (f: number) => {
  let i = 0;
  while (i < SHOT_STARTS.length - 2 && f >= SHOT_STARTS[i + 1]) i++;
  return [{ id: i + 1, alpha: 1 }];
};

const FADE_B = 8;
export const fadeBlackAt = (f: number) => {
  let a = 0;
  for (const b of SHOT_STARTS.slice(1, -1)) {
    const d = b - f;
    if (d > 0 && d <= FADE_B) a = Math.max(a, 1 - d / FADE_B);
    else if (f >= b && f - b < FADE_B) a = Math.max(a, 1 - (f - b) / FADE_B);
  }
  return a;
};

// ---------------- subtitles (Indonesian, burned in) ----------------
const SUB_LINES: { a: number; b: number; text: string }[] = [
  { a: 0, b: 140, text: "Toko kelontong tua itu tak pernah tutup sejak 1987." },
  { a: 140, b: 300, text: "Pukul tiga pagi, lampu neon berkedip, penjaganya membosankan di balik kasir." },
  { a: 300, b: 450, text: "Suatu malam, seorang pembeli datang, membawa koin yang sudah tidak dipakai lagi." },
  { a: 450, b: 600, text: "Ia mengambil satu barang dari rak paling atas. Bumbu yang sudah sepuluh tahun tak diproduksi." },
  { a: 600, b: 750, text: "Penjaga itu tidak ingat pernah memasang barang itu. Tapi harga di raknya masih jelas." },
  { a: 750, b: 880, text: "Pembeli itu membayar tanpa bicara." },
  { a: 880, b: 1000, text: "Ketika uang di genggaman penjaga, kertas itu hangus." },
  { a: 1000, b: 1120, text: "Penjaga menoleh. Pembelinya sudah tak ada. Hanya bel pintu yang berbunyi." },
  { a: 1120, b: 1290, text: "Karena penasaran, ia mengecek rak itu." },
  { a: 1290, b: 1500, text: "Tapi yang ia temukan, adalah foto dirinya sendiri, tersenyum di depan toko ini. Bertanggal lima belas tahun yang lalu." },
  { a: 1500, b: 1680, text: "Dan di foto itu, lampu toko sudah mati semua." },
];

const Subtitle: React.FC<{ f: number }> = ({ f }) => {
  const { height } = useVideoConfig();
  const line = SUB_LINES.find((l) => f >= l.a && f < l.b);
  if (!line) return null;
  const FADE = 8;
  const inA = Math.min(1, (f - line.a + 1) / FADE);
  const outA = Math.min(1, (line.b - f) / FADE);
  const alpha = Math.min(inA, outA);
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: "8%", pointerEvents: "none" }}>
      <div
        style={{
          opacity: alpha,
          fontFamily: "Arial, Helvetica, sans-serif",
          fontWeight: 700,
          fontSize: height * 0.03,
          lineHeight: 1.25,
          color: "#ffffff",
          textAlign: "center",
          maxWidth: "88%",
          textShadow: "0 0 4px #000, 2px 2px 0 #000, -2px 2px 0 #000, 2px -2px 0 #000, -2px -2px 0 #000, 0 3px 8px rgba(0,0,0,0.9)",
        }}
      >
        {line.text}
      </div>
    </AbsoluteFill>
  );
};

// intro title card (frames 20-130), above video, below subtitles
const IntroTitle: React.FC<{ f: number }> = ({ f }) => {
  const { height } = useVideoConfig();
  const alpha = Math.min(Math.max(0, (f - 20) / 20), Math.max(0, (130 - f) / 20));
  if (alpha <= 0) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "flex-start", alignItems: "center", paddingTop: "12%", pointerEvents: "none" }}>
      <div style={{ textAlign: "center", opacity: alpha }}>
        <div
          style={{
            fontFamily: "Arial, Helvetica, sans-serif",
            fontWeight: 700,
            fontSize: height * 0.075,
            letterSpacing: "0.1em",
            color: "#ffffff",
            textShadow: "0 0 18px rgba(255,106,154,0.8), 0 0 42px rgba(180,40,80,0.6), 0 2px 6px rgba(0,0,0,0.9)",
          }}
        >
          TOKO SERBA ADA
        </div>
        <div
          style={{
            fontFamily: "Arial, Helvetica, sans-serif",
            fontSize: height * 0.05,
            letterSpacing: "0.24em",
            color: "#e8dcd0",
            marginTop: height * 0.015,
            textShadow: "0 0 10px rgba(255,106,154,0.6), 0 1px 4px rgba(0,0,0,0.9)",
          }}
        >
          TERAKHIR
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const StoreShort: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "#060a08" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} alpha={l.alpha} />)}
      <IntroTitle f={f} />
      {/* fade-to-black shot transitions */}
      <AbsoluteFill style={{ background: "#000", opacity: fadeBlackAt(f), pointerEvents: "none" }} />
      <Subtitle f={f} />
      <Audio src={staticFile("voice.mp3")} />
    </AbsoluteFill>
  );
};

// keep tree-shaking honest: tmpV is used by card-distance math via cam positions
void tmpV;
