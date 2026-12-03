// The pictures behind textures, let go of once the graphics chip has them (lean-pictures.ts). three's part is played here by
// `upload`: what WebGLTextures.uploadTexture does for the page to see (`onUpdate` after an upload, with or without data).
import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { CHIP_KEY, LeanPictures, dropImage, dropLevels, pictureCounts, refillPictures, whenPicturesBack, type Picture } from "./lean-pictures.ts";

const upload = (t: THREE.Texture) => { (t as unknown as { onUpdate?: (t: THREE.Texture) => void }).onUpdate?.(t); };
const tick = () => new Promise((r) => setTimeout(r, 0));
/** A picture with its texture, and a holder that counts what it is asked to bring back. */
function holder(fail = false) {
  const asked: Picture[][] = [], state = { fail };
  const pictures = new LeanPictures(async (sources) => { asked.push(sources); if (state.fail) throw new Error("offline"); for (const s of sources) s.data = { width: 8, height: 4, pixels: "again" }; });
  const picture = () => { const t = new THREE.Texture({ width: 8, height: 4, pixels: "first" } as unknown as HTMLImageElement); return t; };
  return { pictures, asked, picture, state };
}
const drop = (s: Picture) => { s.data = { width: (s.data as { width: number }).width, height: (s.data as { height: number }).height }; };

test("three's own list of what makes one texture on the chip is the one held here", () => {
  const text = readFileSync(join(import.meta.dir, "../../node_modules/three/src/renderers/webgl/WebGLTextures.js"), "utf8");
  const body = /function getTextureCacheKey\( texture \) \{([\s\S]*?)return array\.join\(\);/.exec(text)![1]!;
  expect([...body.matchAll(/texture\.(\w+)/g)].map((m) => m[1])).toEqual([...CHIP_KEY]);
  // and three still tells the page after an upload, and still makes room without data
  expect(text).toContain("if ( texture.onUpdate ) texture.onUpdate( texture );"); expect(text).toContain("const dataReady = source.dataReady;");
});

test("a picture goes when the chip has it, and three is told there is nothing to upload", () => {
  const { pictures, picture } = holder(), t = picture();
  pictures.add(t, drop);
  expect(pictures.counts).toEqual({ pictures: 1, gone: 0, empty: 0 }); expect(t.source.dataReady).toBe(true);
  upload(t);
  expect(pictures.counts).toEqual({ pictures: 1, gone: 1, empty: 0 }); expect(t.source.dataReady).toBe(false);
  expect(t.image as unknown).toEqual({ width: 8, height: 4 });      // its size stays: three makes room from it
  pictures.dispose();
});

test("textures of one picture: those with the same settings share one upload, another setting is waited for", () => {
  const { pictures, picture } = holder(), a = picture(), same = a.clone(), other = a.clone(); other.colorSpace = THREE.SRGBColorSpace;
  for (const t of [a, same, other]) pictures.add(t, drop);
  upload(a);
  expect(pictures.counts.gone).toBe(0);      // `other` is another texture on the chip and has not been drawn yet
  upload(other);
  expect(pictures.counts.gone).toBe(1);      // `same` never uploads: three gives it a's
  pictures.dispose();
});

test("a lost context: everything comes back before it is drawn, and goes again after the upload", async () => {
  const { pictures, asked, picture } = holder(), a = picture(), b = picture(), other = a.clone(); other.flipY = !a.flipY;
  for (const t of [a, other, b]) pictures.add(t, drop);
  upload(a); upload(other);                  // b was never drawn: the page still has it
  expect(pictures.counts).toEqual({ pictures: 2, gone: 1, empty: 0 });
  await refillPictures();
  expect(asked).toEqual([[a.source as Picture]]); expect(a.source.dataReady).toBe(true); expect((a.image as unknown as { pixels: string }).pixels).toBe("again");
  expect(pictures.counts.gone).toBe(0);
  upload(a);
  expect(pictures.counts.gone).toBe(0);      // the chip lost every form: the other one is waited for again
  upload(other); upload(b);
  expect(pictures.counts).toEqual({ pictures: 2, gone: 2, empty: 0 });      // nothing was ever uploaded empty
  pictures.dispose();
});

test("a texture uploaded while its picture is gone is empty on the chip: the picture is fetched, uploaded and let go of again", async () => {
  const { pictures, asked, picture } = holder(), a = picture(), other = a.clone(); other.anisotropy = 8;
  let redrawn = 0; const off = whenPicturesBack(() => { redrawn++; });
  pictures.add(a, drop); upload(a);
  expect(pictures.counts.gone).toBe(1);
  // a setting changed later: three makes another texture on the chip and has no data for it
  a.anisotropy = 4; const v = a.version; upload(a);
  await pictures.settled(); await tick();
  expect(asked.length).toBe(1); expect(a.version).toBe(v + 1); expect(a.source.dataReady).toBe(true); expect(redrawn).toBe(1);
  upload(a);
  expect(pictures.counts.gone).toBe(1);
  // a texture added after the picture went, drawn at once
  pictures.add(other, drop); upload(other);
  await pictures.settled();
  expect(asked.length).toBe(2); upload(other);
  expect(pictures.counts).toEqual({ pictures: 1, gone: 1, empty: 2 });
  off(); pictures.dispose();
});

test("pictures that cannot be fetched stay away and are asked for again by the next upload", async () => {
  const { pictures, asked, picture, state } = holder(true), a = picture(), error = console.error, said: unknown[] = [];
  console.error = (...x: unknown[]) => { said.push(x); };
  try {
    pictures.add(a, drop); upload(a);
    await refillPictures();
    expect(asked.length).toBe(1); expect(a.source.dataReady).toBe(false); expect(pictures.counts.gone).toBe(1); expect(said.length).toBe(1);
    state.fail = false; upload(a); await pictures.settled();
    expect(asked.length).toBe(2); expect(a.source.dataReady).toBe(true);
  } finally { console.error = error; pictures.dispose(); }
});

test("a disposed texture is forgotten, and a holder that is disposed takes no part in a refill", async () => {
  const { pictures, asked, picture } = holder(), a = picture(), b = picture();
  pictures.add(a, drop); pictures.add(b, drop); upload(a); upload(b);
  a.dispose();
  expect(pictures.counts).toEqual({ pictures: 1, gone: 1, empty: 0 }); expect(pictureCounts().pictures).toBe(1);
  pictures.dispose();
  expect(pictureCounts()).toEqual({ pictures: 0, gone: 0, empty: 0 });
  await refillPictures();
  expect(asked).toEqual([]);
});

test("what is dropped: a decoded picture is closed and leaves its size, a compressed texture's levels keep theirs", () => {
  let closed = 0; const bitmap = { width: 2048, height: 576, close: () => { closed++; } }, s = { data: bitmap, dataReady: true } as unknown as Picture;
  dropImage(s);
  expect(closed).toBe(1); expect(s.data).toEqual({ width: 2048, height: 576 });
  const canvas = { width: 1024, height: 1024 }, c = { data: canvas, dataReady: true } as unknown as Picture;
  dropImage(c);
  expect(canvas).toEqual({ width: 0, height: 0 }); expect(c.data).toEqual({ width: 1024, height: 1024 });
  const levels = [{ data: new Uint8Array(16), width: 4, height: 4 }, { data: new Uint8Array(16), width: 2, height: 2 }];
  dropLevels(levels);
  expect(levels).toEqual([{ data: null, width: 4, height: 4 }, { data: null, width: 2, height: 2 }] as never);
});
