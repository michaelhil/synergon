// Builds the programs of the 3D view one after the other, the page staying responsive, and decides what each object is drawn with until
// its own is ready (2026-12-03). A program costs twice: its library, which the driver builds on a thread of its own, and at its first
// draw the pipeline, which the graphics process makes while every picture waits (0.1 to 0.35 s each on an M2 that has never seen it;
// 50 programs in the demo). So every program is asked for here, and drawn once here with a triangle outside the view, before anything
// is shown with it.
//
//   new to the machine   four at a time, the most urgent first (the people, then the room), each pipeline on its own, none while the camera
//                        moves; the room is drawn in the first look meanwhile (first-look.ts)
//   from the caches      a returning visitor: all together, in 0.1 s; nothing is shown before its own programs, as ever
//
// What is the same program is told by `kind` (what three makes a program from, roughly) and made sure of with three itself before an
// object is shown (`confirm`). Numbers: runtime-lighting.toml [queue], [first_look].
import * as THREE from "three";
import { LIGHTING } from "./room-lighting-params.ts";
import { FirstLook, stands } from "./first-look.ts";

const Q = LIGHTING.queue, F = LIGHTING.first_look, LAYER = 30, sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
/** `?look=first` on a local installation keeps the first look (pictures for the designer). */
const HOLD = typeof location !== "undefined" && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname) && new URLSearchParams(location.search).get("look") === "first";
type Drawn = THREE.Mesh | THREE.Line;
/** One object in one pass: the view, the shadow maps (with a material of their own), or a drawing apart from the scene (`target`). */
export interface Pass { object: Drawn; material: THREE.Material; shadow?: boolean; target?: THREE.WebGLRenderTarget }
/** Most urgent first. */
export enum Turn { First, Person, Room, Later }
interface Job extends Pass { turn: Turn; kind: string; asked: number; programs: Program[]; done(): void; end: Promise<void> }
interface Program { program: WebGLProgram; isReady(): boolean }
const SLOTS = ["map", "alphaMap", "aoMap", "bumpMap", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "envMap", "lightMap", "clearcoatMap", "clearcoatNormalMap", "clearcoatRoughnessMap", "sheenColorMap", "sheenRoughnessMap",
  "specularColorMap", "specularIntensityMap", "iridescenceMap", "transmissionMap", "thicknessMap", "anisotropyMap", "displacementMap"], LOBES = ["clearcoat", "sheen", "iridescence", "transmission", "anisotropy", "alphaTest", "dispersion"];
/** What three makes a program from, as far as this view varies it. */
export function kind({ object: o, material: m, shadow, target }: Pass): string {
  const a = m as any, g = o.geometry, morph = g.morphAttributes;
  return [shadow ? "shadow" : target ? "apart" : "view", a.type, m.customProgramCacheKey(), m.side, m.forceSinglePass, m.transparent, m.blending === THREE.NormalBlending, m.alphaToCoverage, m.premultipliedAlpha, m.vertexColors, m.toneMapped, a.flatShading, a.depthPacking,
    LOBES.map(k => a[k] > 0 ? 1 : 0).join(""), SLOTS.map(k => a[k] ? 1 + a[k].channel : 0).join(""), JSON.stringify(a.defines ?? 0), a.isShaderMaterial ? a.vertexShader.length + "+" + a.fragmentShader.length : "",
    (o as THREE.SkinnedMesh).isSkinnedMesh, morph.position?.length, morph.normal?.length, g.attributes.normal ? 1 : 0, g.attributes.tangent ? 1 : 0, g.attributes.color?.itemSize, o.type].join("|");
}

