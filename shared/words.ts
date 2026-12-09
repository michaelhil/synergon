// Plain-language wording, shared by the page and the server: names of parts, what a click picks first, and how each
// adjustment is called, with a word for each end of its travel. Pure data;
// nothing here touches the model. Everything falls back to the description file's own labels, so a
// part or joint added later still appears (with its generated name) until a word is written for it.
import type { ManifestComponent, ManifestJoint } from './manifest.ts';

// ---------------------------------------------------------------------------------------------- parts
/** [full name, name inside its own row]; `$s` is "Left"/"Right", `$n` a number. */
const PART_RULES: [RegExp, string, string?][] = [
  [/^C_platform$/, 'Platform deck', 'Deck'],
  [/^C_platform_fitting_(\d+)$/, 'Deck pull handle $n', 'Pull handle $n'],
  [/^C_seat_pedestal$/, 'Seat pedestal', 'Pedestal'],
  [/^C_seat_carrier$/, 'Seat mount', 'Mount'],
  [/^C_seat_base$/, 'Seat frame', 'Frame'],
  [/^C_seat_pan$/, 'Seat cushion', 'Cushion'],
  [/^C_seat_hub_([LR])$/, '$s backrest hinge cover', '$s hinge cover'],
  [/^C_seat_back_shell$/, 'Backrest shell'],
  [/^C_seat_back_cushion$/, 'Backrest cushion'],
  [/^C_seat_headrest$/, 'Headrest'],
  [/^C_pod_shell_([LR])$/, '$s armrest housing', 'Housing'],
  [/^C_pod_plate_([LR])$/, '$s armrest top plate', 'Top plate'],
  [/^C_pod_armrest_([LR])$/, '$s armrest pad', 'Armrest pad'],
  [/^C_joy_base_([LR])$/, '$s joystick base', 'Joystick base'],
  [/^C_joy_lever_([LR])$/, '$s joystick grip', 'Joystick grip'],
  [/^C_pod_keyswitch_([LR])$/, '$s key switch', 'Key switch'],
  [/^C_pod_button_([LR])_(\d+)$/, '$s button $n', 'Button $n'],
  [/^C_pod_estop_[LR]$/, 'Emergency stop'],
  [/^C_ts_arm$/, 'Touchscreen arm'],
  [/^C_ts_screen$/, 'Touchscreen display'],
  [/^C_stand_column_([LR])$/, '$s stand column', '$s column'],
  [/^C_stand_shelf$/, 'Shelf'],
  [/^C_stand_soundbar$/, 'Soundbar'],
  [/^C_stand_monarm$/, 'Monitor arm'],
  [/^C_stand_monitor$/, 'Monitor'],
  [/^C_pedal_base$/, 'Pedal base'],
  [/^C_pedal_arm_1$/, 'Left pedal'], [/^C_pedal_arm_2$/, 'Middle pedal'], [/^C_pedal_arm_3$/, 'Right pedal'],
];
/** A generated label made presentable: no bracketed detail, no builder's words. */
export function tidyLabel(label: string): string {
  const s = label.replace(/\s*\([^)]*\)/g, '').replace(/\s+assembly$/i, '').replace(/\bpod\b/gi, 'armrest').replace(/\bactive area\b/gi, 'screen').trim();
  return s ? s[0].toUpperCase() + s.slice(1) : label;
}
function fill(t: string, m: RegExpMatchArray): string {
  const side = m.slice(1).find((x) => x === 'L' || x === 'R'), num = m.slice(1).find((x) => /^\d+$/.test(x));
  return t.replace('$s', side === 'L' ? 'Left' : side === 'R' ? 'Right' : '').replace('$n', num ?? '').trim();
}
/** Plain name of a part: `full` stands alone, `short` is used inside its row of a list. */
export function partName(it: Pick<ManifestComponent, 'id' | 'label'>): { full: string; short: string } {
  for (const [re, full, short] of PART_RULES) { const m = it.id.match(re); if (m) return { full: fill(full, m), short: fill(short ?? full, m) }; }
  const t = tidyLabel(it.label); return { full: t, short: t };
}

