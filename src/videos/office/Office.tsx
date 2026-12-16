// "Belum Pulang" — horror office/zombie short, same flat-characters-in-a-3D-toon-world style as bridge_world.
// Self-contained: no kit loading. One OfficeWorld posed per frame from the shot plan below; post chain matches
// Bridge.tsx (InkPass -> lens blur pre+main -> bloom (emissive only) -> NEUTRAL tone map -> night grade), MSAA 4.
// Everything is lit with LIGHTS.night and graded with GRADES.night. Indonesian narration audio is voice.mp3.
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
import { Pool, Actor, Fx, cardOf, blobReq, ZOM_EXPR, WK_EXPR } from "./cast";

export const OFFICE_FRAMES = 2035;
const SHOT_STARTS = [0, 190, 370, 540, 720, 900, 1080, 1330, 1520, 1700, OFFICE_FRAMES];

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
  // 1: wide empty dark floor, slow dolly forward
  { keys: [{ f: 0, p: [0, 7, 22], l: [0, 1, 4], fov: 42 }, { f: 189, p: [0, 6, 15], l: [0, 1.2, 2], fov: 40 }] },
  // 2: attendance wall with 37 badge cards, sideways drift
  { keys: [{ f: 0, p: [-4, 1.7, 4], l: [-9, 1.7, 8], fov: 38 }, { f: 179, p: [-4, 1.7, 11], l: [-9, 1.7, 8], fov: 38 }] },
  // 3: corridor, door ajar into darkness, push-in
  { keys: [{ f: 0, p: [0, 1.7, 4], l: [2, 1.4, -6], fov: 40 }, { f: 169, p: [0, 1.7, -1], l: [2, 1.4, -6], fov: 36 }] },
  // 4: security room CCTV wall, handheld
  { keys: [{ f: 0, p: [-3.6, 1.7, -8], l: [-8, 1.8, -11], fov: 44 }, { f: 179, p: [-3.5, 1.7, -8.6], l: [-8, 1.8, -11], fov: 44 }] },
  // 5: long corridor, ceiling panels die one by one
  { keys: [{ f: 0, p: [0, 2.2, 0], l: [0, 1.6, -12], fov: 44 }, { f: 179, p: [0, 2.0, -10], l: [0, 1.5, -26], fov: 44 }] },
  // 6: elevator doors slide open by themselves
  { keys: [{ f: 0, p: [0, 1.7, -8], l: [0, 1.6, -30], fov: 40 }, { f: 179, p: [0, 1.7, -13], l: [0, 1.6, -30], fov: 40 }] },
  // 7: zombies walk toward camera
  { keys: [{ f: 0, p: [0, 1.6, -2], l: [0, 1.4, -16], fov: 42 }, { f: 249, p: [0, 1.7, 0], l: [0, 1.4, -8], fov: 40 }] },
  // 8: AC vent close-up
  { keys: [{ f: 0, p: [0, 2.2, -17.5], l: [0, 3.4, -20], fov: 40 }, { f: 189, p: [0, 2.4, -18], l: [0, 3.4, -20], fov: 36 }] },
  // 9: exit door swings shut, red pulse
  { keys: [{ f: 0, p: [1.5, 1.7, -20], l: [-2, 1.5, -24], fov: 42 }, { f: 179, p: [0.5, 1.7, -21.5], l: [-2, 1.5, -24], fov: 40 }] },
  // 10: guard-room CCTV close-up, counter climbs
  { keys: [{ f: 0, p: [-4.8, 1.7, -10.4], l: [-8, 1.8, -10], fov: 30 }, { f: 334, p: [-5.2, 1.7, -10.2], l: [-8, 1.8, -10], fov: 28 }] },
];

