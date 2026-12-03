// The pictures behind the textures, let go of once the graphics chip has them (2026-12-03). three.js keeps what it uploaded:
// the decoded pictures of the assets' files (ImageBitmaps: 19 MB in the demo), every level of the people's compressed textures
// (10 MB) and the canvases their body masks were combined in (8 MB). Nothing in the page reads them again, except three itself
// when the graphics context was lost and everything is uploaded anew, or when a texture is uploaded with other settings.
//
//   let go       when the chip has a picture in every form its textures ask for (`CHIP_KEY`), its holder drops the page's copy
//                and three is told that there is nothing to upload (`Source.dataReady`)
//   come back    a context that returned: `refillPictures()` brings everything back before anything is drawn, so the first
//                picture is whole: the assets' from the model files their holder keeps, the people's from their files (the
//                browser's cache has them). A texture uploaded although its picture is gone
//                (settings changed later, a drawing during the refill) is empty on the chip, is noticed here (`onUpdate`),
//                and gets its picture as soon as it is back.
import type * as THREE from "three";

/** What three makes one texture on the chip from (WebGLTextures getTextureCacheKey, three 0.187): textures of one picture that
 *  agree in all of these share it, and only the first of them is uploaded. lean-pictures.test.ts holds it against three's source. */
export const CHIP_KEY = ["wrapS", "wrapT", "wrapR", "magFilter", "minFilter", "anisotropy", "internalFormat", "format", "type", "generateMipmaps", "mipmapsAutoUpdate", "premultiplyAlpha", "flipY", "unpackAlignment", "colorSpace"] as const;
/** What a texture is made from: a three.js Source. */
export type Picture = THREE.Texture["source"] & { data: unknown; dataReady: boolean };
const chipKey = (t: THREE.Texture) => CHIP_KEY.map(k => (k === "wrapR" ? (t as unknown as { wrapR?: number }).wrapR || 0 : (t as unknown as Record<string, unknown>)[k])).join();

interface Kept {
  source: Picture;
  textures: Set<THREE.Texture>;
  /** The forms (chipKey) the chip has the picture in since it was last filled. */
  done: Set<string>;
  /** The page's copy is gone. */
  gone: boolean;
  /** Textures three uploaded while it was gone: empty on the chip. */
  blank: Set<THREE.Texture>;
  drop: (source: Picture) => void;
  forget: Map<THREE.Texture, () => void>;
}
const ALL = new Set<LeanPictures>();

const BACK = new Set<() => void>();
/** `redraw` is called when pictures that were empty on the chip have come back. Returns how to stop that. */
export function whenPicturesBack(redraw: () => void) { BACK.add(redraw); return () => { BACK.delete(redraw); }; }

/** The pictures of one holder (an asset's file, the people of a page). `again` brings back the pictures of the sources it is
 *  given, exactly as they were (`source.data`, or the data of its textures' mipmaps), or throws. */
export class LeanPictures {
  private readonly kept = new Map<Picture, Kept>();
  private readonly wanted = new Set<Kept>();
  private fetching: Promise<void> | null = null;
  /** How often a texture was uploaded while its picture was gone (empty on the chip until the picture was back). */
  private empty = 0;
  constructor(private readonly again: (sources: Picture[]) => Promise<void>) { ALL.add(this); }

