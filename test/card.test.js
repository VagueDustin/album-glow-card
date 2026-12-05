// Tests for the card's pure helpers. Run with: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULTS, normalizeConfig, arrangePalette, readable, TEXT_L_MIN, rgbToHls, toOklab,
  editorForm, editorData, editorConfig, bustUrl, coverAddress,
} from "../album-glow-card.js";

const RED = [217, 83, 79], BLUE = [75, 134, 220], GREEN = [92, 204, 121];
const lightness = (rgb) => rgbToHls(...rgb.map((v) => v / 255))[1];
const hue = (rgb) => rgbToHls(...rgb.map((v) => v / 255))[0] * 360;
const colorsOf = ({ c1, c2, c3, dots }) => ({ c1, c2, c3, dots });
// WCAG contrast ratio of two sRGB colours.
const luminance = (rgb) => {
  const lin = rgb.map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
};
const contrast = (x, y) => {
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
};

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
  assert.deepEqual(colorsOf(arrangePalette([RED, BLUE, GREEN])), { c1: RED, c2: BLUE, c3: GREEN, dots: 3 });
});

test("arrangePalette: accent moves that colour to the front", () => {
  assert.deepEqual(colorsOf(arrangePalette([RED, BLUE, GREEN], { accent: "secondary" })), { c1: BLUE, c2: RED, c3: GREEN, dots: 3 });
  assert.deepEqual(colorsOf(arrangePalette([RED, BLUE, GREEN], { accent: "tertiary" })), { c1: GREEN, c2: RED, c3: BLUE, dots: 3 });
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

test("readable: a dark colour is lifted to read on the dark card, keeping its hue", () => {
  const deepRed = [154, 18, 1]; // colour 2 of an all-red cover
  const text = readable(deepRed);
  assert.ok(Math.abs(toOklab(...text)[0] - TEXT_L_MIN) < 0.01, `lifted to ${text}`);
  assert.ok(Math.abs(hue(text) - hue(deepRed)) < 10, `hue kept, got ${text}`);
  assert.ok(text[0] > text[1] + 80, `still red, got ${text}`);
  const floor = [12, 12, 16];
  assert.ok(contrast(deepRed, floor) < 3, "the deep red alone is too dark");
  assert.ok(contrast(text, floor) >= 4.5, `contrast ${contrast(text, floor)}`);
  // Every hue, even deep blue, ends up readable.
  for (const c of [[10, 20, 140], [60, 0, 90], [0, 70, 30], [90, 60, 0]]) {
    assert.ok(contrast(readable(c), floor) >= 4.5, `${c} -> ${readable(c)}`);
  }
  // Colours light enough already are left alone.
  for (const c of [[246, 109, 103], [255, 255, 255], [205, 221, 255]]) assert.deepEqual(readable(c), c);
});

test("arrangePalette: text colours are guarded on the dark theme only", () => {
  const PALE = [240, 180, 170], DEEP = [154, 18, 1];
  const dark = arrangePalette([PALE, DEEP]);
  assert.deepEqual(dark.c2, DEEP, "the swatch, glow and bar keep the true colour");
  assert.notDeepEqual(dark.text2, DEEP);
  assert.ok(toOklab(...dark.text2)[0] >= TEXT_L_MIN - 0.01);
  assert.deepEqual(dark.text1, PALE, "a light colour is left as it is");
  const light = arrangePalette([PALE, DEEP], { light: true });
  assert.deepEqual([light.text1, light.text2], [light.c1, light.c2], "the light theme's inked colours stay");
  assert.ok(toOklab(...light.text2)[0] <= 0.54);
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

test("bustUrl adds a parameter without breaking the address", () => {
  assert.equal(bustUrl("/local/cover.png", "a"), "/local/cover.png?agc=a");
  assert.equal(bustUrl("/local/cover.png?size=2", "a"), "/local/cover.png?size=2&agc=a");
  assert.equal(bustUrl("https://example.com/c.jpg?x=1#top", "a"), "https://example.com/c.jpg?x=1&agc=a#top");
  assert.equal(bustUrl("/c.png#top", "a"), "/c.png?agc=a#top");
  // A parameter it added before is replaced, not stacked.
  assert.equal(bustUrl(bustUrl("/c.png?x=1", "a"), "b"), "/c.png?x=1&agc=b");
  assert.equal(bustUrl(bustUrl("/c.png", "a"), "b"), "/c.png?agc=b");
  assert.equal(bustUrl("/c.png?agc=old&x=1", "b"), "/c.png?x=1&agc=b");
  assert.equal(bustUrl("data:image/png;base64,AAAA", "a"), "data:image/png;base64,AAAA");
  assert.equal(bustUrl("blob:https://example.com/1234", "a"), "blob:https://example.com/1234");
});

const playing = (attrs) => ({ state: "playing", attributes: { media_title: "One", media_artist: "A", media_album_name: "Alb", ...attrs } });

test("coverAddress: the player's own picture is the default, untouched", () => {
  const c = normalizeConfig({ entity: "media_player.x" });
  assert.equal(coverAddress(c, { "media_player.x": playing({ entity_picture: "/api/p?token=1" }) }), "/api/p?token=1");
  assert.equal(coverAddress(c, { "media_player.x": playing({ entity_picture: "/a", entity_picture_local: "/b" }) }), "/b");
  assert.equal(coverAddress(c, { "media_player.x": playing({}) }), "");
  assert.equal(coverAddress(c, {}), "");
});

test("coverAddress: cover_url wins, then cover_entity, then the player", () => {
  const states = {
    "media_player.x": playing({ entity_picture: "/own.png" }),
    "image.cover": { state: "2026-01-01T00:00:00", attributes: { entity_picture: "/api/image_proxy/image.cover?token=t" } },
    "sensor.plain": { state: "5", attributes: {} },
  };
  const both = normalizeConfig({ entity: "media_player.x", cover_url: "/local/cover.png", cover_entity: "image.cover" });
  assert.match(coverAddress(both, states), /^\/local\/cover\.png\?agc=\w+$/);
  const ent = normalizeConfig({ entity: "media_player.x", cover_entity: "image.cover" });
  assert.match(coverAddress(ent, states), /^\/api\/image_proxy\/image\.cover\?token=t&agc=\w+$/);
  // An entity with no picture, or one that does not exist, falls back to the player.
  assert.equal(coverAddress(normalizeConfig({ entity: "media_player.x", cover_entity: "sensor.plain" }), states), "/own.png");
  assert.equal(coverAddress(normalizeConfig({ entity: "media_player.x", cover_entity: "image.gone" }), states), "/own.png");
});

test("coverAddress: cover_url is fetched again when the track changes, and only then", () => {
  const c = normalizeConfig({ entity: "media_player.x", cover_url: "/local/cover.png?v=2" });
  const at = (attrs, state = "playing") => coverAddress(c, { "media_player.x": { ...playing(attrs), state } });
  const base = at({});
  assert.match(base, /^\/local\/cover\.png\?v=2&agc=\w+$/);
  assert.equal(at({}), base);
  assert.equal(at({ media_position: 50, volume_level: 0.2 }), base);
  assert.equal(at({}, "paused"), base);
  assert.notEqual(at({ media_title: "Two" }), base);
  assert.notEqual(at({ media_artist: "B" }), base);
  assert.notEqual(at({ media_album_name: "Other" }), base);
  assert.notEqual(at({ media_content_id: "id-2" }), base);
});

test("coverAddress: cover_url is also fetched again when palette_entity changes", () => {
  const c = normalizeConfig({ entity: "media_player.x", cover_url: "/local/cover.png", palette_entity: "sensor.p" });
  const at = (sensor) => coverAddress(c, { "media_player.x": playing({}), "sensor.p": sensor });
  const base = at({ state: "ok", attributes: { rgb_color: [1, 2, 3] } });
  assert.equal(at({ state: "ok", attributes: { rgb_color: [1, 2, 3] } }), base);
  assert.notEqual(at({ state: "ok", attributes: { rgb_color: [9, 2, 3] } }), base);
  assert.notEqual(at({ state: "ok2", attributes: { rgb_color: [1, 2, 3] } }), base);
  // Without palette_entity the sensor is ignored.
  const plain = normalizeConfig({ entity: "media_player.x", cover_url: "/local/cover.png" });
  const one = coverAddress(plain, { "media_player.x": playing({}), "sensor.p": { state: "a", attributes: {} } });
  const two = coverAddress(plain, { "media_player.x": playing({}), "sensor.p": { state: "b", attributes: {} } });
  assert.equal(one, two);
});

test("coverAddress: cover_entity is fetched again when that entity's state changes", () => {
  const c = normalizeConfig({ entity: "media_player.x", cover_entity: "image.cover" });
  const at = (state, title) => coverAddress(c, {
    "media_player.x": playing({ media_title: title }),
    "image.cover": { state, attributes: { entity_picture: "/api/img?token=t" } },
  });
  assert.equal(at("t1", "One"), at("t1", "Two"));
  assert.notEqual(at("t1", "One"), at("t2", "One"));
});

test("the editor offers the cover options and strips them when empty", () => {
  const names = JSON.stringify(editorForm().schema);
  assert.ok(names.includes('"cover_entity"') && names.includes('"cover_url"'));
  const saved = { entity: "e", cover_url: "/local/cover.png" };
  assert.deepEqual(editorConfig({ ...editorData(saved), cover_url: "" }, saved), { entity: "e" });
  assert.deepEqual(editorConfig({ ...editorData(saved), cover_entity: "image.c" }, saved), { entity: "e", cover_url: "/local/cover.png", cover_entity: "image.c" });
});