// ---------------- figures ----------------
type Limb = { pivot: THREE.Group; mesh: THREE.Mesh };
type Figure = {
  g: THREE.Group; body: THREE.Mesh; head: THREE.Mesh;
  armL: Limb; armR: Limb; legL: Limb; legR: Limb; zombie: boolean;
};
const limb = (mesh: THREE.Mesh, px: number, py: number, pz: number): Limb => {
  const pivot = new THREE.Group();
  pivot.position.set(px, py, pz);
  mesh.position.set(0, -0.275, 0); // mesh hangs below the pivot
  pivot.add(mesh);
  return { pivot, mesh };
};
const figure = (shirt: string, skin: string, zombie: boolean): Figure => {
  const g = new THREE.Group();
  const skinM = lam(skin);
  const shirtM = lam(shirt);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.62, 6, 12), shirtM);
  body.position.y = 1.05;
  body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 12), skinM);
  head.position.set(0, 1.6, zombie ? 0.05 : 0);
  head.rotation.z = zombie ? 0.18 : 0;
  head.castShadow = true;
  g.add(body, head);
  if (zombie) {
    // pale emissive eyes so faces read in the dark
    const eyeM = new THREE.MeshBasicMaterial({ color: new THREE.Color("#cfe0ff").multiplyScalar(1.6) });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 6), eyeM);
      eye.position.set(s * 0.06, 1.63, 0.19);
      g.add(eye);
    }
  }
  const armGeo = new THREE.BoxGeometry(0.09, 0.55, 0.09);
  const mkArm = (s: number): Limb => {
    const arm = new THREE.Mesh(armGeo, shirtM);
    arm.castShadow = true;
    if (zombie) {
      const l = limb(arm, s * 0.26, 1.45, 0);
      l.pivot.rotation.x = -Math.PI / 2 + 0.25;
      return l;
    }
    const l = limb(arm, s * 0.28, 1.3, 0);
    l.pivot.rotation.z = s * 0.06;
    return l;
  };
  const armL = mkArm(-1), armR = mkArm(1);
  g.add(armL.pivot, armR.pivot);
  const legGeo = new THREE.BoxGeometry(0.11, 0.55, 0.11);
  const pantsM = lam(zombie ? "#3a4452" : "#22262e");
  const mkLeg = (s: number): Limb => {
    const leg = new THREE.Mesh(legGeo, pantsM);
    leg.castShadow = true;
    return limb(leg, s * 0.11, 0.55, 0);
  };
  const legL = mkLeg(-1), legR = mkLeg(1);
  g.add(legL.pivot, legR.pivot);
  return { g, body, head, armL, armR, legL, legR, zombie };
};

// ---------------- the world ----------------
class OfficeWorld {
  root = new THREE.Group();
  moon = new THREE.DirectionalLight("#7a8cb8", 0.9);
  hemi = new THREE.HemisphereLight("#101826", "#0a0f18", 0.75);
  panels: THREE.Mesh[] = [];
  panelBright = new THREE.Color("#cfe0ff").multiplyScalar(3.2);
  panelDim = new THREE.Color("#223044").multiplyScalar(0.12);
  zombies: Figure[] = [];
  workers: Figure[] = [];
  pool: Pool | null = null;
  zombieCards: { a: Actor; fx: Fx; i: number }[] = [];
  workerCards: { a: Actor; fx: Fx; i: number; x: number; z: number }[] = [];
  workerSpots: [number, number, number][] = [];
  liftL: THREE.Mesh | null = null;
  liftR: THREE.Mesh | null = null;
  exitDoor = new THREE.Group();
  exitRed = new THREE.PointLight("#ff2a20", 0, 10, 2);
  flickerMat: THREE.MeshBasicMaterial | null = null;
  flickerBase = new THREE.Color("#3fa0c8").multiplyScalar(2.4);
  cctvCtx: CanvasRenderingContext2D | null = null;
  cctvTex: THREE.CanvasTexture | null = null;
  private fog = new THREE.Fog("#070b12", 10, 75);
  private look = new THREE.Vector3();

