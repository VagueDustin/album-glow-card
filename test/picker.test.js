// Tests for the colour picker. Run with: node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TUNING, pickAccents, pickPalette, pickPaletteAsync, inBigBlobs,
  toOklab, fromOklab, rgbToHls, hlsToRgb, parseColor,
} from "../album-glow-card.js";

// A synthetic cover: paint(x, y) gives [r, g, b] for each pixel.
function cover(side, paint) {
  const data = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const [r, g, b] = paint(x, y);
      data.set([r, g, b, 255], (y * side + x) * 4);
    }
  }
  return { data, width: side, height: side };
}

const inCircle = (x, y, cx, cy, r) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const hueOf = ([r, g, b]) => rgbToHls(r / 255, g / 255, b / 255)[0] * 360;
const hueNear = (rgb, target, within = 25) => {
  const d = Math.abs(hueOf(rgb) - target) % 360;
  return Math.min(d, 360 - d) <= within;
};
// Repeatable noise in [0, 1) for a pixel.
const noise = (x, y) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

test("multi-colour cover: three colours, biggest vivid area first", () => {
  // A green and blue globe on a red field.
  const img = cover(320, (x, y) => {
    if (inCircle(x, y, 160, 160, 110)) return x + y < 300 ? [40, 170, 70] : [40, 90, 220];
    return [200, 40, 40];
  });
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, false);
  assert.equal(colors.length, 3);
  assert.ok(hueNear(colors[0], 0), `primary should be red, got ${colors[0]}`);
  const rest = colors.slice(1);
  assert.ok(rest.some((c) => hueNear(c, 130, 35)), `green missing from ${JSON.stringify(rest)}`);
  assert.ok(rest.some((c) => hueNear(c, 225, 35)), `blue missing from ${JSON.stringify(rest)}`);
});

test("near-black cover with a saturated speck: the speck is not picked", () => {
  const img = cover(320, (x, y) =>
    (x >= 200 && x < 206 && y >= 100 && y < 106 ? [255, 20, 147] : [8, 6, 10]));
  assert.deepEqual(pickAccents(img), []);
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, true);
  assert.equal(colors.length, 1);
  const [, , s] = rgbToHls(...colors[0].map((v) => v / 255));
  assert.ok(s < 0.1, `fallback should be near grey, got ${colors[0]}`);
});

test("scattered specks add nothing, however many there are", () => {
  // 3% of the cover is single hot-pink pixels on a blue field. Together they
  // clear MIN_SHARE six times over, but none is a blob.
  const img = cover(320, (x, y) => (noise(x, y) < 0.03 ? [255, 20, 147] : [30, 80, 200]));
  const picked = pickAccents(img);
  assert.equal(picked.length, 1);
  assert.ok(Math.abs(picked[0][0] * 360 - 222) < 25, `expected blue, got hue ${picked[0][0] * 360}`);
});

test("greyscale cover: neutral fallback, no invented hue", () => {
  const img = cover(320, (x, y) => {
    const v = Math.round(((x + y) / 638) * 255);
    return [v, v, v];
  });
  assert.deepEqual(pickAccents(img), []);
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, true);
  assert.equal(colors.length, 1);
  const [r, g, b] = colors[0];
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) <= 2, `expected grey, got ${colors[0]}`);
  assert.ok(r > 180, "neutral tint is shown light");
});

test("warm black-and-white cover keeps its warm lean", () => {
  const img = cover(160, (x) => (x < 80 ? [12, 11, 10] : [236, 228, 214]));
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, true);
  assert.ok(colors[0][0] > colors[0][2], `expected warm, got ${colors[0]}`);
});

test("deep navy cover is named on the second, darker look", () => {
  const img = cover(320, () => [14, 22, 80]);
  const L = toOklab(14, 22, 80)[0];
  assert.ok(L < TUNING.MIN_L && L >= TUNING.MIN_L_DARK, `navy lightness ${L} should sit between the cuts`);
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, false);
  assert.ok(hueNear(colors[0], 232, 20), `expected blue, got ${colors[0]}`);
});

