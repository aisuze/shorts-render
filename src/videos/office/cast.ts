// Office cast as lit flat character cards (bridge-style): a canvas pool keeps one canvas per distinct drawing,
// each character is a yaw-only billboard (Actor) shaded by cardShade() (CHAR uniforms from shade.ts / LIGHTS.night),
// with a multiply contact blob under the feet. Cards and blobs live on the NOINK layer.
// Decoupled from bridge: no story.ts import; drawings use toon.ts (generic 2D cartoon API) only.
import * as THREE from "three";
import { Pen, bodyFront, Outfit, Expr, FrontOpts } from "./toon";
import { cardShade, blobMaterial } from "./cardshade";
import { NOINK } from "./ink";

// ---------------- canvas pool ----------------
type Entry = { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; w: number; h: number };
export type Req = { key: string; w: number; h: number; k: number; draw: (p: Pen) => void; tex?: THREE.CanvasTexture };
const makeEntry = (w: number, h: number): Entry => {
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  return { cv, tex, w, h };
};
export class Pool {
  private live = new Map<string, Entry>();
  private free: Entry[] = [];
  private reqs: Req[] = [];
  req(key: string, w: number, h: number, k: number, draw: (p: Pen) => void) {
    const r: Req = { key: `${w}x${h}|${key}`, w, h, k, draw };
    this.reqs.push(r);
    return r;
  }
  flush() {
    const want = new Map<string, Req[]>();
    for (const r of this.reqs) { const l = want.get(r.key); if (l) l.push(r); else want.set(r.key, [r]); }
    for (const [key, e] of this.live) if (!want.has(key)) { this.live.delete(key); this.free.push(e); }
    for (const [key, rs] of want) {
      let e = this.live.get(key);
      if (!e) {
        const r = rs[0], i = this.free.findIndex((x) => x.w === r.w && x.h === r.h);
        e = i >= 0 ? this.free.splice(i, 1)[0] : makeEntry(r.w, r.h);
        const g = e.cv.getContext("2d")!;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, e.w, e.h); g.setTransform(r.k, 0, 0, r.k, 0, 0);
        r.draw(new Pen(g));
        e.tex.needsUpdate = true;
        this.live.set(key, e);
      }
      for (const r of rs) r.tex = e.tex;
    }
    this.reqs = [];
  }
}

// ---------------- sprite meshes ----------------
const blank = (() => { const c = document.createElement("canvas"); c.width = c.height = 2; return new THREE.CanvasTexture(c); })();
export const SU = 0.00216; // metres per design unit: 1000 units = 2.16 m
const BODY = (() => { const g = new THREE.PlaneGeometry(600 * SU, 1000 * SU); g.translate(0, (975 - 500) * SU, 0); return g; })();
const CARD = new THREE.PlaneGeometry(1, 1);

/** lit flat character: cardShade() material, on the NOINK layer so the ink pass never outlines the quad */
export class Actor {
  mesh: THREE.Mesh; mat: THREE.MeshLambertMaterial; dmat: THREE.MeshDepthMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D, geo: THREE.BufferGeometry = BODY) {
    this.mat = cardShade(new THREE.MeshLambertMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide }));
    this.mat.alphaToCoverage = false;
    this.dmat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.customDepthMaterial = this.dmat;
    this.mesh.onBeforeRender = (r) => { const rt = r.getRenderTarget(); CARD_K_PX.value = (rt ? rt.height : r.domElement.height) / 1920; };
    this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.rotation.order = "YXZ"; this.mesh.renderOrder = 1; this.mesh.layers.set(NOINK);
    parent.add(this.mesh);
  }
  bind() { const t = this.r?.tex; if (t) { this.mat.map = t; this.dmat.map = t; } }
}
// forwarded into the card shader per draw (render height / 1920) — CARD_K's uPx lives in cardshade
import { CARD_K } from "./cardshade";
const CARD_K_PX = CARD_K.uPx;

/** multiply ground contact blob under a standing card */
export class Fx {
  mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; blob: THREE.MeshBasicMaterial; r: Req | null = null;
  constructor(parent: THREE.Object3D) {
    this.mat = new THREE.MeshBasicMaterial({ map: blank, alphaTest: 0.5, side: THREE.DoubleSide });
    this.blob = blobMaterial(blank);
    this.mesh = new THREE.Mesh(CARD, this.mat);
    this.mesh.visible = false; this.mesh.layers.set(NOINK); this.mesh.renderOrder = 0.5;
    parent.add(this.mesh);
  }
  bind() {
    const t = this.r?.tex;
    if (!t) return;
    if (t.generateMipmaps) { t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; }
    this.blob.map = t; this.mesh.material = this.blob;
  }
}