  constructor() {
    const r = this.root;
    const floorM = lam("#1a2028");
    const wallM = lam("#232c38");
    const ceilM = lam("#181e26");
    const deskM = lam("#5a4632");
    const darkM = lam("#0b0f16");

    // open office floor + ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), floorM);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 8);
    floor.receiveShadow = true;
    r.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(44, 44), ceilM);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, 3.4, 8);
    r.add(ceil);

    // corridor (z 0 .. -30, width 4)
    for (const s of [-1, 1]) {
      const w = box(0.2, 3.4, 31, wallM);
      w.position.set(s * 2.1, 1.7, -15);
      w.receiveShadow = true;
      r.add(w);
    }
    const cceil = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 31), ceilM);
    cceil.rotation.x = Math.PI / 2;
    cceil.position.set(0, 3.4, -15);
    r.add(cceil);
    const cfloor = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 31), floorM);
    cfloor.rotation.x = -Math.PI / 2;
    cfloor.position.set(0, 0.01, -15);
    cfloor.receiveShadow = true;
    r.add(cfloor);
    // end wall behind the camera side of the office
    const backWall = box(44, 3.4, 0.2, wallM);
    backWall.position.set(0, 1.7, 30);
    r.add(backWall);

    // desks with emissive monitors + workers (open office, z 3..17)
    const monitorM = glow("#7fd4ff", 2.6);
    const screenOffM = glow("#1a2634", 0.9);
    const shirtCols = ["#c85a4a", "#3a7ec8", "#c8a03a", "#4aa66a", "#8a5ac8"];
    let wi = 0;
    for (let zi = 0; zi < 4; zi++) {
      for (let xi = -4; xi <= 4; xi++) {
        const x = xi * 2.4, z = 4 + zi * 4;
        const desk = box(2.0, 0.06, 1.0, deskM);
        desk.position.set(x, 0.75, z);
        desk.castShadow = true;
        desk.receiveShadow = true;
        r.add(desk);
        for (const s of [-1, 1]) {
          const leg = box(0.06, 0.75, 0.06, darkM);
          leg.position.set(x + s * 0.9, 0.375, z);
          r.add(leg);
        }
        const mon = box(0.55, 0.36, 0.05, darkM);
        mon.position.set(x, 1.0, z - 0.3);
        r.add(mon);
        const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), (xi + zi) % 3 === 0 ? screenOffM : monitorM);
        scr.position.set(x, 1.0, z - 0.265);
        r.add(scr);
        if ((xi + zi * 2) % 4 === 0 && wi < 3) {
          this.workerSpots.push([x, z + 0.15, wi]);
          wi++;
        }
      }
    }

    // attendance wall ('absen') with 37 badge cards, freestanding at x=-9, z 4..12
    const badgeWall = box(0.2, 3.0, 9, wallM);
    badgeWall.position.set(-9, 1.5, 8);
    badgeWall.receiveShadow = true;
    r.add(badgeWall);
    const cardM = lam("#d8d2c4");
    const cardGlow = glow("#f0e6c8", 0.9);
    for (let i = 0; i < 37; i++) {
      const col = i % 8, row = Math.floor(i / 8);
      const c = box(0.02, 0.22, 0.14, i % 5 === 0 ? cardGlow : cardM);
      c.position.set(-8.88, 2.35 - row * 0.42, 4.7 + col * 1.0);
      r.add(c);
    }
    const absen = box(0.04, 0.5, 2.2, glow("#ffd77a", 1.3));
    absen.position.set(-8.86, 2.75, 8);
    r.add(absen);

    // door ajar in corridor wall x=+2 at z=-6 (dark room beyond)
    const jamb = box(0.24, 2.4, 1.2, darkM);
    jamb.position.set(2.1, 1.2, -6);
    r.add(jamb);
    const doorP = box(0.05, 2.2, 0.95, lam("#4a3c2c"));
    doorP.position.set(2.7, 1.1, -6.55);
    doorP.rotation.y = -0.6;
    doorP.castShadow = true;
    r.add(doorP);
    const darkRoom = box(3, 3.2, 4, darkM);
    darkRoom.position.set(5, 1.6, -6.5);
    r.add(darkRoom);

    // security alcove (x -8..-2, z -8..-14) with CCTV wall at x=-8
    const secFloor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), floorM);
    secFloor.rotation.x = -Math.PI / 2;
    secFloor.position.set(-5, 0.01, -11);
    r.add(secFloor);
    const secCeil = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), ceilM);
    secCeil.rotation.x = Math.PI / 2;
    secCeil.position.set(-5, 3.4, -11);
    r.add(secCeil);
    const secBack = box(0.2, 3.4, 6, wallM);
    secBack.position.set(-8.1, 1.7, -11);
    r.add(secBack);
    for (const z of [-7.9, -14.1]) {
      const sw = box(6, 3.4, 0.2, wallM);
      sw.position.set(-5, 1.7, z);
      r.add(sw);
    }
    const screenCols = ["#3fa0c8", "#2a78a0", "#4ab0a8", "#3a88b8", "#2a6890", "#3fa0c8"];
    screenCols.forEach((c, i) => {
      const m = i === 1 ? glow(c, 2.8) : glow(c, 2.6);
      if (i === 1) this.flickerMat = m as THREE.MeshBasicMaterial;
      const s = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), m);
      s.position.set(-7.98, 2.4 - Math.floor(i / 3) * 0.9, -12.2 + (i % 3) * 1.6);
      s.rotation.y = Math.PI / 2;
      r.add(s);
      const fr = box(0.06, 0.8, 1.2, darkM);
      fr.position.set(-8.05, 2.4 - Math.floor(i / 3) * 0.9, -12.2 + (i % 3) * 1.6);
      r.add(fr);
    });
    // guard-room hero screen with animated canvas counter (shot 10)
    const cv = document.createElement("canvas");
    cv.width = 512; cv.height = 288;
    this.cctvCtx = cv.getContext("2d");
    this.cctvTex = new THREE.CanvasTexture(cv);
    const hero = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.9), new THREE.MeshBasicMaterial({ map: this.cctvTex, color: new THREE.Color(2.6, 2.6, 2.6) }));
    hero.position.set(-7.95, 1.8, -10);
    hero.rotation.y = Math.PI / 2;
    r.add(hero);
    const heroFr = box(0.08, 1.05, 1.8, darkM);
    heroFr.position.set(-8.02, 1.8, -10);
    r.add(heroFr);

    // corridor ceiling light panels (toggle down the hall)
    for (let k = 0; k < 13; k++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.6), new THREE.MeshBasicMaterial({ color: this.panelBright.clone() }));
      p.rotation.x = Math.PI / 2;
      p.position.set(0, 3.38, -2 - k * 2.2);
      r.add(p);
      this.panels.push(p);
    }

    // elevator at corridor end (z=-30), sliding doors
    const liftFrame = box(2.6, 3.4, 0.3, darkM);
    liftFrame.position.set(0, 1.7, -30.1);
    r.add(liftFrame);
    const liftIn = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 3.0), glow("#7cf0b4", 2.2));
    liftIn.position.set(0, 1.6, -30.2);
    r.add(liftIn);
    const doorM = lam("#8a94a2");
    const dl = box(0.9, 2.9, 0.12, doorM);
    dl.position.set(-0.45, 1.55, -29.85);
    dl.castShadow = true;
    const dr = box(0.9, 2.9, 0.12, doorM);
    dr.position.set(0.45, 1.55, -29.85);
    dr.castShadow = true;
    r.add(dl, dr);
    this.liftL = dl;
    this.liftR = dr;
    // silhouettes inside the elevator
    for (let i = 0; i < 3; i++) {
      const s = figure("#14181e", "#1a2420", true);
      s.g.position.set(-0.5 + i * 0.5, 0, -30.0);
      s.g.scale.setScalar(0.9);
      r.add(s.g);
    }

    // exit door on corridor wall x=-2 at z=-24, EXIT sign, red pulse light
    const exitFrame = box(0.24, 2.4, 1.2, darkM);
    exitFrame.position.set(-2.1, 1.2, -24);
    r.add(exitFrame);
    this.exitDoor.position.set(-2.0, 0, -23.55);
    const exitLeaf = box(0.05, 2.2, 0.9, lam("#3c5a48"));
    exitLeaf.position.set(0, 1.1, -0.45);
    exitLeaf.castShadow = true;
    this.exitDoor.add(exitLeaf);
    r.add(this.exitDoor);
    const exitSign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.24), glow("#40ff70", 2.8));
    exitSign.position.set(-2.24, 2.7, -24);
    exitSign.rotation.y = Math.PI / 2;
    r.add(exitSign);
    this.exitRed.position.set(-2.4, 2.6, -24);
    r.add(this.exitRed);

    // AC vent in the ceiling (z=-20), faint glow
    const ventFrame = box(1.0, 0.08, 0.5, lam("#5a6470"));
    ventFrame.position.set(0, 3.34, -20);
    r.add(ventFrame);
    const slatM = lam("#2a323c");
    for (let i = 0; i < 5; i++) {
      const slat = box(0.9, 0.03, 0.06, slatM);
      slat.position.set(0, 3.28, -19.85 - i * 0.075);
      slat.rotation.x = 0.5;
      r.add(slat);
    }
    const ventGlow = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.4), glow("#9fd8ff", 0.7));
    ventGlow.rotation.x = Math.PI / 2;
    ventGlow.position.set(0, 3.31, -20);
    r.add(ventGlow);

    // zombies + workers as bridge-style flat character cards (cast.ts): yaw-only billboards + contact blobs
    this.pool = new Pool();
    for (let i = 0; i < 4; i++) {
      const a = new Actor(r), b = new Fx(r);
      this.zombieCards.push({ a, fx: b, i });
    }
    for (const [x, z, wi] of this.workerSpots) {
      const a = new Actor(r), b = new Fx(r);
      this.workerCards.push({ a, fx: b, i: wi, x, z });
    }

    // lights: moonlight (only shadow caster) + hemisphere fill
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(1024, 1024);
    const sc = this.moon.shadow.camera;
    sc.left = -22; sc.right = 22; sc.top = 22; sc.bottom = -22; sc.near = 1; sc.far = 90;
    this.moon.shadow.bias = LIGHTS.night.bias;
    this.moon.shadow.normalBias = LIGHTS.night.normalBias;
    r.add(this.moon, this.moon.target, this.hemi);
  }

  /** pose the world for frame f (global); returns the camera look target (used for lens focus) */
  update(id: number, f: number, cam: THREE.PerspectiveCamera, scene: THREE.Scene): THREE.Vector3 {
    const L = LIGHTS.night;
    const shot = id - 1, s = SHOTS[shot];
    const f0 = SHOT_STARTS[shot], local = f - f0;

    // two-tone + character uniforms from the night preset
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

    // moonlight: camera-relative, az=180 (behind the lens), el=62
    const toLook = new THREE.Vector3().copy(s.keys[0].l).setY(0).normalize().multiplyScalar(-1);
    const el = (L.el * Math.PI) / 180;
    const sunDir = toLook.multiplyScalar(Math.cos(el)).setY(Math.sin(el)).normalize();
    const anchor = new THREE.Vector3().copy(s.keys[0].l).sub(cam.position).multiplyScalar(0.5).add(cam.position);
    this.moon.position.copy(anchor).add(sunDir.multiplyScalar(35));
    this.moon.target.position.copy(anchor);
    this.moon.target.updateMatrixWorld();
    this.moon.color.set(L.sunCol);
    this.moon.intensity = L.sunI;
    this.hemi.color.set(L.sky);
    this.hemi.groundColor.set(L.ground);
    this.hemi.intensity = L.hemiI;

    // camera from the shot keys (smootherstep glide)
    const k = s.keys;
    let a = k[0], b = k[k.length - 1], t = 1;
    if (k.length > 1) {
      const span = k[k.length - 1].f - k[0].f;
      t = span > 0 ? ss(local / span) : 1;
      a = k[0]; b = k[k.length - 1];
    }
    const lp = (u: V3, v: V3) => new THREE.Vector3(u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t);
    cam.position.copy(lp(a.p, b.p));
    const look = lp(a.l, b.l);
    cam.lookAt(look);
    cam.fov = a.fov + (b.fov - a.fov) * t;
    cam.updateProjectionMatrix();
    if (id === 4) { // handheld shake in the security room
      cam.position.x += Math.sin(f * 0.7) * 0.02;
      cam.position.y += Math.sin(f * 0.9 + 1) * 0.015;
      cam.rotation.z += Math.sin(f * 0.5) * 0.002;
    }
    // CCTV digital glitch: deterministic every-37-frames burst on shots 4 & 10
    const glitch = (id === 4 || id === 10) && f % 37 < 2;
    if (glitch) {
      cam.position.x += f % 7 === 0 ? 0.03 : -0.03;
      cam.position.y += f % 5 === 0 ? 0.02 : -0.02;
    }

    // shot animation
    if (id === 4 || id === 10) {
      const fm = this.flickerMat;
      if (fm) {
        const on = f % 9 < 4 || Math.sin(f * 2.3) > 0.4;
        if (glitch) fm.color.setRGB(2.4, 0.15, 0.15); // invert-ish red glitch burst
        else fm.color.copy(this.flickerBase).multiplyScalar(on ? 1 : 0.15);
      }
    }
    if (id === 5) { // ceiling panels die one by one: panel k off when local seconds > k*1.2, flicker before
      const tsec = local / 30;
      this.panels.forEach((p, kk) => {
        const m = p.material as THREE.MeshBasicMaterial;
        const deadline = kk * 1.2;
        let on: boolean;
        if (tsec < deadline - 0.35) on = true;
        else if (tsec < deadline) on = Math.sin(tsec * 80 + kk * 3.7) > 0;
        else on = false;
        m.color.copy(on ? this.panelBright : this.panelDim);
      });
    }
    if (id === 6) { // elevator doors slide open (local frames 55..115)
      const o = ss((local - 55) / 60) * 0.85;
      if (this.liftL) this.liftL.position.x = -0.45 - o;
      if (this.liftR) this.liftR.position.x = 0.45 + o;
    }
    if (id === 7) { // zombies walk toward camera: bridge-style cards, per-zombie speed & phase, roll while walking
      const pr = ss(local / 249);
      this.zombieCards.forEach((zc, i) => {
        const speed = 0.115 + (i % 3) * 0.018;            // rad/frame -> per-zombie walk speed
        const ph = ((local * speed) / (Math.PI * 2) + i * 0.29) % 1;
        const x = -1.15 + i * 0.62 + (i % 2 ? 0.14 : -0.1) + Math.sin(pr * Math.PI) * 0.2 * (i % 2 ? 1 : -1);
        const zz = -18 - i * 0.45 + 12 * pr;
        const bob = Math.abs(Math.sin(ph * Math.PI * 2)) * 0.06;
        const blink = ((Math.floor(local / 45) + i) % 3 === 0 && local % 45 < 4);
        const d = cam.position.distanceTo(tmpV.set(x, 1.2, zz));
        const card = cardOf("zombie", i, ph, ZOM_EXPR[i % 4], blink, Math.sin(ph * Math.PI * 2 + i) * 2, d);
        zc.a.r = this.pool!.req(card.key, card.w, card.h, card.k, card.draw);
        const br = blobReq();
        zc.fx.r = this.pool!.req(br.key, br.cw, br.ch, 1, br.draw);
        zc.a.mesh.visible = true; zc.fx.mesh.visible = true;
        zc.a.mesh.position.set(x, bob, zz);
        zc.a.mesh.rotation.y = Math.atan2(cam.position.x - x, cam.position.z - zz);
        zc.a.mesh.rotation.z = (Math.sin(ph * Math.PI * 2 + i * 1.3) * 2 * Math.PI) / 180;
        zc.fx.mesh.position.set(x, 0.02, zz);
      });
    } else {
      this.zombieCards.forEach((zc) => { zc.a.mesh.visible = false; zc.fx.mesh.visible = false; });
    }
    // office workers: idle sway, varied shirts (visible in the open-office shots)
    this.workerCards.forEach((wc, i) => {
      const t = f * 0.021 + i * 1.9;
      const blink = ((Math.floor(f / 50) + i) % 4 === 0 && f % 50 < 4);
      const d = cam.position.distanceTo(tmpV.set(wc.x, 1.2, wc.z));
      const card = cardOf("worker", wc.i, 0, WK_EXPR[wc.i % 3], blink, Math.sin(t) * 1.2, d);
      wc.a.r = this.pool!.req(card.key, card.w, card.h, card.k, card.draw);
      const br = blobReq();
      wc.fx.r = this.pool!.req(br.key, br.cw, br.ch, 1, br.draw);
      wc.a.mesh.visible = true; wc.fx.mesh.visible = true;
      wc.a.mesh.position.set(wc.x, 0, wc.z);
      wc.a.mesh.rotation.y = Math.atan2(cam.position.x - wc.x, cam.position.z - wc.z);
      wc.a.mesh.rotation.z = (Math.sin(t * 0.7) * 1.5 * Math.PI) / 180;
      wc.fx.mesh.position.set(wc.x, 0.02, wc.z);
    });
    if (this.pool) { this.pool.flush(); for (const zc of this.zombieCards) zc.a.bind(), zc.fx.bind(); for (const wc of this.workerCards) wc.a.bind(), wc.fx.bind(); }
    if (id === 9) { // exit door swings shut, red pulse
      const shut = ss((local - 10) / 120);
      this.exitDoor.rotation.y = -0.9 * (1 - shut);
      const pulse = Math.sin(local * 0.35) * 0.5 + 0.5;
      this.exitRed.intensity = 0.6 + 3.4 * pulse;
    } else {
      this.exitRed.intensity = 0;
    }
    if (id === 10) { // CCTV counter climbs 38/39/40, silhouette crosses the background
      const g = this.cctvCtx, tex = this.cctvTex;
      if (g && tex) {
        const n = 37 + Math.min(3, Math.floor(local / 90));
        g.fillStyle = "#0c1218";
        g.fillRect(0, 0, 512, 288);
        // zombie silhouette crossing the corridor feed
        const sx = ((local % 220) / 220) * 560 - 40;
        g.fillStyle = "#04070a";
        g.beginPath();
        g.ellipse(sx, 200, 26, 70, 0, 0, Math.PI * 2);
        g.fill();
        g.beginPath();
        g.arc(sx, 118, 18, 0, Math.PI * 2);
        g.fill();
        g.fillRect(sx + 10, 130, 50, 12);
        g.fillRect(sx - 60, 130, 50, 12);
        // scanlines + vignette
        g.fillStyle = "rgba(0,0,0,0.25)";
        for (let y = 0; y < 288; y += 4) g.fillRect(0, y, 512, 1);
        // counter text
        g.fillStyle = "#39e07a";
        g.font = "bold 44px monospace";
        g.fillText("BELUM PULANG: " + n, 28, 70);
        g.strokeStyle = "#39e07a";
        g.strokeRect(8, 8, 496, 272);
        // static noise lines on glitch frames
        if (f % 37 < 2) {
          for (let i = 0; i < 16; i++) {
            const y = (f * 13 + i * 29) % 288;
            g.fillStyle = i % 2 ? "rgba(255,255,255,0.55)" : "rgba(0,0,0,0.65)";
            g.fillRect(0, y, 512, 2 + (i % 3));
          }
        }
        tex.needsUpdate = true;
      }
    }
    return look;
  }
}

