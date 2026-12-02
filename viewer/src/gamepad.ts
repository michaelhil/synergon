// Game controllers steering the scene's views: an Xbox controller on Windows or macOS, or any pad the browser reports in
// the standard layout (https://w3c.github.io/gamepad/#remapping). The browser shows a pad to the page only after one of
// its buttons was pressed while the page was in front; from then on its state is read once per frame while a pad is
// connected, and nothing runs while none is (the idle page draws nothing, as before).
//
// Pure parts (dead zones, reading and merging the pads) are exported for the tests in gamepad.test.ts.

/** What the sticks, triggers and D-pad ask for in one frame: each axis -1 … 1 after the dead zone and response curve. */
export interface PadInput {
  /** left stick: x right, y down (as the browser reports it) */
  move: [number, number];
  /** right stick: x right, y down */
  turn: [number, number];
  /** right trigger minus left trigger: + zooms in */
  zoom: number;
  /** D-pad up minus down */
  rise: number;
  /** the left stick is pressed in (moves faster) */
  boost: boolean;
}
export type PadButton = "a" | "b" | "x" | "y" | "lb" | "rb" | "view" | "menu" | "ls" | "rs" | "up" | "down" | "left" | "right";
/** The standard layout's button indices (6 and 7 are the triggers, read as values; 16 the Xbox button, kept by the system). */
const BUTTONS: [PadButton, number][] = [
  ["a", 0], ["b", 1], ["x", 2], ["y", 3], ["lb", 4], ["rb", 5], ["view", 8], ["menu", 9], ["ls", 10], ["rs", 11],
  ["up", 12], ["down", 13], ["left", 14], ["right", 15],
];
/** Dead zones: worn sticks rest up to about 0.15 off centre; triggers rest at 0. */
export const PAD_DEAD = { stick: 0.18, trigger: 0.06 };

/** A stick with a round dead zone, rescaled so that motion starts from 0 at its edge, and a squared response for fine
 *  control near the centre (full deflection stays 1). */
export function stick(x: number, y: number, dead = PAD_DEAD.stick): [number, number] {
  const m = Math.hypot(x, y);
  if (!(m > dead)) return [0, 0];
  const k = Math.min(1, (m - dead) / (1 - dead)), r = (k * k) / m;
  return [x * r, y * r];
}
/** A trigger (0 … 1) with a dead zone and a squared response. */
export function trigger(v: number, dead = PAD_DEAD.trigger): number {
  if (!(v > dead)) return 0;
  const k = Math.min(1, (v - dead) / (1 - dead));
  return k * k;
}
/** The pads' raw state merged into one: the strongest value of each axis and every pressed button. Safari on macOS may
 *  list one Xbox controller twice; merging reads it once. Pads not in the standard layout are counted, not read. */
export function readPads(pads: readonly (Gamepad | null)[]): { input: PadInput; pressed: Set<PadButton>; standard: number; other: number } {
  const axes = [0, 0, 0, 0], pressed = new Set<PadButton>();
  let lt = 0, rt = 0, standard = 0, other = 0;
  for (const pad of pads) {
    if (!pad || pad.connected === false) continue;
    if (pad.mapping !== "standard") { other++; continue; }
    standard++;
    for (let i = 0; i < 4; i++) { const v = pad.axes[i] ?? 0; if (Math.abs(v) > Math.abs(axes[i])) axes[i] = v; }
    lt = Math.max(lt, pad.buttons[6]?.value ?? 0); rt = Math.max(rt, pad.buttons[7]?.value ?? 0);
    for (const [name, i] of BUTTONS) if (pad.buttons[i]?.pressed) pressed.add(name);
  }
  const input: PadInput = {
    move: stick(axes[0], axes[1]), turn: stick(axes[2], axes[3]), zoom: trigger(rt) - trigger(lt),
    rise: (pressed.has("up") ? 1 : 0) - (pressed.has("down") ? 1 : 0), boost: pressed.has("ls"),
  };
  return { input, pressed, standard, other };
}
export const still = (s: PadInput) => !s.move[0] && !s.move[1] && !s.turn[0] && !s.turn[1] && !s.zoom && !s.rise;

export interface PadHandler {
  /** every frame in which a stick, a trigger or the D-pad is off rest; `dt` in seconds (at most 0.05) */
  steer(input: PadInput, dt: number): void;
  /** a button went down */
  press(button: PadButton): void;
  /** the number of readable pads changed; `other` pads are connected but not in the standard layout */
  connected(standard: number, other: number): void;
}
/** Watch the browser's game controllers. Returns a function that stops watching. */
export function watchGamepads(handler: PadHandler): () => void {
  if (typeof navigator === "undefined" || typeof navigator.getGamepads !== "function") return () => {};
  let frame = 0, last = 0, before = new Set<PadButton>(), counted = "0/0", stopped = false;
  const pads = () => { try { return navigator.getGamepads(); } catch { return []; } };   // a policy may forbid them
  const tick = (now: number) => {
    frame = 0;
    if (stopped) return;
    const { input, pressed, standard, other } = readPads(pads());
    const count = standard + "/" + other;
    if (count !== counted) { counted = count; handler.connected(standard, other); }
    if (!standard && !other) { before = new Set(); last = 0; return; }   // no pad left: stop until one connects again
    const dt = last ? Math.min(0.05, Math.max(0, (now - last) / 1000)) : 0;
    last = now;
    for (const b of pressed) if (!before.has(b)) handler.press(b);
    before = pressed;
    if (dt > 0 && !still(input)) handler.steer(input, dt);
    frame = requestAnimationFrame(tick);
  };
  const start = () => { if (!frame && !stopped) { last = 0; frame = requestAnimationFrame(tick); } };
  // a disconnect is read by the next frame; a connect starts the frames again
  window.addEventListener("gamepadconnected", start);
  window.addEventListener("gamepaddisconnected", start);
  // a pad the browser already shows this page (after a reload in some browsers)
  if ([...pads()].some(p => p)) start();
  return () => {
    stopped = true; cancelAnimationFrame(frame); frame = 0;
    window.removeEventListener("gamepadconnected", start); window.removeEventListener("gamepaddisconnected", start);
  };
}
