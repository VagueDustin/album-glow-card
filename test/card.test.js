// Tests for the card's pure helpers. Run with: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, normalizeConfig, arrangePalette, rgbToHls, toOklab,
  editorForm, editorData, editorConfig,
} from "../album-glow-card.js";

const RED = [217, 83, 79], BLUE = [75, 134, 220], GREEN = [92, 204, 121];
const lightness = (rgb) => rgbToHls(...rgb.map((v) => v / 255))[1];

test("normalizeConfig fills defaults", () => {
  const c = normalizeConfig({ entity: "media_player.x" });
  assert.deepEqual(c, { ...DEFAULTS, entity: "media_player.x" });
});

test("normalizeConfig: `compact: true` still means the compact layout", () => {
  assert.equal(normalizeConfig({ entity: "e", compact: true }).layout, "compact");
  assert.equal(normalizeConfig({ entity: "e", compact: true, layout: "mini" }).layout, "mini");
  assert.equal("compact" in normalizeConfig({ entity: "e", compact: true }), false);
});

test("normalizeConfig replaces bad values with defaults and clamps numbers", () => {
  const c = normalizeConfig({
    entity: "e", layout: "huge", theme: "neon", accent: "fourth", cover_action: "explode",
    blur: -5, darkness: 3, glow: "lots", cover_radius: 9999, cover_size: 1,
    fallback_color: "nope", name: 42,
  });
  assert.equal(c.layout, "full");
  assert.equal(c.theme, "dark");
  assert.equal(c.accent, "primary");
  assert.equal(c.cover_action, "more-info");
  assert.equal(c.blur, 0);
  assert.equal(c.darkness, 1);
  assert.equal(c.glow, DEFAULTS.glow);
  assert.equal(c.cover_radius, 200);
  assert.equal(c.cover_size, 40);
  assert.deepEqual(c.fallback_color, DEFAULTS.fallback_color);
  assert.equal(c.name, "");
});

test("arrangePalette keeps the picked order by default", () => {
  assert.deepEqual(arrangePalette([RED, BLUE, GREEN]), { c1: RED, c2: BLUE, c3: GREEN, dots: 3 });
});

test("arrangePalette: accent moves that colour to the front", () => {
  assert.deepEqual(arrangePalette([RED, BLUE, GREEN], { accent: "secondary" }), { c1: BLUE, c2: RED, c3: GREEN, dots: 3 });
  assert.deepEqual(arrangePalette([RED, BLUE, GREEN], { accent: "tertiary" }), { c1: GREEN, c2: RED, c3: BLUE, dots: 3 });
});

test("arrangePalette: accent falls back when the cover has fewer colours", () => {
  const p = arrangePalette([RED, BLUE], { accent: "tertiary" });
  assert.deepEqual([p.c1, p.c2, p.c3, p.dots], [RED, BLUE, null, 2]);
});

test("arrangePalette: one colour gets a paler second and one swatch", () => {
  const p = arrangePalette([RED]);
  assert.deepEqual(p.c1, RED);
  assert.ok(lightness(p.c2) > lightness(RED));
  assert.equal(p.c3, null);
  assert.equal(p.dots, 1);
});

test("arrangePalette: a near-identical second colour is not a second swatch", () => {
  assert.equal(arrangePalette([[199, 199, 199], [201, 200, 199]]).dots, 1);
});

test("arrangePalette: a neutral cover gets a near-white accent, its tint second", () => {
  const tint = [205, 199, 190];
  const p = arrangePalette([tint], { neutral: true });
  assert.ok(Math.min(...p.c1) >= 225, `accent should be near white, got ${p.c1}`);
  assert.ok(p.c1[0] > p.c1[2], "the warm lean is kept");
  assert.deepEqual(p.c2, tint);
  assert.equal(p.dots, 1);
});

test("arrangePalette: light theme darkens every colour to read on a pale card", () => {
  const YELLOW = [245, 240, 60];
  const p = arrangePalette([RED, YELLOW, GREEN], { light: true });
  for (const c of [p.c1, p.c2, p.c3]) {
    const L = toOklab(...c)[0];
    assert.ok(L >= 0.34 && L <= 0.54, `Oklab lightness ${L} of ${c}`);
  }
  assert.ok(p.c2[0] > p.c2[2] && p.c2[1] > p.c2[2], `yellow keeps its hue, got ${p.c2}`);
  const neutral = arrangePalette([[199, 199, 199]], { light: true, neutral: true });
  assert.ok(toOklab(...neutral.c1)[0] <= 0.54);
});

test("editorData: a bare config shows every default, not blanks", () => {
  const data = editorData({ type: "custom:album-glow-card", entity: "media_player.x" });
  assert.equal(data.show_controls, true);
  assert.equal(data.show_volume, false);
  assert.equal(data.blur, 36);
  assert.equal(data.darkness, 0.45);
  assert.equal(data.glow, 0.5);
  assert.equal(data.cover_radius, 12);
  assert.equal(data.cover_size, 84);
  assert.equal(data.layout, "full");
  assert.equal(data.theme, "dark");
  assert.equal(data.accent, "primary");
  assert.equal(data.cover_action, "more-info");
  assert.deepEqual(data.fallback_color, [130, 170, 255]);
  assert.equal(data.type, "custom:album-glow-card");
  // Every field the form draws has a value to show.
  const names = editorForm().schema.flatMap((f) => (f.schema ? f.schema : [f])).map((f) => f.name);
  for (const name of names) assert.notEqual(data[name], undefined, name);
});

test("editorData: saved values win, hex colours become lists, compact maps to layout", () => {
  const data = editorData({ entity: "e", show_controls: false, blur: 10, fallback_color: "#ff8800", compact: true });
  assert.equal(data.show_controls, false);
  assert.equal(data.blur, 10);
  assert.deepEqual(data.fallback_color, [255, 136, 0]);
  assert.equal(data.layout, "compact");
  assert.equal("compact" in data, false);
});

test("editorConfig: opening and saving an untouched config writes no defaults", () => {
  const saved = { type: "custom:album-glow-card", entity: "media_player.x" };
  assert.deepEqual(editorConfig(editorData(saved), saved), saved);
});

test("editorConfig: only the changed option is written, and resetting it removes it", () => {
  const saved = { type: "custom:album-glow-card", entity: "media_player.x" };
  const off = editorConfig({ ...editorData(saved), show_controls: false }, saved);
  assert.deepEqual(off, { ...saved, show_controls: false });
  assert.deepEqual(editorConfig({ ...editorData(off), show_controls: true }, off), saved);
});

test("editorConfig keeps key order, hex colours and unknown keys; drops legacy compact", () => {
  const saved = { type: "custom:album-glow-card", blur: 10, entity: "e", fallback_color: "#ff8800", compact: true, grid_options: { columns: 12 } };
  const out = editorConfig({ ...editorData(saved), glow: 1 }, saved);
  assert.deepEqual(Object.keys(out), ["type", "blur", "entity", "fallback_color", "grid_options", "layout", "glow"]);
  assert.equal(out.fallback_color, "#ff8800");
  assert.equal(out.layout, "compact");
  assert.deepEqual(out.grid_options, { columns: 12 });
});

test("editorConfig: a cleared field is removed", () => {
  const saved = { entity: "e", palette_entity: "sensor.p", name: "Den" };
  const out = editorConfig({ ...editorData(saved), palette_entity: undefined, name: "" }, saved);
  assert.deepEqual(out, { entity: "e" });
});
