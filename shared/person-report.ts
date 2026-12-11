// What a person of a scene sees and reaches and has room for, in numbers and in words (the command person.report of a scene,
// server/room-model.ts). Nothing is measured here: the numbers are the ones the person's solver and its bindings already
// give, each group with what it is measured from:
//
//   seated at a station   ergonomics() of shared/person-model.ts: the eye, both screens, the reach to each grip, the clearances
//                         of thighs, knees, hips, head and feet (the report the single-station product had)
//   in a task chair       the chair binding's own report (viewer/src/person/chair-binding.ts): the eye above the floor, where each
//                         hand rests and how far that is, the knee crease against the seat's front edge, legs, hips and
//                         forearms against the desk and the armrest pads, the feet on the floor
//   standing              the standing solve (viewer/src/person/standing.ts): the eye above the floor, how far head and chest are
//                         turned, and a pointing arm
//
// A group that nothing computes for that way of sitting or standing is listed under not_applicable with the reason, so that
// its absence is never read as "no problem".
import type { ergonomics } from "./person-model.ts";
import type { AimResult } from "../viewer/src/person/operator.ts";
import type { ChairReport } from "../viewer/src/person/chair-binding.ts";
import type { StandResult } from "../viewer/src/person/standing.ts";

export const REPORT_PARTS = ["eye", "sight", "reach", "clearance", "aims"] as const;
export type ReportPart = (typeof REPORT_PARTS)[number];
export type StationNumbers = ReturnType<typeof ergonomics>;
export type Aims = Record<string, AimResult>;
/** The words for a target's id ("Touchscreen", "Wall display: Screen"). */
export type NameOf = (target: string) => string;
const REPORT_HOW = "A point estimate at the rig's photo-estimated sizes and the survey's body; no range yet.";
export const REPORT_BY = "The server, from the person's own solver and its bindings (shared/person-model.ts, viewer/src/person/), the code the page draws with. Left out: the page's idle motion (a few millimetres of breathing and weight shift) and the mesh's own contact with the seat. Nothing here is an assessment.";
const AIM_SOURCE = "Posed component box centres or named rig points. Gaze uses the solved eye axes and an angular tolerance. Hand reach is shoulder-to-target distance divided by upper arm, forearm and wrist-to-index-tip length. Hand and foot contact uses the solved fingertip, palm or sole and a distance tolerance. Tolerances are in runtime-person.toml [operator.aim].";

const r1 = (x: number) => Math.round(x * 10) / 10, cm = (m: number) => r1(m * 100), share = (x: number) => Math.round(x * 1000) / 1000;
const mmText = (x: number | null | undefined) => (x === null || x === undefined ? "not evaluated" : `${Math.round(x)} mm`);
const behind = (x: number) => `${Math.abs(Math.round(x))} mm ${x >= 0 ? "behind" : "in front of"}`;
const wants = (what: string, part: ReportPart) => what === "all" || what === part;

/** Gaze and named limb targets, one line each. */
function aimLines(aims: Aims, nameOf: NameOf): string[] {
  return Object.entries(aims).map(([key, a]) => {
    const limb = key === "look" ? "Gaze" : key[0].toUpperCase() + key.slice(1).replace("_", " ");
    const name = a.mode === "floor" ? (a.target === "D_origin" ? "the deck" : "the floor") : nameOf(a.target).replace(/\s*\([^)]*\)/g, "");
    if (a.status === "missing") return `${limb}: ${name} is missing from this rig.`;
    if (a.status === "behind") return `${limb}: ${name} is behind the seated person.`;
    if (a.mode === "look") return `Gaze: ${a.on_target ? "the line of sight passes through" : "the line of sight misses"} ${name} (${r1(a.angle_deg!)}° off).`;
    const gap = `${Math.round(a.distance_mm!)} mm`, reach = a.reach_share === undefined ? "" : ` (${Math.round(a.reach_share * 100)}% of arm length)`;
    if (a.status === "blocked") return `${limb}: no clear pose toward ${name}; fingertip ${gap} away${reach}.`;
    if (a.mode === "point") return `${limb} points at ${name}; fingertip ${gap} short${reach}.`;
    const action = a.mode === "rest" ? "rests on" : a.mode === "floor" || a.mode === "on" ? "is flat on" : "touches";
    return a.status === "contact" ? `${limb} ${action} ${name} (${gap} from the target)${reach}.` : `${limb} falls ${gap} short of ${name}${reach}.`;
  });
}

