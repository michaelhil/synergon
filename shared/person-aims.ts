// Only rig IDs travel in the scene. The rig binding works out the points at the current adjustment.
export type HandAim = { mode: "rest" } | { mode: "point" | "touch"; target: string };
export type FootAim = { mode: "floor" } | { mode: "on"; target: string };
export interface PersonAims {
  look?: string;
  left_hand?: HandAim;
  right_hand?: HandAim;
  left_foot?: FootAim;
  right_foot?: FootAim;
}

export const AIM_LIMBS = ["left_hand", "right_hand", "left_foot", "right_foot"] as const;

/** Every form a hand or a foot aim takes, in one table (REVIEW-D-2 I-A): the commands' schema offers these forms
 *  (shared/room-commands.ts) and the scene's read check accepts them (shared/scene-rules.ts), so that whatever a command
 *  writes reads back. A form's target is "none", "optional" or "required". Which forms suit which person (at a station, in a
 *  chair, standing) the commands decide, each with a plain refusal. */
export const AIM_FORMS = {
  hand: { rest: "optional", armrest: "none", lap: "none", point: "required", touch: "required" },
  foot: { floor: "none", on: "required" },
} as const satisfies Record<"hand" | "foot", Record<string, "none" | "optional" | "required">>;
/** The modes of a limb kind that take no target, and those that take one. */
export function aimModes(kind: keyof typeof AIM_FORMS) {
  const forms = Object.entries(AIM_FORMS[kind]) as [string, "none" | "optional" | "required"][];
  return { bare: forms.filter(([, t]) => t !== "required").map(([m]) => m), aimed: forms.filter(([, t]) => t !== "none").map(([m]) => m) };
}
/** Whether a limb's aim is one of its kind's forms: a mode, and a target exactly when the form allows one, judged by `target`. */
export function aimForm(kind: keyof typeof AIM_FORMS, aim: unknown, target: (t: unknown) => boolean): boolean {
  if (!aim || typeof aim !== "object" || Array.isArray(aim)) return false;
  const a = aim as Record<string, unknown>, forms = AIM_FORMS[kind] as Record<string, "none" | "optional" | "required">;
  if (typeof a.mode !== "string" || !Object.hasOwn(forms, a.mode) || Object.keys(a).some(k => k !== "mode" && k !== "target")) return false;
  const rule = forms[a.mode];
  return a.target === undefined ? rule !== "required" : rule !== "none" && target(a.target);
}