test("light and dark shades of one hue are one colour", () => {
  const img = cover(320, (x, y) => {
    if (y < 160) return x < 160 ? [230, 60, 60] : [140, 20, 20];
    return [40, 160, 80];
  });
  const picked = pickAccents(img);
  assert.equal(picked.length, 2);
});

test("one-colour cover: the second colour is its neutral tone", () => {
  const img = cover(320, (x) => (x < 200 ? [200, 30, 30] : [190, 190, 195]));
  const { colors } = pickPalette(img);
  assert.equal(colors.length, 2);
  assert.ok(hueNear(colors[0], 0));
  const [, , s] = rgbToHls(...colors[1].map((v) => v / 255));
  assert.ok(s < 0.15, `second should be the silver, got ${colors[1]}`);
});

test("one-hue cover with no greys: the second colour is a deeper shade, not white", () => {
  // All red, from deep to bright, as on an all-red album cover.
  const img = cover(320, (x, y) => {
    const n = noise(x, y);
    return y < 120 ? [200 + Math.round(n * 30), 20, 10] : [120 + Math.round(n * 60), 10, 0];
  });
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, false);
  assert.equal(colors.length, 2);
  assert.ok(hueNear(colors[0], 0) && hueNear(colors[1], 0), `both should be red, got ${JSON.stringify(colors)}`);
  const [, l1] = rgbToHls(...colors[0].map((v) => v / 255));
  const [, l2, s2] = rgbToHls(...colors[1].map((v) => v / 255));
  assert.ok(s2 > 0.4, `second should not be grey, got ${colors[1]}`);
  assert.ok(l2 <= l1 - TUNING.SECOND_SHADE_GAP + 0.01, `second ${colors[1]} should be deeper than ${colors[0]}`);
  assert.ok(l2 >= TUNING.SECOND_SHADE_MIN_L - 0.01, `but not black, got ${colors[1]}`);
});

test("one-hue cover on black: a few grey specks still do not make it white", () => {
  // Red on black with a thin grey rule: lit greys well under 2% of the cover.
  const img = cover(320, (x, y) => {
    if (y === 300) return [180, 180, 180];
    return inCircle(x, y, 160, 150, 100) ? [210, 30, 25] : [5, 5, 5];
  });
  const { colors } = pickPalette(img);
  assert.equal(colors.length, 2);
  const [, , s] = rgbToHls(...colors[1].map((v) => v / 255));
  assert.ok(hueNear(colors[1], 0) && s > 0.4, `second should be a red shade, got ${colors[1]}`);
});

test("black, silver and red cover: the second colour is still the silver", () => {
  // Mostly black, a silver band (about 6% of the cover) and a red disc.
  const img = cover(320, (x, y) => {
    if (y >= 280 && y < 300) return [192, 192, 198];
    return inCircle(x, y, 160, 140, 90) ? [200, 25, 30] : [8, 8, 10];
  });
  const { colors } = pickPalette(img);
  assert.equal(colors.length, 2);
  assert.ok(hueNear(colors[0], 0));
  const [, l, s] = rgbToHls(...colors[1].map((v) => v / 255));
  assert.ok(s < 0.15 && l > 0.6, `second should be the silver, got ${colors[1]}`);
});

test("two-colour cover: the second colour is the other hue, as before", () => {
  const img = cover(320, (x) => (x < 180 ? [200, 30, 30] : [30, 60, 210]));
  const { colors } = pickPalette(img);
  assert.equal(colors.length, 2);
  assert.ok(hueNear(colors[0], 0), `first should be red, got ${colors[0]}`);
  assert.ok(hueNear(colors[1], 228, 25), `second should be blue, got ${colors[1]}`);
  const [, l, s] = rgbToHls(...colors[1].map((v) => v / 255));
  assert.ok(l >= TUNING.ACCENT_L_MIN - 0.01 && s >= TUNING.ACCENT_S_MIN - 0.02, "and floored as usual");
});