/** A person seated at a station. */
function stationLines(r: StationNumbers, what: string, nameOf: NameOf): string[] {
  const out: string[] = [], e = r.eye, m = r.sight.main_monitor, t = r.sight.touchscreen, c = r.clearance;
  const cone = (x: typeof m) => (x.gaze_cone.whole_area_inside ? "the whole active area inside the gaze cone" : x.gaze_cone.centre_inside ? `centre inside the gaze cone, ${x.gaze_cone.outside.join(", ").replace(/_/g, " ")} outside it` : `centre outside the gaze cone (${x.gaze_cone.from_down_deg}–${x.gaze_cone.to_down_deg}° below horizontal, ±${x.gaze_cone.side_half_deg}° sideways)`);
  const sl = (x: typeof m, name: string) => `${name}: ${cm(x.distance_m)} cm from the eye, centre ${Math.abs(x.centre_below_eye_deg)}° ${x.centre_below_eye_deg >= 0 ? "below" : "above"} the eye's horizontal and ${Math.abs(x.centre_left_of_ahead_deg)}° to the ${x.centre_left_of_ahead_deg >= 0 ? "left" : "right"}, ${x.off_normal_deg}° off the screen's normal; top edge ${Math.abs(Math.round(x.top_edge_above_eye_mm))} mm ${x.top_edge_above_eye_mm >= 0 ? "above" : "below"} the eye; ${cone(x)}.`;
  if (wants(what, "eye")) out.push(`Eye (midpoint): ${cm(e.above_deck_m)} cm above the deck, ${cm(e.above_cushion_m)} cm above the cushion (survey sitting eye height ${cm(e.survey_sitting_eye_height_m)} cm less ${cm(e.cushion_compression_m)} cm of cushion).`);
  if (wants(what, "sight")) out.push(sl(m, "Main monitor"), sl(t, "Touchscreen"));
  if (wants(what, "reach")) out.push(`Reach: left grip at ${Math.round(r.reach.left_grip.share_of_arm * 100)} % of the arm's length (${cm(r.reach.left_grip.shoulder_to_grip_m)} cm from the shoulder), right grip ${Math.round(r.reach.right_grip.share_of_arm * 100)} %; short of the grip: ${[r.reach.left_grip, r.reach.right_grip].map((g) => g.out_of_reach_mm === null ? "hand aimed elsewhere" : `${g.out_of_reach_mm} mm`).join(" / ")} (left / right).`);
  if (wants(what, "clearance")) {
    const k = c.knee_crease_to_seat_front_mm;
    out.push(`Knee crease ${behind(k.solved_body)} the seat's front edge (by the survey estimate ${k.survey_estimate === null ? "not known" : behind(k.survey_estimate)}).`);
    if (c.thigh_to_grip_mounts_mm) out.push(`Thighs to the joystick bases ${mmText(c.thigh_to_grip_mounts_mm.left.joystick_base?.clearance_mm)} / ${mmText(c.thigh_to_grip_mounts_mm.right.joystick_base?.clearance_mm)}, to the levers ${mmText(c.thigh_to_grip_mounts_mm.left.joystick_lever?.clearance_mm)} / ${mmText(c.thigh_to_grip_mounts_mm.right.joystick_lever?.clearance_mm)} (left / right; negative = overlap).`);
    out.push(`Hips to the armrest pods ${mmText((c.hips_to_armrest_pods_mm.left as any)?.clearance_mm)} / ${mmText((c.hips_to_armrest_pods_mm.right as any)?.clearance_mm)}${c.evaluated ? "" : " (this body has no collision capsules: not one of the baked persons)"}; survey hip room ${mmText(c.hips_to_armrest_pods_mm.survey_hip_room_each_side)} each side.`);
    out.push(`Head to the nearest part (${c.head_to_frame_mm.nearest.part}): ${mmText(c.head_to_frame_mm.nearest.clearance_mm)}.`);
    const f = c.feet_to_pedals.legs_short_of_pedals_mm as any;
    if (f.left !== null && f.right !== null) out.push(f.left > 0 || f.right > 0 ? `Feet short of the pedals by ${f.left} / ${f.right} mm (left / right).` : "Both feet reach their pedals.");
    else for (const side of ["left", "right"]) if (f[side] !== null) out.push(f[side] > 0 ? `The ${side} foot falls ${f[side]} mm short of its pedal.` : `The ${side} foot reaches its pedal.`);
  }
  if (wants(what, "aims")) out.push(...aimLines(r.aims, nameOf));
  return out;
}