export class ShaderQueue {
  private readonly first: FirstLook;
  /** Programs whose pipeline is made, the kinds that have one, and materials sure of theirs. */
  private warm = new WeakSet<object>();
  private kinds = new Set<string>();
  private sure = new WeakSet<THREE.Material>();
  /** Materials objects are drawn with (the first look until then). */
  private shown = new WeakSet<THREE.Material>();
  private wanted = new WeakSet<THREE.Material>();
  private jobs: Job[] = [];
  private running = false;
  private width = 1;
  /** This machine has seen the programs: they come from a cache (until one does not). */
  private cached = false;
  /** The room's objects that wait for their own programs: how many calls of `want` are out, and since when. */
  private out = 0;
  private since = 0;
  private bodies = 0;
  /** Which graphics context this is (`lost`). */
  private era = 0;
  /** Changes of the view that come with the full look (`withFull`). */
  private under: (() => void)[] = [];
  private timer = 0;
  private firstReady = false;
  private standing = false;
  private veil: HTMLCanvasElement | null = null;
  private revealing = 0;
  /** Objects may have come or changed their material: the next drawing looks again. */
  dirty = true;
  /** The lit programs read the studio environment: they wait for it. */
  private lit: () => void = () => {};
  private environment: Promise<void> = new Promise(r => { this.lit = r; });
  private readonly camera = new THREE.OrthographicCamera();
  /** What the first programs are built with; kept, as a material that goes takes its program along. */
  private readonly probe: THREE.Mesh;
  private readonly depth = new THREE.MeshDepthMaterial({ side: THREE.BackSide });
  /** How much longer (ms) the pipelines of this visit wait for a camera that keeps moving; whole again with the full look. */
  private patience = 1000 * Q.moving_wait;
  /** The browser says when a program is built (Firefox does not: each is waited for, one at a time). */
  private readonly tells: boolean;
  /** `frame`: draw the whole view at the next frame, with its shadow maps if what casts is another; `busy`: the camera moves or something
   *  is dragged; `loading`: objects or people are still to come; `changed`: `full` may be another. */
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private roots: THREE.Object3D[], private frame: (cast: boolean) => void, private busy: () => boolean, private loading: () => boolean, private changed: () => void) {
    this.first = new FirstLook(scene); this.probe = this.first.probe(); this.tells = r.extensions.has("KHR_parallel_shader_compile");
    this.camera.layers.set(LAYER);
  }
  private get gl() { return this.r.getContext() as WebGL2RenderingContext; }
  /** Everything drawn is drawn with its own material, and nothing is fading. */
  get full() { return !this.missing && !this.revealing && !this.dirty; }
  /** Something is drawn in the first look, or not at all, for want of its program. */
  /** The room stands in the first look, or that is fading. */
  get early() { return this.standing || !!this.veil; }
  get missing() { return !!this.out || !!this.bodies || this.standing || !!this.veil; }
  /** The room's instances some part of which the last drawing left out. */
  readonly absent = new Set<string>();

  /** The first look's program and the one of the room's shadows, asked for before the scene has arrived. Resolves when they are there:
   *  true when that took no longer than from a cache. */
  async begin(): Promise<boolean> {
    const t = performance.now(), probe = this.probe, { depth } = this;
    await Promise.all([{ object: probe, material: probe.material as THREE.Material }, { object: probe, material: depth, shadow: true }].map(p => this.ask(p, Turn.First)));
    this.firstReady = true; this.dirty = true; this.frame(true);
    return this.cached = performance.now() - t < 1000 * F.wait / 2;
  }
  /** Settles when the room stands in the first look on the screen, or does not need it (2 s at most: a hidden page draws nothing). */
  async drawn() { for (const t = performance.now(); (!this.drawings || performance.now() - this.came < 150) && performance.now() - t < 2000;) await sleep(20); await this.finished(); await sleep(50); }
  /** Drawings so far, since the graphics context is there, that showed something in the first look (checks: none for a returning visitor). */
  drawings = 0;
  /** When objects last came that were not there before. */
  private came = 0;
  /** The studio environment is built. */
  go() { this.lit(); }

  /** A change of the view that the first look must not show (the cabling's glass floor): made with the full look, under its fade; at once
   *  where that is there. */
  withFull(change: () => void) { if (this.out || this.standing) this.under.push(change); else change(); }

  // ---- what an object is drawn with
  /** Before a drawing: what is not sure of its program is drawn in the first look, or not at all. Returns how to undo it. */
  swap(): () => void {
    if (this.full) return () => {};
    const missing: Pass[] = [];
    for (const root of this.roots) root.traverseVisible(o => { const m = (o as Drawn).material; if (m && !Array.isArray(m) && ((o as THREE.Mesh).isMesh || (o as THREE.Line).isLine) && !this.shown.has(m)) missing.push({ object: o as Drawn, material: m }); });
    this.dirty = false; this.absent.clear();
    // a person is left out until everything of it is there: the first look is the room's
    const person = (p: Pass) => (p.object as THREE.SkinnedMesh).isSkinnedMesh || p.object.name === "contact-shadow";
    // what has all its programs already (another chair) is shown at once, unless the room still stands in the first look; what comes
    // together is shown together, never an object without its screens
    const lacks = this.standing ? missing : this.confirm(missing), together = lacks.some(p => !person(p)), left = this.standing ? missing : missing.filter(p => together && !person(p) || lacks.includes(p));
    for (const p of missing) if (!left.includes(p)) this.shown.add(p.material);
    if (!left.length) { if (!this.out) this.changed(); return () => {}; }
    const unasked = left.filter(p => !this.wanted.has(p.material) && !this.sure.has(p.material));
    const body = unasked.filter(person), fresh = unasked.filter(p => !person(p));
    if (body.length) { for (const p of body) this.wanted.add(p.material); this.bodies++; const { era } = this; void this.want(body, Turn.Person).then(() => { if (era !== this.era) return; this.bodies--; this.show(body); this.dirty = true; this.frame(true); }); }
    if (fresh.length) {
      this.came = performance.now(); if (!this.out++) this.since = this.came;
      for (const p of fresh) this.wanted.add(p.material);
      const { era } = this; void this.want(fresh, Turn.Room).then(() => { if (era !== this.era) return; this.out--; if (!this.out) void this.reveal(); });
    }
    const late = HOLD ? 0 : this.since + 1000 * F.wait - performance.now();
    if (!this.standing && this.out && this.firstReady && late <= 0) { this.standing = true; this.frame(true); this.changed(); }
    else if (!this.standing && !this.timer) this.timer = window.setTimeout(() => { this.timer = 0; if (this.out) this.frame(true); }, Math.max(20, late + 1));
    const undo: (() => void)[] = [];
    for (const { object: o, material: m } of left) {
      if (this.standing && stands(m) && !person({ object: o, material: m })) { o.material = this.first.standIn(m); this.first.own.set(o, m); undo.push(() => { o.material = m; }); }
      else { if (o.userData.roomInstance) this.absent.add(o.userData.roomInstance); const mask = o.layers.mask; o.layers.mask = 0; undo.push(() => { o.layers.mask = mask; }); }
    }
    return () => { for (const u of undo) u(); if (this.standing) this.drawings++; this.first.own.clear(); };
  }
  /** Everything the room was waiting for is there: the first look fades out over the full one, unless it was never shown. */
  private async reveal() {
    const turn = ++this.revealing, { era } = this, over = () => turn !== this.revealing || era !== this.era;
    const show = () => { for (const change of this.under.splice(0)) change(); for (const root of this.roots) root.traverse(o => { const m = (o as Drawn).material; if (m && !Array.isArray(m) && this.sure.has(m)) this.shown.add(m); }); this.standing = false; this.dirty = true; this.frame(true); };
    if (!this.standing) show();
    else {
      // no pipeline is being made while it fades: the queue waits (see `run`), and what is being built, people above all, comes first
      for (let t = performance.now(), last = t; HOLD || ((this.running || this.loading() || performance.now() - last < 1000 * Q.quiet) && performance.now() - t < 1000 * Q.quiet_wait) || this.making;) { if (over()) return; if (this.running || this.loading()) last = performance.now(); await sleep(20); }
      if (this.out) { this.revealing = 0; return; }      // more has arrived: revealed together, when that is ready
      this.unveil(); const picture = this.r.domElement, veil = this.veil = document.createElement("canvas");
      veil.width = picture.width; veil.height = picture.height; veil.getContext("2d")!.drawImage(picture, 0, 0); veil.className = "rv-first-look";
      Object.assign(veil.style, { position: "absolute", left: picture.offsetLeft + "px", top: picture.offsetTop + "px", width: picture.clientWidth + "px", height: picture.clientHeight + "px", pointerEvents: "none" });
      if (!this.busy() && !document.hidden) picture.after(veil); else this.veil = null;
      show();
      let timely = 0, last = 0; const until = performance.now() + 1000 * F.timely_wait;
      while (this.veil === veil && timely < 2 && performance.now() < until) { const now = await new Promise<number>(r => requestAnimationFrame(r)); timely = last && now - last <= 1000 * F.timely ? timely + 1 : 0; last = now; this.frame(false); }
      if (this.veil === veil && timely >= 2 && !matchMedia("(prefers-reduced-motion: reduce)").matches) { veil.style.transition = `opacity ${F.fade}s`; veil.style.opacity = "0"; for (let t = 0; this.veil === veil && t < 1000 * F.fade; t += 20) await sleep(20); }
      if (this.veil === veil) this.unveil();
      if (over()) return;
    }
    this.revealing = 0; this.patience = 1000 * Q.moving_wait; this.changed(); void this.run();
  }
  /** The camera moves: what is left of the first look goes at once (a still picture over a turning room is a ghost). */
  unveil() { if (!this.veil) return; this.veil.remove(); this.veil = null; this.changed(); }

  // ---- building
  /** Build the programs of these, and their pipelines: resolves when they can be drawn without a wait. */
  async want(passes: Pass[], turn: Turn): Promise<void> { for (let era = -1; era !== this.era;) { ({ era } = this); await this.build(passes, turn, era); } }
  private async build(passes: Pass[], turn: Turn, era: number) {
    if (turn !== Turn.First) await this.environment;
    passes = passes.filter(p => !this.sure.has(p.material)); if (!passes.length) return;
    if (this.cached) await this.together(passes);
    for (let left = passes.filter(p => !this.sure.has(p.material)), round = 0; era === this.era && left.length && round < 4; round++) {
      const one = new Map(left.map(p => [kind(p), p]));
      await Promise.all([...one.values()].map(p => this.ask(p, turn, round > 0)));
      left = this.confirm(left);
    }
    if (era === this.era) for (const p of passes) this.sure.add(p.material);
  }
  /** From the caches: all asked for at once, their pipelines left to the first drawing (a few milliseconds each). What is not there
   *  after a moment is new after all, and goes the way of a first visit. */
  private async together(passes: Pass[]) {
    const by = new Map<unknown, Pass[]>(); for (const p of passes) { const into = p.target ?? !!p.shadow; (by.get(into) ?? by.set(into, []).get(into)!).push(p); }
    for (const group of by.values()) this.compile(group);
    const { era } = this, there = (p: Pass) => this.programs(p.material).every(q => this.warm.has(q) || q.isReady());
    for (const t = performance.now(); era === this.era && !passes.every(there);) { if (performance.now() - t > 1000 * Q.quick) { this.cached = false; break; } await sleep(4); }
    if (era !== this.era) return;
    // a seat contact's pass is drawn while its person is posed, the longest work of a visit: its pipelines are made before, a frame apart
    const apart = passes.filter(p => p.target && there(p) && !this.programs(p.material).every(q => this.warm.has(q)));
    if (apart.length) { this.draw(apart); await new Promise<void>(done => { const t = setTimeout(done, 50); requestAnimationFrame(() => { clearTimeout(t); done(); }); }); }
    for (const p of passes) if (there(p)) { for (const q of this.programs(p.material)) this.warm.add(q); this.kinds.add(kind(p)); this.sure.add(p.material); }
  }
  /** Shown with their own materials from now on (a person built by `want`). */
  show(passes: Pass[]) { for (const p of passes) if (!p.shadow && !p.target) this.shown.add(p.material); }
  /** Those of them whose program is not there. The others are sure of theirs. */
  private confirm(passes: Pass[]): Pass[] {
    const known = passes.filter(p => this.kinds.has(kind(p)) && !this.sure.has(p.material));
    for (const group of [known.filter(p => !p.shadow && !p.target), known.filter(p => p.shadow), ...known.filter(p => p.target).map(p => [p])]) if (group.length) this.compile(group);
    for (const p of known) if (this.programs(p.material).every(q => this.warm.has(q))) this.sure.add(p.material);
    return passes.filter(p => !this.sure.has(p.material));
  }
  /** Every program three has for a material (two for glass drawn from behind and in front). */
  private programs(m: THREE.Material): Program[] { return [...((this.r as any).properties.get(m).programs as Map<string, Program> | undefined)?.values() ?? []]; }
  private ask(p: Pass, turn: Turn, again = false): Promise<void> {
    const k = kind(p); if (this.kinds.has(k) && !again) return Promise.resolve();
    const same = this.jobs.find(j => j.kind === k && !again); if (same) { same.turn = Math.min(same.turn, turn); return same.end; }
    let done = () => {}; const end = new Promise<void>(r => { done = r; });
    this.jobs.push({ ...p, turn, kind: k, asked: 0, programs: [], done, end }); void this.run();
    return end;
  }
  /** three's programs for these objects in their pass (all of one pass): linked now if they are new. */
  private compile(passes: Pass[]) {
    const { r } = this, p = passes[0]!, before = r.getRenderTarget(), own = passes.map(q => q.object.material);
    if (this.gl.isContextLost()) return;
    this.light(); passes.forEach(q => { q.object.material = q.material; });
    r.setRenderTarget(p.target ?? (p.shadow ? this.shadowMap() : null));
    // a scene of just these objects, wherever they hang
    const these = { traverse: (f: (o: THREE.Object3D) => void) => passes.forEach(q => f(q.object)), traverseVisible: () => {} } as unknown as THREE.Scene;
    // what cannot be made into a program is said here and again by the drawing that needs it, and keeps nobody waiting
    try { r.compile(these, this.camera, p.target ? new THREE.Scene() : this.scene); } catch (e) { console.error(e); } finally { r.setRenderTarget(before); passes.forEach((q, i) => { q.object.material = own[i]!; }); }
  }
  /** Every light three counts is seen by the queue's camera too: another number of lights would be another program. */
  private light() { this.scene.traverse(o => { if ((o as THREE.Light).isLight && o.layers.isEnabled(0)) o.layers.enable(LAYER); }); }
  private map: THREE.WebGLRenderTarget | null = null;
  /** A target like a shadow map (WebGLShadowMap): a pipeline is made for what it draws into. */
  private shadowMap() { return this.map ??= new THREE.WebGLRenderTarget(8, 8, { depthTexture: new THREE.DepthTexture(8, 8, THREE.UnsignedIntType) }); }
  /** Draw a triangle of each, outside the view: the pipelines are made now. `side`: one of the two glass is drawn from (two programs). */
  private draw(jobs: Pass[], side?: THREE.Side) {
    const { r } = this, auto = r.autoClear, sh = [r.shadowMap.autoUpdate, r.shadowMap.needsUpdate] as const, target = r.getRenderTarget(), port = r.getViewport(new THREE.Vector4());
    if (this.gl.isContextLost()) return;
    this.light(); r.autoClear = false; r.shadowMap.autoUpdate = r.shadowMap.needsUpdate = false;
    for (const j of jobs) {
      const o = j.object, g = o.geometry, range = { ...g.drawRange }, p = new (o.constructor as new (g: THREE.BufferGeometry, m: THREE.Material) => Drawn)(g, j.material);
      if (o instanceof THREE.SkinnedMesh) { (p as THREE.SkinnedMesh).bindMode = o.bindMode; (p as THREE.SkinnedMesh).bind(o.skeleton, o.bindMatrix); }
      p.morphTargetInfluences = o.morphTargetInfluences; p.morphTargetDictionary = o.morphTargetDictionary; p.receiveShadow = o.receiveShadow; p.frustumCulled = false; p.layers.set(LAYER);
      g.setDrawRange(0, 3); const both = j.material.side; if (side !== undefined) { j.material.side = side; j.material.needsUpdate = true; }
      const scene = j.target ? new THREE.Scene() : this.scene, into = j.target ?? (j.shadow ? this.shadowMap() : null);
      r.setRenderTarget(into); if (into) into.viewport.set(-16, -16, 8, 8); else r.setViewport(-16, -16, 8, 8);
      if (into) r.setRenderTarget(into);
      scene.add(p);
      try { r.render(scene, this.camera); } catch (e) { console.error(e); } finally { scene.remove(p); g.setDrawRange(range.start, range.count); if (side !== undefined) { j.material.side = both; j.material.needsUpdate = true; } if (into) into.viewport.set(0, 0, into.width, into.height); }
    }
    r.setRenderTarget(target); r.setViewport(port); r.autoClear = auto; r.shadowMap.autoUpdate = sh[0]; r.shadowMap.needsUpdate = sh[1];
  }
  /** Settles when the graphics process has done everything asked of it. */
  private async finished() {
    const { gl } = this, s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!s) return;
    // (null once the context was lost: an old fence never says it is done)
    while (gl.getSyncParameter(s, gl.SYNC_STATUS) === gl.UNSIGNALED) await sleep(4);
    gl.deleteSync(s);
  }
  /** A pipeline is being made. */
  private making = false;
  private async run() {
    if (this.running) return; this.running = true;
    const asked: Job[] = []; let slice = performance.now(), { era } = this;
    try {
      while (this.jobs.length || asked.length) {
        // the context was lost and came back: nothing is ever said of what was being built; who waits for it asks again (`want`)
        if (era !== this.era) { era = this.era; for (const j of asked.splice(0)) j.done(); continue; }
        while (this.jobs.length && asked.length < this.width) {
          const j = this.jobs.reduce((a, b) => b.turn < a.turn ? b : a); this.jobs.splice(this.jobs.indexOf(j), 1); asked.push(j);
          this.compile([j]); j.programs = this.programs(j.material); j.asked = performance.now();
          if (performance.now() - slice > 8) { await sleep(0); slice = performance.now(); }
        }
        const there = asked.filter(j => j.programs.every(p => this.warm.has(p)));
        for (const j of there) { this.kinds.add(j.kind); asked.splice(asked.indexOf(j), 1); j.done(); }
        if (there.length) continue;
        const ready = asked.filter(j => j.programs.every(p => p.isReady() !== false));      // null: of a context that is gone
        if (!ready.length) { await sleep(4); slice = performance.now(); if (performance.now() - asked[0]!.asked > 1000 * Q.quick) this.width = Q.ahead; continue; }
        const quick = this.tells && performance.now() - ready[0]!.asked <= 1000 * Q.quick;
        const batch = quick ? ready : ready.slice(0, 1), m = batch[0]!.material, one = batch.length === 1 && m.transparent && m.side === THREE.DoubleSide && !m.forceSinglePass;
        let t = 0;
        for (const side of one ? [THREE.BackSide, THREE.FrontSide] : [undefined]) {
          // a pipeline holds every picture: not while the camera moves (for a while), not while the first look fades
          while ((this.revealing && this.veil) || (!quick && this.busy() && this.patience > 0)) { if (!this.veil) this.patience -= 30; await sleep(30); }
          t = performance.now(); this.making = true; this.draw(batch, side); await this.finished(); this.making = false;
        }
        slice = performance.now();
        for (const j of batch) for (const p of j.programs) this.warm.add(p);
        this.width = quick && performance.now() - t <= 1000 * Q.quick ? Math.min(64, this.width * 2) : Q.ahead;
      }
    } finally { this.running = this.making = false; for (const j of asked) j.done(); }
  }
  /** The graphics context came back: every program is gone, and so is what waited for them (each drawing asks for what it needs). */
  lost() {
    this.era++; this.warm = new WeakSet(); this.kinds = new Set(); this.sure = new WeakSet(); this.shown = new WeakSet(); this.wanted = new WeakSet();
    this.out = this.bodies = 0; this.revealing = 0; this.drawings = 0; this.firstReady = this.standing = this.cached = false; this.patience = 1000 * Q.moving_wait; this.dirty = true; this.width = 1;
    for (const j of this.jobs.splice(0)) j.done();
    this.lit(); this.environment = new Promise(r => { this.lit = r; });
    this.unveil();
  }
  dispose() { clearTimeout(this.timer); this.unveil(); this.revealing++; for (const j of this.jobs.splice(0)) j.done(); this.map?.depthTexture?.dispose(); this.map?.dispose(); this.probe.geometry.dispose(); this.depth.dispose(); this.first.dispose(); }
}
