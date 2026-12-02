// Shared material palette. Component functions name one of these for every part they return.
// Colours are written as sRGB and converted to the linear values glTF expects.
export interface Material {
  color: [number, number, number];   // sRGB 0..1
  metallic: number;
  roughness: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  /** A built-in screen picture (a name of generator/textures.ts screenTextures()), lit. The shared screens below name theirs; an asset's
   *  own material names one with `screen` in its spec's [materials] (generator/assemble.ts paletteOf checks the name). */
  emissiveTexture?: string;
  /** A surface that gives off light (a light strip, a lit ring): sRGB colour of the glow. Asset materials only. */
  emissive?: [number, number, number];
  /** Optional surface texture (an asset's own swatch, see a spec's [materials]): PNG or JPEG file under assets/<asset>/textures/, the size
   *  of one tile in metres, and the swatch's mean in linear light. The colour above stays the authority: the swatch is neutral
   *  and only modulates it, so the material looks the same on average with the texture switched off. */
  texture?: { file: string; tile: number; gain: number };
  note: string;
}

const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

export const PALETTE: Record<string, Material> = {
  shell_white:   { color: hex("#f1f1ee"), metallic: 0, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.3, note: "satin-gloss white moulded shells, rim, columns, shelf, arm" },
  leather_black: { color: hex("#4a4c52"), metallic: 0, roughness: 0.6, note: "upholstery: cushions, armrest pads, headrest (satin; dark grey rather than the photos' black, #2a2b2f until 2026-12-02, so its shape reads in a demo: the owner)" },
  plastic_black: { color: hex("#1e1f21"), metallic: 0, roughness: 0.64, note: "black plastic with a low sheen: plates, housings, grips, pedal frame" },
  panel_dark:    { color: hex("#2a2d33"), metallic: 0, roughness: 0.75, note: "dark inset panels and trims" },
  deck_dark:     { color: hex("#4a4f57"), metallic: 0, roughness: 0.85, note: "platform deck panels (mid grey; darker in the photos, #1f2228 until 2026-12-02: lightened so the pedestal reads in a demo, the owner)" },
  plinth_dark:   { color: hex("#3c4047"), metallic: 0, roughness: 0.7, note: "the platform's plinth and base: dark grey, a step darker than the deck (black plastic in the photos; its own material since 2026-12-02 so the pedestal reads in a demo)" },
  rubber_black:  { color: hex("#1c1c1e"), metallic: 0, roughness: 0.62, note: "black rubber with a soft sheen: bellows, pedal pads" },
  metal_dark:    { color: hex("#3a3c40"), metallic: 1, roughness: 0.58, note: "dark anodised metal: arms, pedal arms, mechanisms" },
  metal_bright:  { color: hex("#c9cbd0"), metallic: 1, roughness: 0.28, note: "bright metal: button bezels, key switch, fittings" },
  glass_black:   { color: hex("#050506"), metallic: 0, roughness: 0.3, note: "screen bezels and unlit glass" },
  estop_red:     { color: hex("#c8171b"), metallic: 0, roughness: 0.4, note: "emergency stop head" },
  estop_yellow:  { color: hex("#e9bd16"), metallic: 0, roughness: 0.5, note: "emergency stop base" },
  screen_main:   { color: hex("#000000"), metallic: 0, roughness: 0.6, emissiveTexture: "screen_main", note: "main display active area (emissive test image, anti-glare surface)" },
  screen_touch:  { color: hex("#000000"), metallic: 0, roughness: 0.6, emissiveTexture: "screen_touch", note: "touchscreen active area (emissive test image, anti-glare surface)" },
  // Control-room displays: abstract process content (generator/textures.ts), lit, no text.
  screen_process:   { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_process", note: "display active area: an abstract plant mimic (emissive, no text)" },
  screen_process_b: { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_process_b", note: "display active area: a second plant mimic (emissive, no text)" },
  screen_trend:     { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_trend", note: "display active area: abstract trends and gauges (emissive, no text)" },
  screen_trend_b:   { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_trend_b", note: "display active area: a second trend layout (emissive, no text)" },
  screen_overview:  { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_overview", note: "wall display active area: an abstract site overview (emissive, no text)" },
  screen_console:   { color: hex("#000000"), metallic: 0, roughness: 0.5, emissiveTexture: "screen_console", note: "touch panel active area: abstract control keys and sliders (emissive, no text)" },
};

export const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