const fwd = new THREE.Vector3();
const tmpV = new THREE.Vector3();

const dprOverride = () => (getInputProps() as { post?: { dpr?: number } }).post?.dpr;

const Inner: React.FC<{ id: number }> = ({ id }) => {
  const f = useCurrentFrame();
  const { camera, scene } = useThree();
  const world = useMemo(() => new OfficeWorld(), []);
  const on = useMemo(toggles, []);
  const fx = useMemo(() => ({
    ink: new InkPass(scene, camera as THREE.PerspectiveCamera),
    lens: new LensBlur({ maxCoC: 24, nearScale: 1.2 }),
    bloom: makeBloom(),
    tone: new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
    grade: new GradeEffect(GRADES.night, GRADE_STRENGTH.night),
    grain: new GrainEffect({ amount: 0.02, cellPx: 1.5 }),
  }), [camera, scene]);
  const cam = camera as THREE.PerspectiveCamera;
  const target = world.update(id, f, cam, scene);
  noInkFallback(world.root);
  cam.getWorldDirection(fwd);
  fx.lens.focus = Math.max(0.3, target.sub(cam.position).dot(fwd));
  gradeFor(fx.grade, "night");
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

// fade-to-black around every shot boundary EXCEPT the hard cuts at 900 (elevator opens) and 1080 (zombies walk)
const HARD_CUTS = new Set([900, 1080]);
const FADE_B = 8;
export const fadeBlackAt = (f: number) => {
  let a = 0;
  for (const b of SHOT_STARTS.slice(1, -1)) {
    if (HARD_CUTS.has(b)) continue;
    const d = b - f;
    if (d > 0 && d <= FADE_B) a = Math.max(a, 1 - d / FADE_B);
    else if (f >= b && f - b < FADE_B) a = Math.max(a, 1 - (f - b) / FADE_B);
  }
  return a;
};

// ---------------- subtitles (Indonesian, burned in, outside ShotView so they cover crossfades) ----------------
const SUB_LINES: { a: number; b: number; text: string }[] = [
  { a: 0, b: 190, text: "Jam sembilan malam. Gedung kantor seharusnya kosong." },
  { a: 190, b: 370, text: "Tapi masih ada 37 kartu absen yang belum pulang." },
  { a: 370, b: 540, text: "Lantai tujuh melapor: ada rekan yang masih 'rapat' di ruang kosong." },
  { a: 540, b: 720, text: "Security membuka CCTV. Ruangan itu tidak pernah punya jadwal rapat." },
  { a: 720, b: 900, text: "Lampu mati satu per satu, dari lantai paling bawah." },
  { a: 900, b: 1080, text: "Jam sebelas. Lift berhenti sendiri di lantai tiga belas." },
  { a: 1080, b: 1330, text: "Orang-orang yang keluar memakai kartu identitas yang sama persis." },
  { a: 1330, b: 1520, text: "AC gedung memutar udara yang sama ke 20 lantai." },
  { a: 1520, b: 1700, text: "Mereka hanya ikut rapat yang tidak pernah dijadwalkan." },
  { a: 1700, b: 2035, text: "CCTV masih merekam. Angka yang belum pulang... bertambah satu." },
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

// intro title card (frames 20-160), above video, below subtitles
const IntroTitle: React.FC<{ f: number }> = ({ f }) => {
  const { height } = useVideoConfig();
  const alpha = Math.min(Math.max(0, (f - 20) / 20), Math.max(0, (160 - f) / 20));
  if (alpha <= 0) return null;
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", pointerEvents: "none" }}>
      <div style={{ textAlign: "center", opacity: alpha }}>
        <div
          style={{
            fontFamily: "Arial, Helvetica, sans-serif",
            fontWeight: 700,
            fontSize: height * 0.1,
            letterSpacing: "0.12em",
            color: "#ffffff",
            textShadow: "0 0 18px rgba(255,40,40,0.85), 0 0 42px rgba(180,0,0,0.6), 0 2px 6px rgba(0,0,0,0.9)",
          }}
        >
          37 KARTU
        </div>
        <div
          style={{
            fontFamily: "Arial, Helvetica, sans-serif",
            fontSize: height * 0.04,
            letterSpacing: "0.18em",
            color: "#e8dcd0",
            marginTop: height * 0.02,
            textShadow: "0 0 10px rgba(150,0,0,0.7), 0 1px 4px rgba(0,0,0,0.9)",
          }}
        >
          sebuah kisah kantor malam
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const OfficeShort: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: "#04060a" }}>
      {layersAt(f).map((l, i) => <ShotView key={i ? "over" : "base"} id={l.id} alpha={l.alpha} />)}
      <IntroTitle f={f} />
      {/* red twist vignette, frames 1700+ */}
      {f >= 1700 ? (
        <AbsoluteFill
          style={{
            background: "rgba(120,0,0,0.18)",
            opacity: 0.12 + 0.06 * Math.sin(f * 0.05),
            pointerEvents: "none",
          }}
        />
      ) : null}
      {/* fade-to-black shot transitions */}
      <AbsoluteFill style={{ background: "#000", opacity: fadeBlackAt(f), pointerEvents: "none" }} />
      <Subtitle f={f} />
      <Audio src={staticFile("voice.mp3")} />
    </AbsoluteFill>
  );
};