/** Things made of several parts that a first click picks as one (a second click picks the single part). */
export const UNITS: { id: string; name: string; parts: string[] }[] = [
  { id: 'joystick_L', name: 'Left joystick', parts: ['C_joy_base_L', 'C_joy_lever_L'] },
  { id: 'joystick_R', name: 'Right joystick', parts: ['C_joy_base_R', 'C_joy_lever_R'] },
  { id: 'touchscreen', name: 'Touchscreen', parts: ['C_ts_arm', 'C_ts_screen'] },
];
/** Rows that a first click on any of their parts picks as a whole. */
export const WHOLE_ROWS = ['platform', 'seat', 'pedals'];

// ---------------------------------------------------------------------------------------------- adjustments
/** One number a person can change: a joint, or one angle of a three-angle mount (`comp`). */
export interface AdjWord {
  key: string; joint: string; comp: number | null;
  label: string; lo: string; hi: string;
  /** shown the other way round (the joint's positive direction is the word on the left) */
  flip: boolean;
  /** heading the control sits under when a card holds several things */
  section: string; order: number;
  /** the other half of a two-direction pad: [key of the left-right value, key of the up-down value] */
  pad?: [string, string]; padLabel?: string;
  /** tucked under "Fine adjustments" */
  fine?: boolean;
}
type Rule = [RegExp, number | null, Partial<AdjWord> & { label: string; lo: string; hi: string; section: string; order: number }];
const ADJ_RULES: Rule[] = [
  [/^J_seat_slide$/, null, { label: 'Forward / back', lo: 'back', hi: 'forward', section: 'Seat position', order: 10 }],
  [/^J_seat_height$/, null, { label: 'Height', lo: 'lower', hi: 'higher', section: 'Seat position', order: 11 }],
  [/^J_seat_recline$/, null, { label: 'Recline', lo: 'upright', hi: 'reclined', section: 'Backrest', order: 12 }],
  [/^J_seat_swivel$/, null, { label: 'Swivel', lo: 'right', hi: 'left', section: 'Turn and tilt', order: 13 }],
  [/^J_seat_tilt$/, null, { label: 'Seat tilt', lo: 'back', hi: 'forward', section: 'Turn and tilt', order: 14 }],
  [/^J_pod_armrest_([LR])$/, null, { label: 'Forward / back', lo: 'back', hi: 'forward', section: '$s armrest pad', order: 20 }],
  [/^J_joy_([LR])_roll$/, null, { label: 'Left / right', lo: 'left', hi: 'right', section: '$s joystick', order: 30, pad: ['J_joy_$S_roll', 'J_joy_$S_pitch'], padLabel: 'Push the stick' }],
  [/^J_joy_([LR])_pitch$/, null, { label: 'Forward / back', lo: 'back', hi: 'forward', section: '$s joystick', order: 31, pad: ['J_joy_$S_roll', 'J_joy_$S_pitch'], padLabel: 'Push the stick' }],
  [/^J_ts_arm$/, 0, { label: 'Lean sideways', lo: 'left', hi: 'right', section: 'Touchscreen arm', order: 40, pad: ['J_ts_arm:0', 'J_ts_arm:1'], padLabel: 'Lean the arm' }],
  [/^J_ts_arm$/, 1, { label: 'Lean', lo: 'back', hi: 'forward', section: 'Touchscreen arm', order: 41, pad: ['J_ts_arm:0', 'J_ts_arm:1'], padLabel: 'Lean the arm' }],
  [/^J_ts_arm$/, 2, { label: 'Twist', lo: 'right', hi: 'left', section: 'Touchscreen arm', order: 42, fine: true }],
  [/^J_ts_screen$/, 2, { label: 'Turn', lo: 'left', hi: 'right', section: 'Touchscreen display', order: 50, pad: ['J_ts_screen:2', 'J_ts_screen:1'], padLabel: 'Turn and tilt the display' }],
  [/^J_ts_screen$/, 1, { label: 'Tilt', lo: 'down', hi: 'up', section: 'Touchscreen display', order: 51, pad: ['J_ts_screen:2', 'J_ts_screen:1'], padLabel: 'Turn and tilt the display' }],
  [/^J_ts_screen$/, 0, { label: 'Level', lo: 'left side down', hi: 'right side down', section: 'Touchscreen display', order: 52, fine: true }],
  [/^J_mon_height$/, null, { label: 'Height', lo: 'lower', hi: 'higher', section: 'Monitor', order: 60 }],
  [/^J_mon_pan$/, null, { label: 'Turn', lo: 'left', hi: 'right', section: 'Monitor', order: 61, pad: ['J_mon_pan', 'J_mon_tilt'], padLabel: 'Turn and tilt' }],
  [/^J_mon_tilt$/, null, { label: 'Tilt', lo: 'down', hi: 'up', section: 'Monitor', order: 62, pad: ['J_mon_pan', 'J_mon_tilt'], padLabel: 'Turn and tilt' }],
  [/^J_pedal_tray$/, null, { label: 'Forward / back', lo: 'back', hi: 'forward', section: 'Pedal tray', order: 70 }],
  [/^J_pedal_1$/, null, { label: 'Left pedal', lo: 'released', hi: 'pressed', section: 'Press', order: 71 }],
  [/^J_pedal_2$/, null, { label: 'Middle pedal', lo: 'released', hi: 'pressed', section: 'Press', order: 72 }],
  [/^J_pedal_3$/, null, { label: 'Right pedal', lo: 'released', hi: 'pressed', section: 'Press', order: 73 }],
  // a desk's adjustments (the operator desk's)
  [/^J_desk_height$/, null, { label: 'Height', lo: 'lower', hi: 'higher', section: 'Desk', order: 80 }],
  [/^J_small_tilt_1$/, null, { label: 'Tilt', lo: 'upright', hi: 'back', section: 'Left small display', order: 81 }],
  [/^J_small_tilt_2$/, null, { label: 'Tilt', lo: 'upright', hi: 'back', section: 'Middle small display', order: 82 }],
  [/^J_small_tilt_3$/, null, { label: 'Tilt', lo: 'upright', hi: 'back', section: 'Right small display', order: 83 }],
  [/^J_big_tilt_([LR])$/, null, { label: 'Tilt', lo: 'upright', hi: 'forward', section: '$s large display', order: 84 }],
];
/** Words whose left end is the joint's positive direction (so the control reads left-to-right as people expect). */
const LEFT_IS_POSITIVE = new Set(['right|left']);
export const adjKey = (joint: string, comp: number | null) => (comp === null ? joint : `${joint}:${comp}`);

