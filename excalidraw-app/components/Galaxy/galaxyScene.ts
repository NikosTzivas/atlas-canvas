/**
 * The 3D side of the Galaxy view (three.js). Pure drawing and interaction, no React.
 * The data (planets, pieces, threads) comes from data/galaxy.ts through setData().
 */
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import type { GalaxyData, Piece, Planet } from "../../data/galaxy";

export type Selection =
  | { kind: "planet"; planetId: string }
  | { kind: "piece"; planetId: string; pieceId: string }
  | null;

export type EngineCallbacks = {
  onSelect(sel: Selection): void;
  /** the camera moved into a planet (id) or back out to the galaxy (null) */
  onFocus(planetId: string | null): void;
  onPlanetMoved(planetId: string, pos: [number, number, number]): void;
  onPieceMoved(planetId: string, pieceId: string, lat: number, lon: number): void;
  onConnect(a: string, b: string): void;
  onOpenPiece(planetId: string, pieceId: string): void;
};

type CardObj = {
  piece: Piece;
  group: THREE.Group;
  face: THREE.Mesh;
  frame: THREE.Mesh;
  texture: THREE.Texture | null;
  thumb: string;
};

type PlanetObj = {
  planet: Planet;
  group: THREE.Group;
  body: THREE.Mesh;
  halo: THREE.Mesh;
  ring: THREE.Mesh;
  label: THREE.Sprite;
  cards: Map<string, CardObj>;
  hue: number;
  name: string;
};

const ease = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const hsl = (h: number, s: number, l: number) => new THREE.Color().setHSL((h % 360) / 360, s, l);

const surfacePoint = (lat: number, lon: number, r = 1) => {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)).multiplyScalar(r);
};
const toLatLon = (p: THREE.Vector3) => {
  const n = p.clone().normalize();
  return {
    lat: (Math.asin(THREE.MathUtils.clamp(n.y, -1, 1)) * 180) / Math.PI,
    lon: (Math.atan2(n.x, n.z) * 180) / Math.PI,
  };
};

/** upright orientation for a card lying on the sphere at the given normal */
const cardQuaternion = (n: THREE.Vector3) => {
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), n).normalize();
  const up = new THREE.Vector3().crossVectors(n, right).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
};

let dotTex: THREE.CanvasTexture | null = null;
const dotTexture = () => {
  if (!dotTex) {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.45, "rgba(255,255,255,0.55)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 32, 32);
    dotTex = new THREE.CanvasTexture(c);
  }
  return dotTex;
};

