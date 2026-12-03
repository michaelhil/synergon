// `?hold=decoders,bitmaps,levels,masks,shadows` on a local installation: the page keeps what it would otherwise let go of once it
// is not needed (the people's decoder workers; the assets' decoded pictures, the levels of the people's textures and their body
// masks after their upload; the shadow maps' unread colour pictures). For measurements of what each of them holds; `pictures`
// stands for bitmaps, levels and masks together.
const LOCAL = typeof location !== "undefined" && ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
const asked = new Set(LOCAL ? (new URLSearchParams(location.search).get("hold") ?? "").split(",").filter(Boolean) : []);
if (asked.has("pictures")) for (const k of ["bitmaps", "levels", "masks"]) asked.add(k);
export const HOLD: ReadonlySet<string> = asked;