/** The adjustments one joint offers, in plain words (three for a three-angle mount). */
export function adjWords(j: Pick<ManifestJoint, 'id' | 'type'>): AdjWord[] {
  const comps: (number | null)[] = j.type === 'ball' ? [0, 1, 2] : [null], out: AdjWord[] = [];
  for (const comp of comps) {
    const key = adjKey(j.id, comp);
    const hit = ADJ_RULES.find(([re, c]) => c === comp && re.test(j.id));
    if (!hit) {
      const name = tidyLabel(j.id.replace(/^J_/, '').replaceAll('_', ' ')) + (comp === null ? '' : ` ${['lean', 'tilt', 'turn'][comp]}`);
      out.push({ key, joint: j.id, comp, label: name, lo: 'less', hi: 'more', flip: false, section: 'Other', order: 900 + (comp ?? 0) });
      continue;
    }
    const m = j.id.match(hit[0])!, S = m[1] === 'L' || m[1] === 'R' ? m[1] : '', s = S === 'L' ? 'Left' : S === 'R' ? 'Right' : '';
    const sub = (t: string) => t.replace('$s', s).replace('$S', S).trim().replace(/^[a-z]/, (c) => c.toUpperCase());
    const w = hit[2], flip = LEFT_IS_POSITIVE.has(`${w.lo}|${w.hi}`);
    out.push({
      key, joint: j.id, comp, label: w.label, lo: flip ? w.hi : w.lo, hi: flip ? w.lo : w.hi, flip, section: sub(w.section), order: w.order,
      ...(w.pad ? { pad: [sub(w.pad[0]), sub(w.pad[1])] as [string, string], padLabel: w.padLabel } : {}), ...(w.fine ? { fine: true } : {}),
    });
  }
  return out;
}

/** "Monitor: height"; a three-angle mount by its heading alone ("Touchscreen arm"). */
export function jointName(j: Pick<ManifestJoint, 'id' | 'type'>): string {
  const w = adjWords(j)[0];
  return j.type === 'ball' ? w.section : `${w.section}: ${w.label.toLowerCase()}`;
}