  /** A texture whose picture goes once the chip has it; every texture drawn from the picture must be added before the first
   *  of them is drawn. `drop` lets go of the page's copy and leaves the picture's size in place (`source.data` or the mipmaps
   *  with `width` and `height`): three makes room on the chip from it when it uploads without data. */
  add(texture: THREE.Texture, drop: (source: Picture) => void) {
    const source = texture.source as Picture, e: Kept = this.kept.get(source) ?? { source, textures: new Set(), done: new Set(), gone: false, blank: new Set(), drop, forget: new Map() };
    this.kept.set(source, e);
    if (e.textures.has(texture)) return;
    const gone = () => this.remove(texture);
    e.textures.add(texture); texture.onUpdate = () => this.uploaded(e, texture);
    texture.addEventListener("dispose", gone); e.forget.set(texture, () => texture.removeEventListener("dispose", gone));
  }
  /** A texture is not drawn any more (it was disposed, or replaced). */
  remove(texture: THREE.Texture) {
    const e = this.kept.get(texture.source as Picture);
    if (!e?.textures.delete(texture)) return;
    e.forget.get(texture)?.(); e.forget.delete(texture); e.blank.delete(texture);
    (texture as { onUpdate: unknown }).onUpdate = null;
    if (!e.textures.size) { this.kept.delete(e.source); this.wanted.delete(e); }
  }
  /** three uploaded a texture (WebGLTextures.uploadTexture calls `onUpdate` after it). */
  private uploaded(e: Kept, t: THREE.Texture) {
    if (e.gone) { this.empty++; e.blank.add(t); this.wanted.add(e); void this.fetch(); return; }
    e.done.add(chipKey(t));
    for (const x of e.textures) if (!e.done.has(chipKey(x))) return;
    e.drop(e.source); e.source.dataReady = false; e.gone = true;
  }
  private fetch(): Promise<void> {
    return this.fetching ??= (async () => {
      try {
        while (this.wanted.size) {
          const list = [...this.wanted].filter(e => e.gone && this.kept.get(e.source) === e); this.wanted.clear();
          if (!list.length) continue;
          try { await this.again(list.map(e => e.source)); }
          catch (err) { console.error("Synergon: pictures let go of after their upload could not be fetched again", err); return; }
          for (const e of list) {
            if (this.kept.get(e.source) !== e) continue;      // its textures went meanwhile
            // `done` stays: what the chip had before, it still has (a context that returned has cleared it in `refill`)
            e.gone = false; e.source.dataReady = true;
            for (const t of e.blank) t.needsUpdate = true;
            e.blank.clear();
          }
          for (const redraw of BACK) redraw();
        }
      } finally { this.fetching = null; }
    })();
  }
  /** Everything let go of, back in the page: before the chip is given everything again. */
  refill(): Promise<void> {
    for (const e of this.kept.values()) { e.done.clear(); if (e.gone) this.wanted.add(e); }
    return this.fetch();
  }
  /** Settles when nothing is being fetched again. */
  settled(): Promise<void> { return this.fetching ?? Promise.resolve(); }
  /** Pictures watched, how many of them the page has let go of, and how often one was uploaded empty (checks). */
  get counts() { let gone = 0; for (const e of this.kept.values()) if (e.gone) gone++; return { pictures: this.kept.size, gone, empty: this.empty }; }
  dispose() { for (const e of [...this.kept.values()]) for (const t of [...e.textures]) this.remove(t); ALL.delete(this); }
}
/** How long the last refill took (ms), and how many pictures it brought back (checks). */
export const lastRefill = { ms: 0, pictures: 0 };
/** The graphics context came back: every holder's pictures are fetched again. Settles when all are there (or could not be had). */
export function refillPictures(): Promise<void> {
  const t0 = performance.now(), n = pictureCounts().gone;
  return Promise.all([...ALL].map(p => p.refill())).then(() => { lastRefill.ms = Math.round(performance.now() - t0); lastRefill.pictures = n - pictureCounts().gone; });
}
/** All holders of the page together (checks). */
export const pictureCounts = () => [...ALL].reduce((a, p) => { const c = p.counts; return { pictures: a.pictures + c.pictures, gone: a.gone + c.gone, empty: a.empty + c.empty }; }, { pictures: 0, gone: 0, empty: 0 });

/** A decoded picture (an ImageBitmap, a canvas) let go of: its size stays in its place. */
export function dropImage(source: Picture) {
  const image = source.data as { width: number; height: number; close?: () => void } | null;
  if (!image) return;
  source.data = { width: image.width, height: image.height };
  if (typeof image.close === "function") image.close(); else { image.width = 0; image.height = 0; }
}
/** The levels of a compressed texture let go of: their sizes stay. */
export function dropLevels(levels: { data: unknown }[]) { for (const l of levels) l.data = null; }