// ---------------- drawing resolution by distance ----------------
const tier = (d: number): [number, number, number] =>
  d < 3.2 ? [1800, 3000, 3.0] : d < 6.5 ? [1080, 1800, 1.8] : d < 16 ? [480, 800, 0.8] : [240, 400, 0.4];

// ---------------- outfits (toon style, bean-head cartoon) ----------------
// pale-green zombie skins, torn office shirts; hair / tie variants per character
const ZSKINS = ["#8aa47a", "#7e9b6f", "#a4b48f", "#74906b"];
const ZOM: Outfit[] = [
  { jacket: "#5a6a58", pants: "#3a4452", boots: "#22262e", skin: ZSKINS[0], hair: "#2a2e26", hat: "hair", belt: "#1c222b" },
  { jacket: "#6a5a54", pants: "#43484f", boots: "#22262e", skin: ZSKINS[1], hat: null, belt: null },
  { jacket: "#54616a", pants: "#3d4452", boots: "#1c222b", skin: ZSKINS[2], hair: "#4a3b30", hat: "hair", belt: "#1c222b" },
  { jacket: "#5c6448", pants: "#3a4440", boots: "#22262e", skin: ZSKINS[3], hat: null },
];
const WKSKIN = "#e8bd94";
const WORKER: Outfit[] = [
  { jacket: "#c8d2dc", pants: "#3b4152", boots: "#2a2e34", skin: WKSKIN, hair: "#3a2e22", hat: "hair", belt: "#4a3626" },
  { jacket: "#7a94b8", pants: "#333a48", boots: "#2a2e34", skin: "#d8a878", hair: "#181410", hat: "hair" },
  { jacket: "#b8a888", pants: "#3e3a34", boots: "#2a2e34", skin: WKSKIN, hat: null },
];
export const ZOM_EXPR: Expr[] = ["dazed", "shock", "neutral", "shock"];
export const WK_EXPR: Expr[] = ["shock", "nervous", "shock"];

const hh = (i: number, s = 0) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };
/** drawing key quantisation so near-identical frames share canvases */
const q = (v: number, n = 120) => Math.round(v * n) / n;

// office night: the moon sits behind the camera (az 180), so the key light comes from above/front of the card
const LIGHT = Math.PI * -0.5;

/** front-view character card; phase 0..1 walk cycle (0 = stand), tilt in degrees */
export const cardOf = (
  kind: "zombie" | "worker", i: number, phase: number, expr: Expr, blink: boolean, tilt: number, d: number
): { key: string; w: number; h: number; k: number; draw: (p: Pen) => void } => {
  const o = (kind === "zombie" ? ZOM : WORKER)[i % (kind === "zombie" ? ZOM.length : WORKER.length)];
  const fo: FrontOpts = {
    phase: q(phase, 60), expr, mode: phase > 0 ? "march" : "stand", blink,
    lift: 45, tilt, light: LIGHT, seed: i * 5 + 3, facing: 0,
  };
  const key = `${kind}|${i % 4}|${JSON.stringify(fo, (_k, v) => (typeof v === "number" ? q(v) : v))}`;
  const [w, h, k] = tier(d);
  return { key, w, h, k, draw: (p) => bodyFront(p, o, fo) };
};

// contact blob colour (dark blue-violet floor, night), darkened by k
const CONTACT = "#3d4056";
const mulHex = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  const ch = (v: number) => Math.min(255, Math.max(0, Math.round(v * k))).toString(16).padStart(2, "0");
  return `#${ch((n >> 16) & 255)}${ch((n >> 8) & 255)}${ch(n & 255)}`;
};
export const blobReq = (k = 1) => {
  const cc = mulHex(CONTACT, k);
  return { key: `blob|contact|${cc}`, cw: 128, ch: 128, draw: (p: Pen) => { p.ell(64, 64, 52, 40, cc, 0); }, w: 0.5, h: 0.38 };
};
export const hashOf = hh;
