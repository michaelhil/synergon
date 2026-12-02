// A person as a scene stores it, and the names its commands take (no imports but types).
import type { PersonAims } from "./person-aims.ts";

/** Body = the package's control values (stature mm, mass kg, the survey's r_* controls in SD): stature and mass always, any other
 *  control only when it is not at its default. Posture = "operating" (the seated operator's solver on the station's own grips,
 *  pedals, seat and screens), a pose of the package's library by name, or (shared/room.ts) seated in a chair or standing. */
export interface PersonState {
  style: "dressed" | "clay"; sex: "female" | "male"; tone: string; glasses: boolean; headset: boolean;
  preset: string | null; body: Record<string, number>; posture: string;
  /** Seated overrides at a station; absent fields keep their operating defaults. */
  aims?: PersonAims;
}

/** The percentile presets: the package's own presets with their exact values (the coordinator's decision of 2026-11-25), so that the
 *  page, the package and the commands agree. A stature percentile with the survey's conditional build, the usual ergonomic
 *  convention. The lab's baked test bodies (F05, M50, M95H: the tall heavy man, 1869 mm, 115 kg) stay reachable by their preset
 *  names for worst cases; they are not these presets. */
export const PRESETS: Record<string, { sex: "female" | "male"; preset: string; means: string }> = {
  "P5 woman": { sex: "female", preset: "Small woman (stature P5)", means: "stature 5th percentile of women (1525 mm) with the survey's build for it (58.3 kg)" },
  "P50 man": { sex: "male", preset: "Median man", means: "median man (1756.2 mm, 85.5 kg)" },
  "P95 man": { sex: "male", preset: "Tall man (stature P95)", means: "stature 95th percentile of men (1870 mm) with the survey's build for it (96.6 kg)" },
};
/** The postures by everyday name; the relaxed stand is the package's RELAXED_STAND (the idle-stand clip at 1.0 s, sampled by the page). */
export const OPERATING = "operating", RELAXED_STAND = "RELAXED_STAND";
export const POSTURE_WORDS: Record<string, string> = { operating: OPERATING, operate: OPERATING, seated: OPERATING, sitting: OPERATING, "relaxed stand": RELAXED_STAND, stand: RELAXED_STAND, standing: RELAXED_STAND, relaxed_stand: RELAXED_STAND };