/** In a few words, what the figures of each way of sitting or standing are measured from; `numbers` has the source of each group. */
export const MEASURED_FROM = {
  station: "Eye, shoulders, knees and hips: the solved operating pose (the survey sitting eye height less the cushion's compression, hands on the grips, feet on the pedals). Reach: shoulder to the middle of the grip over the body's arm length to its grip point. Clearances: the body's collision capsules against the boxes of the joystick bases, levers and armrest pods, the head as a sphere against the parts around it; knee crease against the seat's front edge (D_seat_front) with the back on the backrest. Everything at the station's present adjustments.",
  "task chair": "Eye, shoulders and knees: the solved seated pose on the chair at its present adjustments, with the desk it stands at. Reach: shoulder to the place where the palm rests over the body's arm length to the palm. Clearances: the body's collision capsules against the boxes of the desk's parts and the armrest pads; knee crease against the seat's front edge (D_seat_front).",
  standing: "Eye, head, chest and arms: the standing solve, the soles on the floor.",
} as const;
/** What the server's solve gives beside the numbers: how the pose was found, the package and (seated) the baked person whose
 *  collision capsules were used (null: derived from the body's shape). */
export interface Solved { pose: string; package: string; baked_person?: string | null }
export interface StationReport extends Solved { numbers: StationNumbers }
export interface ChairSeat extends Solved { report: ChairReport; aims: Aims }
export interface StandReport extends Solved { above_floor_m: number; report: StandResult["report"] }

type Part = Record<string, unknown> | string;
export interface Findings { eye?: Part; sight?: Part; reach?: Part; clearance?: Part; aims?: Part; aims_source?: string; not_applicable: Record<string, string>; notes: string[]; lines: string[] }
/** The groups of a report that were asked for; the others are left out, also from the reasons. */
function only(what: string, all: Findings): Findings {
  if (what === "all") return all;
  const part = what as ReportPart;
  return { ...(all[part] !== undefined ? { [part]: all[part] } : {}), ...(part === "aims" && all.aims_source ? { aims_source: all.aims_source } : {}), not_applicable: Object.fromEntries(Object.entries(all.not_applicable).filter(([k]) => k.split(".")[0] === part)), notes: all.notes, lines: all.lines };
}

export function stationFindings({ numbers }: StationReport, what: string, nameOf: NameOf): Findings {
  const { notes, ...parts } = numbers;
  return only(what, { ...parts, ...(Object.keys(numbers.aims).length ? { aims_source: AIM_SOURCE } : {}), not_applicable: {}, notes, lines: [...stationLines(numbers, what, nameOf), REPORT_HOW] });
}