test("accents are floored to read on a dark card", () => {
  // A dark purple and a muddy olive: both too dark and dull as they are.
  const img = cover(320, (x) => (x < 160 ? [90, 30, 140] : [110, 120, 50]));
  const { colors, neutral } = pickPalette(img);
  assert.equal(neutral, false);
  assert.equal(colors.length, 2);
  for (const c of colors) {
    const [, l, s] = rgbToHls(...c.map((v) => v / 255));
    assert.ok(l >= TUNING.ACCENT_L_MIN - 0.01 && l <= TUNING.ACCENT_L_MAX + 0.01, `lightness ${l} of ${c}`);
    assert.ok(s >= TUNING.ACCENT_S_MIN - 0.02, `saturation ${s} of ${c}`);
  }
});

test("same cover, same colours; async matches sync", async () => {
  const img = cover(640, (x, y) => {
    const n = Math.round(noise(x, y) * 30);
    if (y < 200) return [200 + n, 120, 30];
    if (x < 300) return [20, 120 + n, 140];
    return [90, 40 + n, 160];
  });
  const first = pickPalette(img);
  assert.deepEqual(pickPalette(img), first);
  assert.deepEqual(await pickPaletteAsync(img, 0), first);
  assert.equal(first.colors.length, 3);
});

test("non-square and tiny images do not break the picker", () => {
  assert.equal(pickPalette({ data: new Uint8ClampedArray([255, 0, 0, 255]), width: 1, height: 1 }).neutral, true);
  const wide = { data: new Uint8ClampedArray(640 * 90 * 4), width: 640, height: 90 };
  for (let i = 0; i < 640 * 90; i++) wide.data.set(i % 640 < 320 ? [220, 40, 40, 255] : [40, 60, 220, 255], i * 4);
  assert.equal(pickPalette(wide).colors.length, 2);
});

test("inBigBlobs keeps connected runs and drops small ones", () => {
  // 5 x 4 grid: a 2x3 block of label 0, a lone 0, a diagonal pair of 1s.
  const grid = [
    0, 0, -1, -1, 0,
    0, 0, -1, 1, -1,
    0, 0, -1, -1, 1,
    -1, -1, -1, -1, -1,
  ];
  assert.deepEqual(Array.from(inBigBlobs(grid, 5, 4, 3)), [
    1, 1, 0, 0, 0,
    1, 1, 0, 0, 0,
    1, 1, 0, 0, 0,
    0, 0, 0, 0, 0,
  ]);
});

test("colour conversions round-trip", () => {
  for (const rgb of [[255, 0, 0], [12, 200, 90], [30, 30, 30], [250, 250, 245], [70, 20, 160]]) {
    const back = fromOklab(...toOklab(...rgb)).map((v) => Math.round(v * 255));
    assert.deepEqual(back, rgb);
    const viaHls = hlsToRgb(...rgbToHls(...rgb.map((v) => v / 255))).map((v) => Math.round(v * 255));
    assert.deepEqual(viaHls, rgb);
  }
  const white = toOklab(255, 255, 255);
  assert.ok(Math.abs(white[0] - 1) < 1e-3 && Math.hypot(white[1], white[2]) < 1e-3);
});

test("parseColor reads hex, lists and r,g,b strings", () => {
  assert.deepEqual(parseColor("#82aaff"), [130, 170, 255]);
  assert.deepEqual(parseColor("#fa0"), [255, 170, 0]);
  assert.deepEqual(parseColor([1, 2, 3]), [1, 2, 3]);
  assert.deepEqual(parseColor("10, 20, 30"), [10, 20, 30]);
  assert.equal(parseColor("teal-ish"), null);
  assert.equal(parseColor([300, 0, 0]), null);
});