const planetTexture = (hue: number, seed: number) => {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, `hsl(${hue + 28} 55% 62%)`);
  grad.addColorStop(0.5, `hsl(${hue} 60% 46%)`);
  grad.addColorStop(1, `hsl(${hue - 24} 55% 30%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < 38; i++) {
    const y = rnd() * 512;
    g.fillStyle = `hsla(${hue + (rnd() - 0.5) * 60} 60% ${rnd() > 0.5 ? 75 : 25}% / ${0.05 + rnd() * 0.1})`;
    g.fillRect(0, y, 1024, 6 + rnd() * 34);
  }
  for (let i = 0; i < 140; i++) {
    const x = rnd() * 1024;
    const y = rnd() * 512;
    const r = 10 + rnd() * 60;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    const light = rnd() > 0.5;
    rg.addColorStop(0, `hsla(${hue + (rnd() - 0.5) * 80} 55% ${light ? 80 : 20}% / 0.28)`);
    rg.addColorStop(1, "transparent");
    g.fillStyle = rg;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

const labelSprite = (text: string) => {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.font = "600 46px system-ui, -apple-system, 'Segoe UI', sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.shadowColor = "rgba(0,0,0,.85)";
  g.shadowBlur = 10;
  g.fillStyle = "#ffffff";
  g.fillText(text.length > 22 ? `${text.slice(0, 21)}…` : text, 256, 48);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false }));
  sprite.scale.set(8.8, 1.65, 1);
  sprite.renderOrder = 10;
  return sprite;
};

type Tween = { t: number; dur: number; step: (k: number) => void; done?: () => void };

export class GalaxyEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private world = new THREE.Group();
  private disc: THREE.Points;
  private stars: THREE.Points;
  private planets = new Map<string, PlanetObj>();
  private threadGroup = new THREE.Group();
  private pulses: { mesh: THREE.Mesh; curve: THREE.QuadraticBezierCurve3; offset: number }[] = [];
  private tweens: Tween[] = [];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private raf = 0;
  private last = performance.now();
  private disposed = false;

  private selection: Selection = null;
  private focus: string | null = null;
  private connectMode = false;
  private connectFirst: string | null = null;
  private hoverPlanet: string | null = null;
  private drag:
    | { kind: "planet"; id: string; offset: THREE.Vector3; plane: THREE.Plane; moved: boolean; sx: number; sy: number }
    | { kind: "piece"; planetId: string; pieceId: string; moved: boolean; sx: number; sy: number }
    | null = null;
  private hidden = new Set<string>(); // pieces still flying in
  private threadSig = "";
  private data: GalaxyData = { type: "atlas-galaxy", version: 1, planets: [], threads: [] };

  constructor(
    private canvas: HTMLCanvasElement,
    private cb: EngineCallbacks,
    private opts: { motion: "full" | "reduced" | "off"; accent: string },
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x05060f, 1);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.05, 2000);
    this.camera.position.set(0, 26, 62);
    this.scene.add(this.world);
    this.world.add(this.threadGroup);

    // light follows the camera, so whatever you look at is lit
    this.scene.add(new THREE.HemisphereLight(0xb6c6ff, 0x1a1030, 1.15));
    const head = new THREE.DirectionalLight(0xffffff, 2.3);
    head.position.set(0.4, 0.8, 1);
    this.camera.add(head);
    this.scene.add(this.camera);

    // background stars
    const sp = new Float32Array(3 * 3500);
    const sc = new Float32Array(3 * 3500);
    for (let i = 0; i < 3500; i++) {
      const r = 220 + Math.random() * 600;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      sp.set([r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)], i * 3);
      const c = hsl(200 + Math.random() * 60, 0.4, 0.75 + Math.random() * 0.25);
      sc.set([c.r, c.g, c.b], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
    sg.setAttribute("color", new THREE.BufferAttribute(sc, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 2.2, sizeAttenuation: false, map: dotTexture(), alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
    this.scene.add(this.stars);

    // the galaxy itself: two spiral arms of dust
    const N = 16000;
    const dp = new Float32Array(N * 3);
    const dc = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const arm = i % 2;
      const rad = Math.pow(Math.random(), 0.7) * 70 + 1.5;
      const ang = rad * 0.115 + arm * Math.PI + (Math.random() - 0.5) * (0.9 + 0.01 * rad);
      const spread = 0.5 + rad * 0.035;
      dp.set(
        [
          Math.cos(ang) * rad + (Math.random() - 0.5) * spread * 2,
          (Math.random() - 0.5) * spread * 0.7,
          Math.sin(ang) * rad + (Math.random() - 0.5) * spread * 2,
        ],
        i * 3,
      );
      const k = Math.min(1, rad / 70);
      const c = new THREE.Color().lerpColors(new THREE.Color(0xffd9a0), new THREE.Color(0x5b7cff), k);
      c.multiplyScalar(0.55 + Math.random() * 0.45);
      dc.set([c.r, c.g, c.b], i * 3);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    dg.setAttribute("color", new THREE.BufferAttribute(dc, 3));
    this.disc = new THREE.Points(dg, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, map: dotTexture(), alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.world.add(this.disc);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 3;
    this.controls.maxDistance = 220;
    this.controls.target.set(0, 0, 0);

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointermove", this.onMove);
    window.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("dblclick", this.onDbl);
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- public ----------

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private speed() {
    return this.opts.motion === "off" ? 0.0001 : this.opts.motion === "reduced" ? 0.45 : 1;
  }

  private tween(seconds: number, step: (k: number) => void, done?: () => void) {
    this.tweens.push({ t: 0, dur: Math.max(0.001, seconds * this.speed()), step, done });
  }

  setConnectMode(on: boolean) {
    this.connectMode = on;
    this.connectFirst = null;
    this.refreshRings();
  }

  setSelection(sel: Selection) {
    this.selection = sel;
    this.refreshRings();
  }

  /** zoom from deep space into the galaxy */
  intro() {
    this.world.scale.setScalar(0.02);
    this.camera.position.set(0, 120, 230);
    this.controls.target.set(0, 0, 0);
    const from = this.camera.position.clone();
    const to = new THREE.Vector3(0, 20, 46);
    this.tween(1.8, (k) => {
      const e = ease(k);
      this.world.scale.setScalar(0.02 + 0.98 * e);
      this.camera.position.lerpVectors(from, to, e);
    });
  }

  setData(data: GalaxyData) {
    this.data = data;
    const ids = new Set(data.planets.map((p) => p.id));
    for (const [id, obj] of this.planets) {
      if (!ids.has(id)) {
        this.removePlanet(obj);
        this.planets.delete(id);
      }
    }
    for (const planet of data.planets) {
      let obj = this.planets.get(planet.id);
      if (!obj) {
        obj = this.createPlanet(planet);
        this.planets.set(planet.id, obj);
      }
      this.updatePlanet(obj, planet);
    }
    this.rebuildThreads();
    this.refreshRings();
  }

  /** camera glides to a planet; `normal` (planet-local) chooses the side we look at it from */
  flyToPlanet(id: string, normal?: THREE.Vector3, then?: () => void) {
    const obj = this.planets.get(id);
    if (!obj) {
      return;
    }
    this.focus = id;
    this.refreshRings();
    this.controls.minDistance = 1.8;
    this.controls.maxDistance = 9;
    this.controls.enablePan = false;
    const center = obj.group.position.clone();
    const side = normal
      ? normal.clone().applyQuaternion(obj.group.quaternion).normalize()
      : this.camera.position.clone().sub(center).normalize();
    const toPos = center.clone().add(side.multiplyScalar(3.4));
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    this.cb.onFocus(id);
    this.tween(1.5, (k) => {
      const e = easeInOut(k);
      this.camera.position.lerpVectors(fromPos, toPos, e);
      this.controls.target.lerpVectors(fromTarget, center, e);
    }, then);
  }

  flyToGalaxy() {
    this.focus = null;
    this.refreshRings();
    this.controls.minDistance = 3;
    this.controls.maxDistance = 220;
    this.controls.enablePan = true;
    const fromPos = this.camera.position.clone();
    const fromTarget = this.controls.target.clone();
    const toTarget = new THREE.Vector3(0, 0, 0);
    const dir = fromPos.clone().sub(fromTarget).normalize();
    dir.y = Math.max(dir.y, 0.35);
    const toPos = dir.normalize().multiplyScalar(48);
    this.cb.onFocus(null);
    this.tween(1.4, (k) => {
      const e = easeInOut(k);
      this.camera.position.lerpVectors(fromPos, toPos, e);
      this.controls.target.lerpVectors(fromTarget, toTarget, e);
    });
  }

  /** a new piece flies out of the screen and lands on its planet */
  landPiece(planetId: string, pieceId: string) {
    const obj = this.planets.get(planetId);
    const card = obj?.cards.get(pieceId);
    if (!obj || !card) {
      return;
    }
    const n = surfacePoint(card.piece.lat, card.piece.lon).normalize();
    this.hidden.add(pieceId);
    card.group.visible = false;
    this.flyToPlanet(planetId, n, () => {
      const front = new THREE.Vector3(0, 0, -1.6).applyMatrix4(this.camera.matrixWorld);
      const startPos = obj.group.worldToLocal(front.clone());
      const endPos = surfacePoint(card.piece.lat, card.piece.lon, 1.012);
      const endQ = cardQuaternion(n);
      const camQ = this.camera.quaternion.clone();
      const startQ = obj.group.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(camQ);
      card.group.visible = true;
      this.tween(1.1, (k) => {
        const e = ease(k);
        card.group.position.lerpVectors(startPos, endPos, e);
        card.group.quaternion.slerpQuaternions(startQ, endQ, e);
        card.group.scale.setScalar(1.8 - 0.8 * e);
      }, () => {
        this.hidden.delete(pieceId);
        this.flash(obj, card);
      });
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointermove", this.onMove);
    window.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("dblclick", this.onDbl);
    this.controls.dispose();
    this.scene.traverse((o: any) => {
      o.geometry?.dispose?.();
      const m = o.material;
      (Array.isArray(m) ? m : m ? [m] : []).forEach((x: any) => {
        x.map?.dispose?.();
        x.dispose?.();
      });
    });
    this.renderer.dispose();
  }

  // ---------- building ----------

  private createPlanet(planet: Planet): PlanetObj {
    const group = new THREE.Group();
    const seed = planet.id.split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 48),
      new THREE.MeshStandardMaterial({ map: planetTexture(planet.hue, seed), roughness: 0.85, metalness: 0.05 }),
    );
    body.userData.planetId = planet.id;
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.11, 48, 32),
      new THREE.MeshBasicMaterial({ color: hsl(planet.hue, 0.8, 0.6), transparent: true, opacity: 0.2, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 1.5, 96),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(this.opts.accent), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = Math.PI / 2 - 0.35;
    const label = labelSprite(planet.name);
    label.position.set(0, 2.4, 0);
    group.add(body, halo, ring, label);
    group.position.set(...planet.pos);
    this.world.add(group);
    return { planet, group, body, halo, ring, label, cards: new Map(), hue: planet.hue, name: planet.name };
  }

  private updatePlanet(obj: PlanetObj, planet: Planet) {
    obj.planet = planet;
    if (!(this.drag?.kind === "planet" && this.drag.id === planet.id)) {
      obj.group.position.set(...planet.pos);
    }
    if (obj.name !== planet.name) {
      obj.group.remove(obj.label);
      (obj.label.material as THREE.SpriteMaterial).map?.dispose();
      obj.label = labelSprite(planet.name);
      obj.label.position.set(0, 2.4, 0);
      obj.group.add(obj.label);
      obj.name = planet.name;
    }
    if (obj.hue !== planet.hue) {
      const m = obj.body.material as THREE.MeshStandardMaterial;
      m.map?.dispose();
      m.map = planetTexture(planet.hue, planet.id.length);
      m.needsUpdate = true;
      (obj.halo.material as THREE.MeshBasicMaterial).color = hsl(planet.hue, 0.8, 0.6);
      obj.hue = planet.hue;
    }
    // pieces
    const keep = new Set(planet.pieces.map((p) => p.id));
    for (const [id, card] of obj.cards) {
      if (!keep.has(id)) {
        obj.group.remove(card.group);
        card.texture?.dispose();
        obj.cards.delete(id);
      }
    }
    for (const piece of planet.pieces) {
      let card = obj.cards.get(piece.id);
      if (!card) {
        card = this.createCard(obj, piece);
        obj.cards.set(piece.id, card);
      }
      card.piece = piece;
      this.placeCard(card);
    }
  }

  private createCard(obj: PlanetObj, piece: Piece): CardObj {
    const group = new THREE.Group();
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xdfe3ee, side: THREE.DoubleSide }),
    );
    const frame = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    frame.position.z = -0.002;
    face.userData.pieceId = piece.id;
    face.userData.planetId = obj.planet.id;
    group.add(frame, face);
    obj.group.add(group);
    const card: CardObj = { piece, group, face, frame, texture: null, thumb: "" };
    new THREE.TextureLoader().load(piece.thumb, (tex) => {
      if (this.disposed) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      card.texture = tex;
      (face.material as THREE.MeshBasicMaterial).map = tex;
      (face.material as THREE.MeshBasicMaterial).color.set(0xffffff);
      (face.material as THREE.MeshBasicMaterial).needsUpdate = true;
    });
    card.thumb = piece.thumb;
    return card;
  }

  private placeCard(card: CardObj) {
    const { piece } = card;
    const w = Math.max(0.12, piece.size);
    const h = w / Math.max(0.2, piece.aspect);
    card.face.scale.set(w, h, 1);
    card.frame.scale.set(w + 0.04, h + 0.04, 1);
    if (this.hidden.has(piece.id)) {
      return;
    }
    const n = surfacePoint(piece.lat, piece.lon).normalize();
    card.group.position.copy(n).multiplyScalar(1.012);
    card.group.quaternion.copy(cardQuaternion(n));
    card.group.scale.setScalar(1);
  }

  private removePlanet(obj: PlanetObj) {
    this.world.remove(obj.group);
    obj.group.traverse((o: any) => {
      o.geometry?.dispose?.();
      o.material?.map?.dispose?.();
      o.material?.dispose?.();
    });
  }

  private rebuildThreads(force = false) {
    const sig = this.data.threads
      .map((t) => {
        const a = this.planets.get(t.a)?.group.position;
        const b = this.planets.get(t.b)?.group.position;
        return a && b ? `${t.id}:${a.x.toFixed(2)},${a.y.toFixed(2)},${a.z.toFixed(2)}:${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)}` : "";
      })
      .join("|");
    if (!force && sig === this.threadSig) {
      return;
    }
    this.threadSig = sig;
    for (const child of [...this.threadGroup.children]) {
      this.threadGroup.remove(child);
      (child as THREE.Mesh).geometry?.dispose();
      ((child as THREE.Mesh).material as THREE.Material)?.dispose();
    }
    this.pulses = [];
    this.data.threads.forEach((t, i) => {
      const a = this.planets.get(t.a)?.group.position;
      const b = this.planets.get(t.b)?.group.position;
      if (!a || !b) {
        return;
      }
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y += 2.5 + a.distanceTo(b) * 0.12;
      const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
      const core = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 64, 0.05, 6, false),
        new THREE.MeshBasicMaterial({ color: 0xffe3a8, transparent: true, opacity: 0.95, depthWrite: false }),
      );
      const glow = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 64, 0.2, 8, false),
        new THREE.MeshBasicMaterial({ color: 0xffb454, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      const pulse = new THREE.Mesh(
        new THREE.SphereGeometry(0.2, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }),
      );
      this.threadGroup.add(core, glow, pulse);
      this.pulses.push({ mesh: pulse, curve, offset: (i * 0.37) % 1 });
    });
  }

  private refreshRings() {
    for (const [id, obj] of this.planets) {
      const selected =
        (this.selection && this.selection.planetId === id) || this.connectFirst === id;
      (obj.ring.material as THREE.MeshBasicMaterial).opacity = selected && this.focus !== id ? 0.9 : 0;
      obj.halo.visible = this.focus !== id;
      for (const [pid, card] of obj.cards) {
        const sel = this.selection?.kind === "piece" && this.selection.pieceId === pid;
        (card.frame.material as THREE.MeshBasicMaterial).color.set(sel ? this.opts.accent : 0xffffff);
        card.frame.scale.set(card.face.scale.x + (sel ? 0.09 : 0.04), card.face.scale.y + (sel ? 0.09 : 0.04), 1);
      }
    }
  }

  private flash(obj: PlanetObj, card: CardObj) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.54, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.position.copy(card.group.position);
    ring.quaternion.copy(card.group.quaternion);
    obj.group.add(ring);
    this.tween(0.9, (k) => {
      ring.scale.setScalar(0.6 + k * 2.4 * Math.max(card.face.scale.x, 0.6));
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }, () => {
      obj.group.remove(ring);
      ring.geometry.dispose();
      (ring.material as THREE.Material).dispose();
    });
  }

  // ---------- interaction ----------

  private setPointer(e: PointerEvent | MouseEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pickPlanet(): string | null {
    const hit = this.raycaster.intersectObjects([...this.planets.values()].map((p) => p.body), false)[0];
    return hit ? (hit.object.userData.planetId as string) : null;
  }

  private pickCard(): { planetId: string; pieceId: string } | null {
    if (!this.focus) {
      return null; // from far away the cards are tiny: clicks go to the planet
    }
    const faces: THREE.Object3D[] = [];
    for (const p of this.planets.values()) {
      if (this.focus && p.planet.id !== this.focus) {
        continue;
      }
      p.cards.forEach((c) => c.group.visible && faces.push(c.face));
    }
    const hits = this.raycaster.intersectObjects(faces, false);
    const body = this.raycaster.intersectObjects([...this.planets.values()].map((p) => p.body), false)[0];
    const hit = hits[0];
    // a card on the far side of the planet is hidden by the body
    if (hit && (!body || hit.distance <= body.distance + 0.02)) {
      return { planetId: hit.object.userData.planetId, pieceId: hit.object.userData.pieceId };
    }
    return null;
  }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) {
      return;
    }
    this.setPointer(e);
    const card = this.pickCard();
    if (card) {
      this.drag = { kind: "piece", ...card, moved: false, sx: e.clientX, sy: e.clientY };
      this.controls.enabled = false;
      this.cb.onSelect({ kind: "piece", ...card });
      return;
    }
    const pid = this.pickPlanet();
    if (pid) {
      if (this.connectMode) {
        if (!this.connectFirst) {
          this.connectFirst = pid;
          this.refreshRings();
        } else if (this.connectFirst !== pid) {
          this.cb.onConnect(this.connectFirst, pid);
          this.connectFirst = null;
          this.refreshRings();
        }
        return;
      }
      const obj = this.planets.get(pid)!;
      if (!this.focus) {
        const normal = this.camera.getWorldDirection(new THREE.Vector3()).negate();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, obj.group.position);
        const point = this.raycaster.ray.intersectPlane(plane, new THREE.Vector3());
        this.drag = { kind: "planet", id: pid, offset: point ? obj.group.position.clone().sub(point) : new THREE.Vector3(), plane, moved: false, sx: e.clientX, sy: e.clientY };
        this.controls.enabled = false;
      }
      this.cb.onSelect({ kind: "planet", planetId: pid });
      return;
    }
    if (!this.focus) {
      this.cb.onSelect(null);
    }
  };

  private onMove = (e: PointerEvent) => {
    this.setPointer(e);
    const d = this.drag;
    if (d) {
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) {
        return;
      }
      d.moved = true;
      if (d.kind === "planet") {
        const obj = this.planets.get(d.id);
        const p = this.raycaster.ray.intersectPlane(d.plane, new THREE.Vector3());
        if (obj && p) {
          obj.group.position.copy(p.add(d.offset));
          this.rebuildThreads();
        }
      } else {
        const obj = this.planets.get(d.planetId);
        const card = obj?.cards.get(d.pieceId);
        if (obj && card) {
          const hit = this.raycaster.intersectObject(obj.body, false)[0];
          if (hit) {
            const local = obj.group.worldToLocal(hit.point.clone());
            const { lat, lon } = toLatLon(local);
            card.piece = { ...card.piece, lat: THREE.MathUtils.clamp(lat, -72, 72), lon };
            this.placeCard(card);
          }
        }
      }
      return;
    }
    if (!(e.buttons & 1)) {
      const pid = this.pickPlanet();
      const cardHit = this.pickCard();
      this.hoverPlanet = cardHit ? null : pid;
      this.canvas.style.cursor = cardHit || (pid && !this.focus) || (pid && this.connectMode) ? "pointer" : "grab";
    }
  };

  private onUp = () => {
    const d = this.drag;
    this.drag = null;
    this.controls.enabled = true;
    if (!d || !d.moved) {
      return;
    }
    if (d.kind === "planet") {
      const obj = this.planets.get(d.id);
      if (obj) {
        const p = obj.group.position;
        this.cb.onPlanetMoved(d.id, [p.x, p.y, p.z]);
      }
    } else {
      const card = this.planets.get(d.planetId)?.cards.get(d.pieceId);
      if (card) {
        this.cb.onPieceMoved(d.planetId, d.pieceId, card.piece.lat, card.piece.lon);
      }
    }
  };

  private onDbl = (e: MouseEvent) => {
    this.setPointer(e);
    const card = this.pickCard();
    if (card) {
      this.cb.onOpenPiece(card.planetId, card.pieceId);
      return;
    }
    const pid = this.pickPlanet();
    if (pid && !this.focus && !this.connectMode) {
      this.flyToPlanet(pid);
    }
  };

  // ---------- frame ----------

  private loop = (now: number) => {
    if (this.disposed) {
      return;
    }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const move = this.opts.motion !== "off";

    for (let i = this.tweens.length - 1; i >= 0; i--) {
      const tw = this.tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.step(k);
      if (k >= 1) {
        this.tweens.splice(i, 1);
        tw.done?.();
      }
    }

    if (move) {
      this.disc.rotation.y += dt * 0.012;
      this.stars.rotation.y += dt * 0.002;
      for (const [id, obj] of this.planets) {
        if (id !== this.focus && !(this.drag?.kind === "planet" && this.drag.id === id)) {
          obj.group.rotation.y += dt * 0.08;
        }
        const hover = this.hoverPlanet === id && !this.focus;
        const target = hover ? 1.07 : 1;
        obj.body.scale.setScalar(obj.body.scale.x + (target - obj.body.scale.x) * 0.2);
        obj.ring.rotation.z += dt * 0.25;
        (obj.label.material as THREE.SpriteMaterial).opacity = this.focus ? 0 : 1;
      }
      const t = now / 1000;
      this.pulses.forEach((p, i) => {
        const k = (t * 0.11 + p.offset) % 1;
        p.mesh.position.copy(p.curve.getPoint(k));
        p.mesh.scale.setScalar(0.8 + 0.4 * Math.sin(t * 3 + i));
      });
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    this.raf = requestAnimationFrame(this.loop);
  };
}