const HAND_PLACES: Record<string, string> = { lap: "the lap", D_armrest_L: "the left armrest", D_armrest_R: "the right armrest" };
const BODY_PARTS: Record<string, string> = { thigh_l: "left thigh", thigh_r: "right thigh", calf_l: "left shin", calf_r: "right shin", lowerarm_l: "left forearm", lowerarm_r: "right forearm", pelvis: "hips", spine_01: "hips and lower trunk" };
/** A part's or point's name without the rest of its description: "Operator desk A: Keyboard", "Left armrest". */
const short = (nameOf: NameOf): NameOf => (id) => {
  const [first, ...rest] = nameOf(id).replace(/\s*\([^)]*\)/g, "").split(": ");
  return (id.includes("/") && rest.length ? first + ": " + rest[0] : first).replace(/ datum$/, "");
};
/** A person in a task chair: the chair binding's report, grouped as a station's. `aimed`: the limbs the scene aims by name. */
export function chairFindings({ report, aims }: ChairSeat, what: string, fullName: NameOf, aimed: string[]): Findings {
  const nameOf = short(fullName);
  const e = report.eye as { eye_above_floor_m: number; eye_above_cushion_m: number; survey_less_compression_m: number | null };
  const s = report.seat as { depth_m: number; crease_minus_front_mm: number; verdict: string; survey: { crease_estimate_minus_front_edge_mm: number | null }; cushion_above_thigh_underside_mm: unknown };
  const f = report.feet as { leg_short_of_floor_mm: { left: number; right: number }; foot_error_mm: unknown };
  type Near = { clearance_mm: number; body_part: string; part?: string } | null;
  const c = report.clearance as { evaluated?: boolean; legs_to_parts_around: Near; forearms_to_parts_around: Near; thighs_to_armrest_pads: Near; capsules: string; method: string };
  type Hand = { mode: string; on: string; shoulder_to_target_m: number | null; arm_length_m: number; out_of_reach_mm: number | null; hand_error_mm: number | null };
  const desk = (report.contact as { desk: string | null }).desk, hands = report.hands as Record<"left" | "right", Hand> & { over_desk: Record<string, { forearm_underside_above_worktop_mm: number | null }> };
  // A hand that rests somewhere has a reach: shoulder to palm place over the length to the palm. A pointing or touching hand has
  // the aim's own figure (below), measured to the fingertip.
  const reach = Object.fromEntries((["left", "right"] as const).map((side) => {
    const h = hands[side], rests = h.mode === "rest" && h.shoulder_to_target_m !== null;
    return [side + "_hand", { ...h, share_of_arm: rests ? share(h.shoulder_to_target_m! / h.arm_length_m) : null, ...(hands.over_desk[side] ?? {}) }];
  })) as Record<string, Hand & { share_of_arm: number | null }>;
  const named = Object.fromEntries(Object.entries(aims).filter(([k, a]) => aimed.includes(k) && a.mode !== "rest"));          // a resting hand is under reach
  const place = (on: string) => HAND_PLACES[on] ?? nameOf(on), near = (n: Near) => n ? `${mmText(n.clearance_mm)} (${BODY_PARTS[n.body_part] ?? n.body_part}${n.part ? " to " + nameOf(n.part) : ""})` : "not evaluated";
  const legs = f.leg_short_of_floor_mm, lines: string[] = [];
  if (wants(what, "eye")) lines.push(`Eye (midpoint): ${cm(e.eye_above_floor_m)} cm above the floor, ${cm(e.eye_above_cushion_m)} cm above the cushion${e.survey_less_compression_m === null ? "" : ` (survey sitting eye height less the cushion's compression: ${cm(e.survey_less_compression_m)} cm, with the head level)`}.`);
  if (wants(what, "reach")) for (const side of ["left", "right"] as const) {
    const h = reach[side + "_hand"];
    lines.push(h.share_of_arm === null ? `Reach: the ${side} hand is aimed at ${place(h.on)} (see the aims).` : `Reach: the ${side} hand rests on ${place(h.on)} at ${Math.round(h.share_of_arm * 100)} % of the arm's length (${cm(h.shoulder_to_target_m!)} cm from the shoulder), ${mmText(h.out_of_reach_mm)} short of it.`);
  }
  if (wants(what, "clearance")) {
    lines.push(`Knee crease ${behind(s.crease_minus_front_mm)} the seat's front edge (by the survey estimate ${s.survey.crease_estimate_minus_front_edge_mm === null ? "not known" : behind(s.survey.crease_estimate_minus_front_edge_mm)}).`);
    if (c.evaluated === false) lines.push("Thighs and hips: not evaluated (this body has no collision capsules).");
    else lines.push(desk ? `Thighs, hips and shins to ${nameOf(desk)}: ${near(c.legs_to_parts_around)}; forearms to it: ${near(c.forearms_to_parts_around)} (a forearm lying on the worktop is a contact, not a clash; negative = overlap with the part's box).` : "Thighs, hips and shins to a desk: not applicable (the chair stands at no desk).",
      `Thighs and hips to the armrest pads: ${near(c.thighs_to_armrest_pads)}.`);
    lines.push(legs.left > 0 || legs.right > 0 ? `Feet short of the floor by ${legs.left} / ${legs.right} mm (left / right).` : "Both feet reach the floor.");
  }
  if (wants(what, "aims")) lines.push(...aimLines(named, nameOf));
  const not_applicable: Record<string, string> = {
    sight: "The chair's report measures no screens. assessment.check measures every screen a seated person can read, from this eye.",
    "clearance.head": "The head is measured against a station's headrest, monitor and touchscreen; a chair and a desk have no such parts.",
    ...(desk ? {} : { "clearance.desk": "The chair stands at no desk ([chair_binding.desk] of runtime-rig.toml)." }),
  };
  if (wants(what, "sight")) lines.push("Screens: not applicable in a chair; use assessment.check.");
  if (wants(what, "clearance")) lines.push("Head: not applicable in a chair (there is no headrest, monitor arm or touchscreen beside it).");
  lines.push("A point estimate at the chair's and the desk's modelled sizes and the survey's body; no range yet.");
  return only(what, {
    eye: { ...e, source: "the solved pose on the chair; height rule: the survey sitting eye height (shape measure eyeheightsitting) less the cushion's compression (the chair's record seat.eye_cushion_compression); a head nodding toward a low screen lowers the eye" },
    reach: { ...reach, source: "shoulder: the solved pose; target: where the palm rests (the keyboard or worktop of the desk, an armrest pad or the lap; runtime-rig.toml [chair_binding]); arm length: upper arm, forearm and wrist to palm of the body; share_of_arm = shoulder_to_target_m / arm_length_m, for a resting hand only" },
    clearance: { evaluated: c.evaluated !== false, body_capsules: c.capsules,
      knee_crease_to_seat_front_mm: { solved_body: s.crease_minus_front_mm, survey_estimate: s.survey.crease_estimate_minus_front_edge_mm, seat_depth_m: s.depth_m, verdict: s.verdict,
        source: "D_seat_front and D_backrest_ref of the chair (posed); the crease from the solved knee joint less the thigh's radius there; the survey estimate is a share of the buttock-knee length from the backrest (runtime-rig.toml findings.buttock_popliteal_share); positive = the crease is behind the front edge" },
      legs_and_hips_to_desk_mm: desk ? c.legs_to_parts_around : null, forearms_to_desk_mm: desk ? c.forearms_to_parts_around : null, thighs_and_hips_to_armrest_pads_mm: c.thighs_to_armrest_pads,
      feet_to_floor: { legs_short_of_floor_mm: legs, foot_error_mm: f.foot_error_mm, source: "the solved legs' reach to the floor below the chair (D_floor)" },
      source: c.method },
    aims: named, ...(Object.keys(named).length ? { aims_source: AIM_SOURCE } : {}), not_applicable, notes: report.notes, lines });
}

/** A standing person. Its aims are what the head, chest and a pointing arm turn toward: asked for the aims, the report gives
 *  the eye's turn and the pointing arm (as under eye and reach), so that what:"aims" is never only a heading. */
export function standFindings({ above_floor_m, report }: StandReport, what: string): Findings {
  const turned = (x: number, plus: string, minus: string) => `${Math.abs(r1(x))}° ${x >= 0 ? plus : minus}`, point = Object.entries(report.point) as ["l" | "r", { tip_error_mm: number; reach_share: number }][];
  const lines: string[] = [], aimed = what === "aims";
  if (wants(what, "eye") || aimed) lines.push(`Eye (midpoint): ${cm(above_floor_m)} cm above the floor; head turned ${turned(report.head_yaw_deg, "left", "right")} and ${turned(report.head_pitch_deg, "down", "up")}, chest ${turned(report.chest_yaw_deg, "left", "right")}.`);
  if (wants(what, "reach") || aimed) lines.push(...(point.length ? point.map(([s, p]) => `Reach: the ${s === "l" ? "left" : "right"} arm points, held out to ${Math.round(p.reach_share * 100)} % of its length (fingertip ${p.tip_error_mm} mm off its line).`) : ["Reach: not applicable (no arm is pointed at anything)."]));
  if (wants(what, "clearance")) lines.push("Thighs, knees, hips, head: not applicable standing (there is no seat, and no part around a standing person is measured).");
  if (wants(what, "sight")) lines.push("Screens: not applicable standing; person.measure gives the distance from this eye to any screen.");
  const found: Findings = {
    eye: { above_floor_m, head_turned_left_deg: r1(report.head_yaw_deg), head_down_deg: r1(report.head_pitch_deg), chest_turned_left_deg: r1(report.chest_yaw_deg), ...(report.eye_in_head_deg === undefined ? {} : { eyes_off_the_head_deg: report.eye_in_head_deg }),
      source: "the standing solve (viewer/src/person/standing.ts): the package's relaxed stand, head and chest turned toward the look target, the soles on the floor" },
    ...(point.length ? { reach: { ...Object.fromEntries(point.map(([s, p]) => [s === "l" ? "left_hand" : "right_hand", p])), source: "the pointing arm's solve: shoulder to index fingertip over upper arm, forearm, wrist to knuckle and the finger; people point with a nearly straight arm (runtime-person.toml [standing.point]), so this is not a reach to the target" } } : {}),
    not_applicable: { sight: "Only a seated person's screens are measured. person.measure gives the distance from this eye to a screen.",
      ...(point.length ? {} : { reach: "No arm is pointed at anything." }), clearance: "There is no seat, and no part around a standing person is measured." },
    notes: [], lines };
  return aimed ? { aims: { eye: found.eye!, ...(found.reach ? { reach: found.reach } : {}) }, not_applicable: {}, notes: [], lines } : only(what, found);
}
