/*
 * album-glow-card
 * ---------------
 * A now-playing card for Home Assistant that takes its colours from the album
 * cover: a blurred copy of the cover sits behind the card, and the artist
 * and album lines, progress bar, play button and swatches use up to three
 * colours picked from it.
 *
 * One file, no dependencies, no build step. The first half is the colour
 * picker (pure functions, also imported by the tests under Node); the second
 * half is the card itself.
 *
 * https://github.com/VagueDustin/album-glow-card
 */

export const VERSION = "0.3.1";

/* ======================================================================== *
 *  Colour picker
 * ======================================================================== *
 * Region-based, in Oklab. Most cards take one "vibrant" swatch from a
 * quantised palette. That goes wrong in two ways: on dark art a speck of
 * near-black can win (#020001 has full saturation in HSL) and gets lifted to
 * neon, and ranking by vividness alone ignores how much of the cover a colour
 * actually covers.
 *
 * This picker instead:
 *   1. Leaves out pixels too grey or too dark to name a colour (Oklab chroma
 *      and lightness cuts). They feed the neutral tint instead.
 *   2. Clusters the rest with k-means in Oklab, a perceptual space, so
 *      "close" means close to the eye.
 *   3. Merges clusters within MERGE_HUE degrees of each other: light and dark
 *      red are one colour, never two of the three slots.
 *   4. Counts each colour's area only in connected blobs of BLOB_SHARE of the
 *      cover or more, so noise, grain and scattered specks add nothing,
 *      however many there are.
 *   5. Ranks colours by that area times their mean chroma, and needs each to
 *      cover MIN_SHARE of the cover to be picked at all.
 * If nothing is found, it looks once more with a lower lightness cut (deep
 * navy and purple covers), and if that finds nothing either the cover is
 * black, white or grey and gets a neutral tint that keeps its warm or cool
 * lean without inventing a hue.
 */

export const TUNING = Object.freeze({
  // The cover is read at up to this many pixels a side. Lower loses small
  // areas of colour; at 320 a cover's light blue detail went missing.
  MAX_SIDE: 640,
  // Blobs are found on a coarse grid of about this many cells a side: a
  // speck is as small on the grid as on the cover, and the walk is cheaper.
  GRID_SIDE: 160,
  // Centroids are fitted on a sample this big; only the final assignment
  // touches every pixel. The sample places the centroids just as well.
  SAMPLE: 20000,
  // 16 clusters before merging. With 8, a cover dominated by one big field
  // spent nearly every cluster on shades of it and found no third colour.
  K: 16,
  ITER: 12,
  SEED: 0, // fixed, so a cover always gives the same colours
  MIN_CHROMA: 0.045, // Oklab chroma; below this a pixel is neutral
  MIN_L: 0.3, // Oklab lightness; below this it is too dark to name
  // Second look when nothing clears MIN_L (navy is about 0.25). Not the main
  // cut: at 0.22 the darker pixels reshape the clusters and neighbouring
  // hues such as teal and blue merge.
  MIN_L_DARK: 0.22,
  MERGE_HUE: 30, // degrees; closer clusters are one colour
  // Smaller connected bits are specks: under 0.09% of the grid, never under
  // 8 cells.
  BLOB_SHARE: 0.0009,
  BLOB_MIN_PX: 8,
  MIN_SHARE: 0.005, // of the whole cover, in blobs, for a colour to count
  // Accents are floored in HLS so they read as text on a dark card.
  ACCENT_L_MIN: 0.58,
  ACCENT_L_MAX: 0.82,
  ACCENT_S_MIN: 0.45,
  // Neutral tint: lightness it is shown at, which pixels count as lit, and
  // the RGB max-min under which a pixel is black, white or grey.
  NEUTRAL_L: 0.78,
  NEUTRAL_LIT: 0.35,
  NEUTRAL_RANGE: 0.18,
  NEUTRAL_SIDE: 96,
  // A cover with one colour: the second is its neutral tone only when lit
  // neutral pixels cover this share of it (the silver of a black, silver and
  // red cover). Otherwise it is a deeper shade of the one hue: this
  // percentile of the lightness of that hue's pixels, at least SECOND_SHADE_GAP
  // below the first colour and never under SECOND_SHADE_MIN_L.
  SECOND_NEUTRAL_MIN_SHARE: 0.02,
  SECOND_SHADE_PCT: 0.25,
  SECOND_SHADE_GAP: 0.15,
  SECOND_SHADE_MIN_L: 0.28,
});

// sRGB -> linear light for every 8-bit value, built once.
const LINEAR = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const v = i / 255;
  LINEAR[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** sRGB (0-255 per channel) to Oklab [L, a, b]. */
export function toOklab(r8, g8, b8) {
  const r = LINEAR[r8], g = LINEAR[g8], b = LINEAR[b8];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** Oklab to sRGB, each channel 0-1 and clipped to the gamut. */
export function fromOklab(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const enc = (c) => {
    c = Math.min(1, Math.max(0, c));
    return c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  };
  return [
    enc(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    enc(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    enc(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

/** RGB (0-1) to [hue, lightness, saturation], each 0-1. */
export function rgbToHls(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sum = max + min, range = max - min;
  const l = sum / 2;
  if (range === 0) return [0, l, 0];
  const s = l <= 0.5 ? range / sum : range / (2 - max - min);
  const rc = (max - r) / range, gc = (max - g) / range, bc = (max - b) / range;
  let h = r === max ? bc - gc : g === max ? 2 + rc - bc : 4 + gc - rc;
  h = (((h / 6) % 1) + 1) % 1;
  return [h, l, s];
}

/** [hue, lightness, saturation] (0-1) to RGB (0-1). */
export function hlsToRgb(h, l, s) {
  if (s === 0) return [l, l, l];
  const m2 = l <= 0.5 ? l * (1 + s) : l + s - l * s;
  const m1 = 2 * l - m2;
  const v = (hue) => {
    hue = ((hue % 1) + 1) % 1;
    if (hue < 1 / 6) return m1 + (m2 - m1) * hue * 6;
    if (hue < 0.5) return m2;
    if (hue < 2 / 3) return m1 + (m2 - m1) * (2 / 3 - hue) * 6;
    return m1;
  };
  return [v(h + 1 / 3), v(h), v(h - 1 / 3)];
}

const hueDeg = (a, b) => ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;

function hueGap(h1, h2) {
  const d = Math.abs(h1 - h2) % 360;
  return Math.min(d, 360 - d);
}

// Small seeded generator (mulberry32), so results repeat run to run.
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * For a row-major w x h grid of colour labels (-1 for none), says for each
 * cell whether it sits in a 4-connected run of its own label at least
 * blobMin cells big. Returns a Uint8Array of 0 and 1.
 */
export function inBigBlobs(label, w, h, blobMin) {
  const n = w * h;
  const keep = new Uint8Array(n);
  const seen = new Uint8Array(n);
  const stack = new Int32Array(n);
  const blob = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    const g = label[start];
    if (g < 0 || seen[start]) continue;
    let top = 0, size = 0;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const i = stack[--top];
      blob[size++] = i;
      const x = i % w;
      if (x > 0 && !seen[i - 1] && label[i - 1] === g) { seen[i - 1] = 1; stack[top++] = i - 1; }
      if (x < w - 1 && !seen[i + 1] && label[i + 1] === g) { seen[i + 1] = 1; stack[top++] = i + 1; }
      if (i >= w && !seen[i - w] && label[i - w] === g) { seen[i - w] = 1; stack[top++] = i - w; }
      if (i + w < n && !seen[i + w] && label[i + w] === g) { seen[i + w] = 1; stack[top++] = i + w; }
    }
    if (size >= blobMin) for (let j = 0; j < size; j++) keep[blob[j]] = 1;
  }
  return keep;
}

// Oklab planes for an RGBA pixel buffer: lightness, a, b and chroma.
function labPlanes(data, n) {
  const L = new Float32Array(n), A = new Float32Array(n);
  const B = new Float32Array(n), C = new Float32Array(n);
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const lab = toOklab(data[p], data[p + 1], data[p + 2]);
    L[i] = lab[0];
    A[i] = lab[1];
    B[i] = lab[2];
    C[i] = Math.hypot(lab[1], lab[2]);
  }
  return { L, A, B, C };
}

/*
 * One look at the cover with a given lightness cut. A generator, so the
 * browser can run it in slices without freezing the page (it yields between
 * stages); under Node the tests just run it to the end. Returns up to three
 * Oklab means, most dominant first, or an empty list.
 */
function* accentSteps(planes, w, h, minL) {
  const T = TUNING;
  const { L, A, B, C } = planes;
  const n = w * h;

  // 1. Pixels with a colour worth naming.
  const all = new Int32Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (L[i] >= minL && C[i] >= T.MIN_CHROMA) all[count++] = i;
  }
  const blobMin = Math.max(T.BLOB_MIN_PX, Math.round(n * T.BLOB_SHARE));
  if (count < Math.max(blobMin, n * T.MIN_SHARE)) return [];
  const pts = all.subarray(0, count);

  // 2. k-means in Oklab: k-means++ seeding on a fixed-seed sample, then
  // Lloyd iterations on the sample.
  const rng = seededRandom(T.SEED);
  let sample = pts;
  if (count > T.SAMPLE) {
    const pool = pts.slice();
    for (let i = 0; i < T.SAMPLE; i++) {
      const j = i + Math.floor(rng() * (count - i));
      const t = pool[i];
      pool[i] = pool[j];
      pool[j] = t;
    }
    sample = pool.subarray(0, T.SAMPLE);
  }
  const m = sample.length;
  const kMax = Math.min(T.K, m);
  const cents = new Float64Array(kMax * 3);
  let k = 0;
  const near = new Float64Array(m).fill(Infinity);
  const addCentroid = (px) => {
    const cl = (cents[k * 3] = L[px]);
    const ca = (cents[k * 3 + 1] = A[px]);
    const cb = (cents[k * 3 + 2] = B[px]);
    k++;
    let total = 0;
    for (let j = 0; j < m; j++) {
      const i = sample[j];
      const d = (L[i] - cl) ** 2 + (A[i] - ca) ** 2 + (B[i] - cb) ** 2;
      if (d < near[j]) near[j] = d;
      total += near[j];
    }
    return total;
  };
  let total = addCentroid(sample[Math.floor(rng() * m)]);
  while (k < kMax && total > 0) {
    // Next centroid: a sample pixel chosen with odds in proportion to its
    // squared distance from the nearest centroid so far.
    const pick = rng() * total;
    let acc = 0, j = 0;
    for (; j < m - 1; j++) {
      acc += near[j];
      if (acc >= pick) break;
    }
    total = addCentroid(sample[j]);
  }
  yield;

  const nearest = (i) => {
    const pl = L[i], pa = A[i], pb = B[i];
    let best = 0, bestD = Infinity;
    for (let c = 0, o = 0; c < k; c++, o += 3) {
      const d = (pl - cents[o]) ** 2 + (pa - cents[o + 1]) ** 2 + (pb - cents[o + 2]) ** 2;
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  };
  const sums = new Float64Array(k * 4);
  for (let it = 0; it < T.ITER; it++) {
    sums.fill(0);
    for (let j = 0; j < m; j++) {
      const i = sample[j];
      const o = nearest(i) * 4;
      sums[o] += L[i];
      sums[o + 1] += A[i];
      sums[o + 2] += B[i];
      sums[o + 3]++;
    }
    for (let c = 0; c < k; c++) {
      const cnt = sums[c * 4 + 3];
      if (!cnt) continue; // an empty cluster keeps its centroid
      cents[c * 3] = sums[c * 4] / cnt;
      cents[c * 3 + 1] = sums[c * 4 + 1] / cnt;
      cents[c * 3 + 2] = sums[c * 4 + 2] / cnt;
    }
    if (it % 4 === 3) yield;
  }

  // Every colourful pixel goes to its nearest centroid.
  const assign = new Uint8Array(count);
  const sizes = new Int32Array(k);
  for (let j = 0; j < count; j++) {
    const c = nearest(pts[j]);
    assign[j] = c;
    sizes[c]++;
  }
  yield;

  // 3. Merge clusters closer than MERGE_HUE, biggest first, so each merged
  // colour is anchored on its largest part.
  const order = Array.from({ length: k }, (_, c) => c).sort((x, y) => sizes[y] - sizes[x]);
  const groupOf = new Int16Array(k).fill(-1);
  const groupHue = [];
  for (const c of order) {
    if (!sizes[c]) continue;
    const hue = hueDeg(cents[c * 3 + 1], cents[c * 3 + 2]);
    let g = groupHue.findIndex((gh) => hueGap(hue, gh) < T.MERGE_HUE);
    if (g < 0) g = groupHue.push(hue) - 1;
    groupOf[c] = g;
  }
  const G = groupHue.length;
  const label = new Int16Array(n).fill(-1);
  for (let j = 0; j < count; j++) label[pts[j]] = groupOf[assign[j]];

  // 4. Connected blobs per colour, on a coarse grid: each cell takes the
  // majority colour of an f x f block of pixels, or none when the block is
  // mostly grey or dark.
  const f = Math.max(1, Math.floor(Math.min(w, h) / T.GRID_SIDE));
  const gw = Math.floor(w / f), gh = Math.floor(h / f);
  const counts = new Int32Array(gw * gh * G);
  for (let y = 0; y < gh * f; y++) {
    const row = Math.floor(y / f) * gw;
    for (let x = 0; x < gw * f; x++) {
      const g = label[y * w + x];
      if (g >= 0) counts[(row + Math.floor(x / f)) * G + g]++;
    }
  }
  const cells = new Int16Array(gw * gh);
  for (let c = 0; c < gw * gh; c++) {
    let best = 0, bestN = 0;
    for (let g = 0; g < G; g++) {
      if (counts[c * G + g] > bestN) { bestN = counts[c * G + g]; best = g; }
    }
    cells[c] = bestN * 2 < f * f ? -1 : best;
  }
  const cellMin = Math.max(T.BLOB_MIN_PX, Math.round(gw * gh * T.BLOB_SHARE));
  const big = inBigBlobs(cells, gw, gh, cellMin);
  yield;

  // 5. Rank by area in big blobs times mean chroma.
  const acc = new Float64Array(G * 5); // L, a, b, chroma, pixels
  for (let y = 0; y < gh * f; y++) {
    const row = Math.floor(y / f) * gw;
    for (let x = 0; x < gw * f; x++) {
      const i = y * w + x;
      const g = label[i];
      if (g < 0) continue;
      const cell = row + Math.floor(x / f);
      if (!big[cell] || cells[cell] !== g) continue;
      const o = g * 5;
      acc[o] += L[i];
      acc[o + 1] += A[i];
      acc[o + 2] += B[i];
      acc[o + 3] += C[i];
      acc[o + 4]++;
    }
  }
  const ranked = [];
  for (let g = 0; g < G; g++) {
    const o = g * 5;
    const px = acc[o + 4];
    if (px < n * T.MIN_SHARE) continue;
    ranked.push({ score: acc[o + 3], lab: [acc[o] / px, acc[o + 1] / px, acc[o + 2] / px] });
  }
  ranked.sort((x, y) => y.score - x.score);
  return ranked.slice(0, 3).map((r) => r.lab);
}

/*
 * HLS of the average of the cover's lit pixels, for art with no colour: keeps
 * whether it leans warm or cool without inventing a hue. With neutralOnly,
 * coloured pixels are left out (the silver of a black, silver and red cover,
 * not the red).
 */
function neutralTint(image, neutralOnly) {
  const T = TUNING;
  const { data, width, height } = image;
  const step = Math.max(1, Math.floor(Math.max(width, height) / T.NEUTRAL_SIDE));
  let r = 0, g = 0, b = 0, count = 0, seen = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      seen++;
      const p = (y * width + x) * 4;
      const pr = data[p] / 255, pg = data[p + 1] / 255, pb = data[p + 2] / 255;
      const max = Math.max(pr, pg, pb);
      if (max < T.NEUTRAL_LIT) continue;
      if (neutralOnly && max - Math.min(pr, pg, pb) >= T.NEUTRAL_RANGE) continue;
      r += pr;
      g += pg;
      b += pb;
      count++;
    }
  }
  // A handful of lit pixels on a black cover is a speck, and a speck must
  // not set the tint any more than it may be picked: plain light grey then.
  if (!count || count < seen * T.MIN_SHARE) return rgbToHls(0.8, 0.8, 0.8);
  return rgbToHls(r / count, g / count, b / count);
}

/*
 * The second colour of a cover with only one: null when the cover has
 * enough lit neutral pixels for its neutral tone to stand in, else a deeper
 * shade of the first colour's hue. Without this a single-hue cover (all red,
 * say) got plain light grey, a white the cover does not have.
 *   h, l, s  the first colour as shown, after flooring (HLS, 0-1)
 */
function oneHueSecond(image, h, l, s) {
  const T = TUNING;
  const { data, width, height } = image;
  const step = Math.max(1, Math.floor(Math.max(width, height) / T.NEUTRAL_SIDE));
  let seen = 0, neutral = 0;
  const lights = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      seen++;
      const p = (y * width + x) * 4;
      const pr = data[p] / 255, pg = data[p + 1] / 255, pb = data[p + 2] / 255;
      const max = Math.max(pr, pg, pb), range = max - Math.min(pr, pg, pb);
      if (range < T.NEUTRAL_RANGE) {
        if (max >= T.NEUTRAL_LIT) neutral++;
        continue;
      }
      const [ph, pl] = rgbToHls(pr, pg, pb);
      if (hueGap(ph * 360, h * 360) < T.MERGE_HUE) lights.push(pl);
    }
  }
  if (neutral >= seen * T.SECOND_NEUTRAL_MIN_SHARE) return null;
  let shade = l - T.SECOND_SHADE_GAP;
  if (lights.length) {
    lights.sort((x, y) => x - y);
    shade = Math.min(shade, lights[Math.floor(lights.length * T.SECOND_SHADE_PCT)]);
  }
  // Not floored to ACCENT_L_MIN: it is meant to be deep. Text drawn in it
  // is lifted by the card instead (readable()).
  return to255(hlsToRgb(h, Math.max(shade, T.SECOND_SHADE_MIN_L), s));
}

const to255 = (rgb) => rgb.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255));

// A picked colour's HLS, floored so washed-out or dark art still reads on
// the card.
function flooredHls([h, l, s]) {
  const T = TUNING;
  return [h, Math.min(Math.max(l, T.ACCENT_L_MIN), T.ACCENT_L_MAX), Math.max(s, T.ACCENT_S_MIN)];
}

const floored = (hls) => to255(hlsToRgb(...flooredHls(hls)));

function* paletteSteps(image, raw) {
  const T = TUNING;
  const { data, width, height } = image;
  const planes = labPlanes(data, width * height);
  yield;
  let labs = yield* accentSteps(planes, width, height, T.MIN_L);
  // A second look only when the first finds no colour at all, so deep navy
  // and purple covers are still named while brighter covers keep the colours
  // the normal cut gives them.
  if (!labs.length) labs = yield* accentSteps(planes, width, height, T.MIN_L_DARK);
  const picked = labs.map((lab) => rgbToHls(...fromOklab(...lab)));
  if (raw) return picked;

  if (!picked.length) {
    const [h, , s] = neutralTint(image, false);
    const tint = to255(hlsToRgb(h, T.NEUTRAL_L, s));
    return { colors: [tint], neutral: true };
  }
  const colors = [floored(picked[0])];
  if (picked[1]) {
    colors.push(floored(picked[1]));
  } else {
    // One colour only: the second is the cover's neutral tone if it has one,
    // else a deeper shade of the same hue.
    const shade = oneHueSecond(image, ...flooredHls(picked[0]));
    if (shade) {
      colors.push(shade);
    } else {
      const [h, , s] = neutralTint(image, true);
      colors.push(to255(hlsToRgb(h, T.NEUTRAL_L, s)));
    }
  }
  if (picked[2]) colors.push(floored(picked[2]));
  return { colors, neutral: false };
}

function drain(steps) {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/**
 * The cover's colours before flooring: up to three [hue, lightness,
 * saturation] triples (0-1), most dominant first; empty when the cover has
 * no colour worth naming.
 * @param {{data: Uint8ClampedArray|Uint8Array, width: number, height: number}} image RGBA pixels
 */
export function pickAccents(image) {
  return drain(paletteSteps(image, true));
}

/**
 * The palette the card uses: `colors` is one to three [r, g, b] (0-255),
 * most dominant first, floored to read on a dark card; `neutral` is true
 * when the cover is black, white or grey and the single colour is its tint.
 * @param {{data: Uint8ClampedArray|Uint8Array, width: number, height: number}} image RGBA pixels
 */
export function pickPalette(image) {
  return drain(paletteSteps(image, false));
}

/** pickPalette in slices of about `sliceMs`, giving the page time between. */
export async function pickPaletteAsync(image, sliceMs = 8) {
  const steps = paletteSteps(image, false);
  const now = () => (globalThis.performance ? performance.now() : Date.now());
  let started = now();
  let r = steps.next();
  while (!r.done) {
    if (now() - started >= sliceMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      started = now();
    }
    r = steps.next();
  }
  return r.value;
}

/* ======================================================================== *
 *  Reading covers in the browser
 * ======================================================================== */

// Palettes by image URL, shared by every card on the page. Each entry is
// { promise, value }: value is undefined while picking, null when the image
// could not be read, else the palette.
const paletteCache = new Map();
const CACHE_MAX = 32;

async function readPixels(url) {
  const img = new Image();
  // Needed to read pixels of art served from another origin. Such art must
  // send CORS headers; if it does not, this load fails and the card keeps its
  // fallback colour (the visible cover is a separate element and still shows).
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = url;
  await img.decode();
  const nw = img.naturalWidth, nh = img.naturalHeight;
  if (!nw || !nh) throw new Error("image has no size");
  const scale = Math.min(1, TUNING.MAX_SIDE / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale)), h = Math.max(1, Math.round(nh * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

function paletteFor(url) {
  let entry = paletteCache.get(url);
  if (entry) return entry;
  entry = { value: undefined, promise: null };
  entry.promise = readPixels(url)
    .then((pixels) => pickPaletteAsync(pixels))
    .catch(() => null)
    .then((palette) => {
      entry.value = palette;
      return palette;
    });
  paletteCache.set(url, entry);
  if (paletteCache.size > CACHE_MAX) paletteCache.delete(paletteCache.keys().next().value);
  return entry;
}

/* ======================================================================== *
 *  The card
 * ======================================================================== */

const LAYOUTS = ["full", "compact", "mini"];
const THEMES = ["dark", "light", "auto"];
const ACCENTS = ["primary", "secondary", "tertiary"];
const COVER_ACTIONS = ["more-info", "play-pause", "none"];

export const DEFAULTS = Object.freeze({
  entity: "",
  name: "",
  layout: "full",
  theme: "dark",
  accent: "primary",
  palette_entity: "",
  cover_entity: "",
  cover_url: "",
  fallback_color: [130, 170, 255],
  blur: 36,
  darkness: 0.45,
  glow: 0.5,
  cover_radius: 12,
  cover_size: 84,
  cover_action: "more-info",
  hide_when_idle: false,
  show_source: true,
  show_state: true,
  show_album: true,
  show_swatches: true,
  show_progress: true,
  show_controls: true,
  show_shuffle_repeat: false,
  show_volume: false,
});

// MediaPlayerEntityFeature bits.
const FEAT = {
  PAUSE: 1, SEEK: 2, VOLUME_SET: 4, VOLUME_MUTE: 8,
  PREVIOUS: 16, NEXT: 32, PLAY: 16384, SHUFFLE: 32768, REPEAT: 262144,
};

const ACTIVE_STATES = ["playing", "paused", "buffering", "on"];
const REPEAT_NEXT = { off: "all", all: "one", one: "off" };

// Material Design Icons paths (Apache 2.0), inlined so the card needs
// nothing from the page.
const ICON = {
  play: "M8,5.14V19.14L19,12.14L8,5.14Z",
  pause: "M14,19H18V5H14M6,19H10V5H6V19Z",
  previous: "M6,18V6H8V18H6M9.5,12L18,6V18L9.5,12Z",
  next: "M16,18H18V6H16M6,18L14.5,12L6,6V18Z",
  note: "M12,3V12.26C11.5,12.09 11,12 10.5,12C8,12 6,14 6,16.5C6,19 8,21 10.5,21C13,21 15,19 15,16.5V6H19V3H12Z",
  volume: "M14,3.23V5.29C16.89,6.15 19,8.83 19,12C19,15.17 16.89,17.84 14,18.7V20.77C18,19.86 21,16.28 21,12C21,7.72 18,4.14 14,3.23M16.5,12C16.5,10.23 15.5,8.71 14,7.97V16C15.5,15.29 16.5,13.76 16.5,12M3,9V15H7L12,20V4L7,9H3Z",
  muted: "M12,4L9.91,6.09L12,8.18M4.27,3L3,4.27L7.73,9H3V15H7L12,20V13.27L16.25,17.53C15.58,18.04 14.83,18.46 14,18.7V20.77C15.38,20.45 16.63,19.82 17.68,18.96L19.73,21L21,19.73L12,10.73M19,12C19,12.94 18.8,13.82 18.46,14.64L19.97,16.15C20.62,14.91 21,13.5 21,12C21,7.72 18,4.14 14,3.23V5.29C16.89,6.15 19,8.83 19,12M16.5,12C16.5,10.23 15.5,8.71 14,7.97V10.18L16.45,12.63C16.5,12.43 16.5,12.21 16.5,12Z",
  shuffle: "M14.83,13.41L13.42,14.82L16.55,17.95L14.5,20H20V14.5L17.96,16.54L14.83,13.41M14.5,4L16.54,6.04L4,18.59L5.41,20L17.96,7.46L20,9.5V4M10.59,9.17L5.41,4L4,5.41L9.17,10.58L10.59,9.17Z",
  repeat: "M17,17H7V14L3,18L7,22V19H19V13H17M7,7H17V10L21,6L17,2V5H5V11H7V7Z",
  repeatOne: "M13,15V9H12L10,10V11H11.5V15M17,17H7V14L3,18L7,22V19H19V13H17M7,7H17V10L21,6L17,2V5H5V11H7V7Z",
};
const svg = (name, id = "") =>
  `<svg viewBox="0 0 24 24" aria-hidden="true"><path ${id ? `id="${id}"` : ""} d="${ICON[name]}"/></svg>`;

const STYLE = `
  :host { display: block; }
  :host([hidden]) { display: none; }
  ha-card {
    display: block; position: relative; overflow: hidden; isolation: isolate;
    border-radius: var(--ha-card-border-radius, 16px);
    --c1: 130, 170, 255; --c2: 205, 221, 255; --c3: 205, 221, 255;
    --c1-text: var(--c1); --c2-text: var(--c2);
    --ink: 255, 255, 255; --on-accent: #14141a; --base: #16171c;
    --floor: 12, 12, 16; --floor-top: 0.35; --floor-bottom: 0.78; --tint: 0.38;
    --blur: 36px; --dim: 0.55; --glow: 0.5; --cover-radius: 12px; --cover-size: 84px;
    background: var(--base); color: rgb(var(--ink));
    border: 1px solid rgba(var(--c1), 0.45);
    box-shadow: 0 0 28px -10px rgba(var(--c1), var(--glow));
    transition: border-color 0.6s ease, box-shadow 0.6s ease;
  }
  /* Light theme: a pale floor, dark text, and accents darkened to match. */
  ha-card.light {
    --ink: 22, 22, 28; --on-accent: #fff; --base: #f3f3f6;
    --floor: 255, 255, 255; --floor-top: 0.62; --floor-bottom: 0.88; --tint: 0.2;
  }
  /* Blurred cover, scaled up so the blur's soft edge falls outside the card. */
  .backdrop {
    position: absolute; inset: -40px; z-index: -2;
    background-size: cover; background-position: center;
    filter: blur(var(--blur)) saturate(1.5) brightness(var(--dim));
    transform: scale(1.15);
    transition: background-image 0.6s ease;
  }
  /* Colour wash and a floor, so text stays readable on any cover. */
  .wash {
    position: absolute; inset: 0; z-index: -1;
    background:
      radial-gradient(120% 80% at 0% 0%, rgba(var(--c1), var(--tint)), transparent 60%),
      radial-gradient(120% 80% at 100% 100%, rgba(var(--c2), calc(var(--tint) * 0.6)), transparent 60%),
      linear-gradient(180deg, rgba(var(--floor), var(--floor-top)), rgba(var(--floor), var(--floor-bottom)));
  }
  .body { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  svg { width: 24px; height: 24px; fill: currentColor; display: block; flex: none; }

  .top { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 26px; }
  .pill {
    display: inline-flex; align-items: center; gap: 6px; min-width: 0;
    padding: 4px 10px; border-radius: 999px; font-size: 12px; line-height: 18px;
    background: rgba(var(--c1), 0.22); border: 1px solid rgba(var(--c1), 0.4);
    color: rgb(var(--ink));
  }
  .pill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pill svg, .status svg { width: 14px; height: 14px; }
  .status {
    display: inline-flex; align-items: center; gap: 4px; flex: none; margin-left: auto;
    font-size: 12px; color: rgb(var(--ink)); text-transform: capitalize;
  }

  .main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
  .art { position: relative; }
  .cover, .noart {
    display: block; width: 100%; aspect-ratio: 1 / 1; border-radius: var(--cover-radius);
    background: rgba(0, 0, 0, 0.3);
    box-shadow: 0 10px 36px -6px rgba(var(--c1), 0.65), 0 2px 10px rgba(0, 0, 0, 0.45);
    transition: box-shadow 0.6s ease, opacity 0.35s ease;
  }
  .light .cover, .light .noart { box-shadow: 0 10px 36px -6px rgba(var(--c1), 0.5), 0 2px 8px rgba(0, 0, 0, 0.2); }
  .cover { object-fit: cover; }
  .noart { display: grid; place-items: center; color: rgba(var(--c2-text), 0.7); }
  .noart svg { width: 40%; height: 40%; }
  .clickable .cover, .clickable .noart { cursor: pointer; }
  .paused .cover, .paused .noart { opacity: 0.8; }

  .meta { min-width: 0; }
  .title {
    font-size: 20px; font-weight: 600; line-height: 1.25; color: rgb(var(--ink)); overflow-wrap: anywhere;
    display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden;
  }
  .artist {
    margin-top: 2px; font-size: 15px; font-weight: 600; color: rgb(var(--c1-text)); transition: color 0.6s ease;
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .album {
    margin-top: 3px; font-size: 13px; color: rgba(var(--c2-text), 0.92);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }

  .bar { height: 4px; border-radius: 2px; background: rgba(var(--ink), 0.16); overflow: hidden; }
  .seekable .bar { cursor: pointer; background-clip: content-box; padding: 6px 0; margin: -6px 0; overflow: visible; }
  .fill { height: 100%; width: 0; border-radius: 2px; background: rgb(var(--c1)); transition: width 1s linear, background 0.6s ease; }
  .times { display: flex; justify-content: space-between; margin-top: 5px; font-size: 11px; color: rgba(var(--ink), 0.65); font-variant-numeric: tabular-nums; }

  .bottom { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; }
  /* Dots that do not fit beside the controls wrap out of sight, never half-cut. */
  .swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-width: 0; height: 18px; overflow: hidden; }
  .dot { width: 16px; height: 16px; border-radius: 50%; flex: none; border: 1px solid rgba(var(--ink), 0.35); transition: background 0.6s ease; }
  .controls { display: flex; align-items: center; gap: 10px; flex: none; margin-left: auto; }
  button {
    all: unset; box-sizing: border-box; cursor: pointer; display: grid; place-items: center;
    width: 40px; height: 40px; border-radius: 50%; color: rgb(var(--ink)); flex: none;
    transition: background 0.15s ease, transform 0.1s ease, color 0.3s ease;
  }
  button:hover { background: rgba(var(--ink), 0.12); }
  button:active { transform: scale(0.94); }
  button:focus-visible { outline: 2px solid rgb(var(--ink)); outline-offset: 2px; }
  button.primary { width: 44px; height: 44px; background: rgb(var(--c1)); color: var(--on-accent); transition: background 0.6s ease, transform 0.1s ease; }
  button.primary:hover { background: rgb(var(--c1)); filter: brightness(1.1); }
  button.extra { width: 32px; height: 32px; color: rgba(var(--ink), 0.55); }
  button.extra svg { width: 20px; height: 20px; }
  button.extra.active { color: rgb(var(--c1-text)); }

  .volume { display: flex; align-items: center; gap: 8px; }
  .volume button { width: 32px; height: 32px; }
  .volume svg { width: 20px; height: 20px; }
  .volume input { flex: 1; min-width: 0; height: 24px; margin: 0; accent-color: rgb(var(--c1)); cursor: pointer; }

  .idle { padding: 4px 0; }
  .idle .title { font-size: 18px; }
  .idle p { margin: 6px 0 0; font-size: 13px; color: rgba(var(--ink), 0.7); }

  /* Compact: small cover beside the text. */
  .compact .body { padding: 12px; gap: 10px; }
  .compact .main, .mini .main { flex-direction: row; align-items: center; gap: 12px; }
  .compact .art { width: var(--cover-size); flex: none; }
  .mini .cover, .mini .noart { border-radius: min(var(--cover-radius), 8px); }
  .compact .cover, .compact .noart, .mini .cover, .mini .noart {
    box-shadow: 0 6px 18px -6px rgba(var(--c1), 0.6), 0 2px 8px rgba(0, 0, 0, 0.4);
  }
  .compact .title, .mini .title { display: block; font-size: 16px; text-overflow: ellipsis; white-space: nowrap; }
  .compact .artist { font-size: 14px; }
  .compact .bottom { min-height: 40px; }
  .compact .controls { gap: 6px; }
  .compact button.primary { width: 40px; height: 40px; }

  /* Mini: one row, with the progress as a line along the bottom edge. */
  .mini .body { flex-direction: row; align-items: center; padding: 8px 12px; gap: 10px; }
  .mini .main { flex: 1; gap: 10px; }
  .mini .art { width: 44px; flex: none; }
  .mini .title { font-size: 15px; }
  .mini .artist { margin-top: 0; font-size: 13px; }
  .mini .top, .mini .album, .mini .swatches, .mini .volume, .mini .times, .mini .extra, .mini #prev { display: none !important; }
  .mini .bottom { min-height: 0; flex: none; }
  .mini .controls { gap: 2px; }
  .mini button.primary { width: 36px; height: 36px; }
  .mini .progress { position: absolute; left: 0; right: 0; bottom: 0; }
  .mini .bar, .mini .seekable .bar { height: 3px; padding: 0; margin: 0; border-radius: 0; overflow: hidden; }
  .mini .fill { border-radius: 0; }
  .mini .idle { padding: 4px 0; flex: 1; display: flex; align-items: baseline; gap: 10px; min-width: 0; }
  .mini .idle .title { font-size: 15px; flex: none; }
  .mini .idle p { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  [hidden] { display: none !important; }
`;

const HTML = `
  <ha-card>
    <div class="backdrop" id="backdrop"></div>
    <div class="wash"></div>
    <div class="body">
      <div class="top" id="top">
        <div class="pill" id="pill">${svg("note")}<span id="source"></span></div>
        <div class="status" id="status">${svg("play", "status-icon")}<span id="status-text"></span></div>
      </div>
      <div class="main" id="main">
        <div class="art" id="art">
          <img class="cover" id="cover" alt="Album cover" />
          <div class="noart" id="noart">${svg("note")}</div>
        </div>
        <div class="meta">
          <div class="title" id="title"></div>
          <div class="artist" id="artist"></div>
          <div class="album" id="album"></div>
        </div>
      </div>
      <div class="progress" id="progress">
        <div class="bar" id="bar"><div class="fill" id="fill"></div></div>
        <div class="times"><span id="pos"></span><span id="dur"></span></div>
      </div>
      <div class="bottom" id="bottom">
        <div class="swatches" id="swatches">
          <span class="dot" id="dot1"></span><span class="dot" id="dot2"></span><span class="dot" id="dot3"></span>
        </div>
        <div class="controls" id="controls">
          <button id="shuffle" class="extra" aria-label="Shuffle">${svg("shuffle")}</button>
          <button id="prev" aria-label="Previous track">${svg("previous")}</button>
          <button id="toggle" class="primary" aria-label="Play">${svg("play", "toggle-icon")}</button>
          <button id="next" aria-label="Next track">${svg("next")}</button>
          <button id="repeat" class="extra" aria-label="Repeat">${svg("repeat", "repeat-icon")}</button>
        </div>
      </div>
      <div class="volume" id="volume">
        <button id="mute" aria-label="Mute">${svg("volume", "mute-icon")}</button>
        <input id="level" type="range" min="0" max="100" step="1" aria-label="Volume" />
      </div>
      <div class="idle" id="idle" hidden>
        <div class="title">Nothing playing</div>
        <p id="idle-text"></p>
      </div>
    </div>
  </ha-card>
`;

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = String(sec % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const isRgb = (v) =>
  Array.isArray(v) && v.length === 3 && v.every((c) => Number.isFinite(c) && c >= 0 && c <= 255);

/** A colour from config: [r, g, b], "#rgb", "#rrggbb" or "r, g, b". */
export function parseColor(value) {
  if (isRgb(value)) return value.map(Math.round);
  if (typeof value !== "string") return null;
  const text = value.trim();
  let m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
  if (m) {
    const hex = m[1].length === 3 ? m[1].replace(/./g, "$&$&") : m[1];
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  }
  m = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/.exec(text);
  if (m) {
    const rgb = m.slice(1).map(Number);
    return isRgb(rgb) ? rgb : null;
  }
  return null;
}

const clamp = (v, lo, hi, fallback) => {
  v = Number(v);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
};

/**
 * Config with defaults filled in and every value made safe to use. The
 * older `compact: true` still selects the compact layout.
 */
export function normalizeConfig(config) {
  const c = { ...DEFAULTS, ...config };
  const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
  c.layout = pick(config.layout, LAYOUTS, config.compact ? "compact" : DEFAULTS.layout);
  c.theme = pick(c.theme, THEMES, DEFAULTS.theme);
  c.accent = pick(c.accent, ACCENTS, DEFAULTS.accent);
  c.cover_action = pick(c.cover_action, COVER_ACTIONS, DEFAULTS.cover_action);
  c.fallback_color = parseColor(c.fallback_color) || DEFAULTS.fallback_color;
  c.blur = clamp(c.blur, 0, 200, DEFAULTS.blur);
  c.darkness = clamp(c.darkness, 0, 1, DEFAULTS.darkness);
  c.glow = clamp(c.glow, 0, 1, DEFAULTS.glow);
  c.cover_radius = clamp(c.cover_radius, 0, 200, DEFAULTS.cover_radius);
  c.cover_size = clamp(c.cover_size, 40, 240, DEFAULTS.cover_size);
  for (const key of ["name", "palette_entity", "cover_entity", "cover_url"]) {
    c[key] = typeof c[key] === "string" ? c[key].trim() : "";
  }
  delete c.compact;
  return c;
}

/**
 * `url` with an `agc=<key>` parameter added, so the browser fetches it again
 * when the key changes. Works for addresses that already have a query
 * string or a #fragment, and replaces an `agc` this function added earlier.
 */
export function bustUrl(url, key) {
  if (/^(data|blob):/i.test(url)) return url; // these can't take a query string
  const hashAt = url.indexOf("#");
  const fragment = hashAt < 0 ? "" : url.slice(hashAt);
  let base = hashAt < 0 ? url : url.slice(0, hashAt);
  base = base.replace(/([?&])agc=[^&]*(&|$)/, (m, lead, tail) => (tail ? lead : "")).replace(/[?&]$/, "");
  return `${base}${base.includes("?") ? "&" : "?"}agc=${encodeURIComponent(key)}${fragment}`;
}

// A short, stable fingerprint of a string (djb2, base 36).
function fingerprint(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/**
 * The address of the cover to show, before it is made absolute.
 *   1. `cover_url`, a fixed address. Because the address never changes, it
 *      is re-fetched when the picture has probably changed: when the track
 *      changes (title, artist, album or content id), and when the state or
 *      attributes of `palette_entity` change, if one is set.
 *   2. `cover_entity`, another entity's picture, re-fetched when that
 *      entity's state changes. Used only if the entity has a picture.
 *   3. The player's own picture.
 * Returns "" when there is none.
 */
export function coverAddress(config, states) {
  const attrs = (id) => (states[id] && states[id].attributes) || {};
  const picture = (a) => a.entity_picture_local || a.entity_picture || "";
  const a = attrs(config.entity);
  if (config.cover_url) {
    const track = [a.media_title, a.media_artist, a.media_album_name, a.media_content_id];
    const palette = config.palette_entity && states[config.palette_entity];
    const key = JSON.stringify([track, palette ? [palette.state, palette.attributes] : null]);
    return bustUrl(config.cover_url, fingerprint(key));
  }
  const other = config.cover_entity && states[config.cover_entity];
  if (other && picture(attrs(config.cover_entity))) {
    return bustUrl(picture(attrs(config.cover_entity)), fingerprint(String(other.state)));
  }
  return picture(a);
}

const toward = (rgb, target, share) => rgb.map((v) => Math.round(v + (target - v) * share));

const sameColor = (x, y) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 24;

// On the light theme accents are text on a pale card, so they are darkened.
// In Oklab, not HLS: yellow at HLS lightness 0.4 is still far too bright to
// read on white, and Oklab lightness is the one the eye agrees with.
function inked(rgb) {
  const [L, a, b] = toOklab(...rgb.map(Math.round));
  return to255(fromOklab(Math.min(Math.max(L, 0.36), 0.52), a, b));
}

// Oklab lightness a colour needs to read as 12-15px text on the dark card.
// 0.70 gives at least 6.5:1 on the card's floor and about 4.5:1 or better
// where a saturated cover of the same hue shows through it.
export const TEXT_L_MIN = 0.7;

// True when Oklab [L, a, b] is inside the sRGB gamut.
function inGamut(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].every((c) => c >= -1e-4 && c <= 1 + 1e-4);
}

/**
 * A colour made safe to use as text on the dark card: lifted to Oklab
 * lightness TEXT_L_MIN when it is darker, keeping its hue. Chroma is kept
 * too, or cut only as far as needed to stay in gamut (clipping instead would
 * shift the hue and lose the lift). Colours already light enough are
 * returned as they are.
 */
export function readable(rgb) {
  const [L, a, b] = toOklab(...rgb.map(Math.round));
  if (L >= TEXT_L_MIN) return rgb;
  let keep = 1;
  if (!inGamut(TEXT_L_MIN, a, b)) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(TEXT_L_MIN, a * mid, b * mid)) lo = mid;
      else hi = mid;
    }
    keep = lo;
  }
  return to255(fromOklab(TEXT_L_MIN, a * keep, b * keep));
}

/**
 * Turns a list of one to three colours into what the card paints with.
 *   accent   which of them leads: "primary", "secondary" or "tertiary"
 *   neutral  the colours are a black, white or grey cover's tint
 *   light    the card is on its light theme
 * Returns { c1, c2, c3, dots, text1, text2 }: c3 is null when there is no
 * third colour, dots is how many distinct colours there are to show as
 * swatches, and text1 and text2 are c1 and c2 as the card draws text in
 * them, lifted where they would be too dark to read on the dark theme (the
 * light theme's colours are already darkened for text, so they stay).
 */
export function arrangePalette(colors, { accent = "primary", neutral = false, light = false } = {}) {
  const list = colors.slice(0, 3);
  const lead = ACCENTS.indexOf(accent);
  if (lead > 0 && list[lead]) list.unshift(list.splice(lead, 1)[0]);
  let [c1, c2, c3] = list;
  const dots = c3 ? 3 : c2 && !sameColor(c1, c2) ? 2 : 1;
  if (neutral && !light) {
    // A grey accent on a grey card reads as unfinished. Near-white, with
    // the cover's own tint as the second colour, reads as monochrome.
    c2 = c2 || c1;
    c1 = toward(c1, 255, 0.6);
  }
  // With one colour, a paler copy stands in for the text that uses the second.
  c2 = c2 || toward(c1, 255, 0.6);
  if (light) [c1, c2, c3] = [c1, c2, c3].map((c) => c && inked(c));
  const text = light ? (c) => c : readable;
  return { c1, c2, c3: c3 || null, dots, text1: text(c1), text2: text(c2) };
}

// Under Node (the picker tests) there is no HTMLElement; the card class is
// then defined on a stand-in and never registered.
const ElementBase = globalThis.HTMLElement || class {};

/* ======================================================================== *
 *  The visual editor
 * ======================================================================== *
 * Home Assistant can build an editor from a schema alone, but it then shows
 * the saved config as it is: an option the user never set appears switched
 * off or empty, even when its default is on. So the card brings its own
 * editor element. It still draws Home Assistant's form, but hands it the
 * config with the defaults filled in, and saves only what differs from them.
 */

/** The form: its fields, their labels and help text. */
export function editorForm() {
  const LABELS = {
    entity: "Media player",
    name: "Name (optional)",
    layout: "Layout",
    theme: "Theme",
    accent: "Accent colour",
    cover_action: "When the cover is clicked",
    palette_entity: "Palette sensor (optional)",
    cover_entity: "Cover from another entity (optional)",
    cover_url: "Cover from a fixed address (optional)",
    fallback_color: "Fallback colour",
    blur: "Backdrop blur",
    darkness: "Backdrop darkness",
    glow: "Glow around the card",
    cover_radius: "Cover corner radius",
    cover_size: "Cover size (compact layout)",
    hide_when_idle: "Hide when nothing is playing",
    show_source: "Show source",
    show_state: "Show playing state",
    show_album: "Show album",
    show_swatches: "Show colour swatches",
    show_progress: "Show progress",
    show_controls: "Show controls",
    show_shuffle_repeat: "Show shuffle and repeat",
    show_volume: "Show volume slider",
  };
  const HELP = {
    name: "Shown in place of the player's name when nothing is playing or the track has no title.",
    accent: "Which of the cover's colours leads. Falls back to the first when the cover has fewer.",
    palette_entity:
      "A sensor with rgb_color, rgb_color2 and rgb_color3 attributes. Leave empty to pick colours from the cover in the browser.",
    fallback_color: "Used when there is no cover, or its colours can't be read.",
    cover_entity:
      "Any entity with a picture, such as an image or camera entity. Leave empty to use the player's own picture.",
    cover_url:
      "A path such as /local/cover.png, or a full URL. Fetched again when the track changes. Wins over the entity above.",
  };
  const select = (name, options) => ({
    name,
    selector: { select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } },
  });
  const toggle = (name) => ({ name, selector: { boolean: {} } });
  const slider = (name, min, max, step, unit) => ({
    name,
    selector: { number: { min, max, step, mode: "slider", ...(unit ? { unit_of_measurement: unit } : {}) } },
  });
  return {
    schema: [
      { name: "entity", required: true, selector: { entity: { domain: "media_player" } } },
      {
        type: "grid",
        name: "",
        schema: [
          select("layout", [["full", "Full"], ["compact", "Compact"], ["mini", "Mini (one row)"]]),
          select("theme", [["dark", "Dark"], ["light", "Light"], ["auto", "Follow the dashboard"]]),
          select("accent", [["primary", "First colour"], ["secondary", "Second colour"], ["tertiary", "Third colour"]]),
          select("cover_action", [["more-info", "Open more info"], ["play-pause", "Play or pause"], ["none", "Nothing"]]),
        ],
      },
      {
        type: "grid",
        name: "",
        schema: [
          "show_source", "show_state", "show_album", "show_swatches", "show_progress",
          "show_controls", "show_shuffle_repeat", "show_volume", "hide_when_idle",
        ].map(toggle),
      },
      slider("blur", 0, 80, 1, "px"),
      slider("darkness", 0, 1, 0.05),
      slider("glow", 0, 1, 0.05),
      {
        type: "grid",
        name: "",
        schema: [slider("cover_radius", 0, 40, 1, "px"), slider("cover_size", 48, 160, 4, "px")],
      },
      { name: "fallback_color", selector: { color_rgb: {} } },
      { name: "name", selector: { text: {} } },
      { name: "palette_entity", selector: { entity: { domain: "sensor" } } },
      { name: "cover_entity", selector: { entity: {} } },
      { name: "cover_url", selector: { text: {} } },
    ],
    computeLabel: (field) => LABELS[field.name] || field.name,
    computeHelper: (field) => HELP[field.name],
  };
}

const sameValue = (x, y) =>
  x === y || (Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => v === y[i]));

/** What the form shows for a saved config: every option, defaults filled in. */
export function editorData(config) {
  const { compact, ...rest } = config || {};
  const data = { ...DEFAULTS, ...rest };
  if (!LAYOUTS.includes(rest.layout)) data.layout = compact ? "compact" : DEFAULTS.layout;
  // The colour field works in [r, g, b].
  data.fallback_color = parseColor(data.fallback_color) || DEFAULTS.fallback_color;
  return data;
}

/**
 * What is saved after an edit: the form's values without those that equal
 * the defaults, so a config holds only what the user chose. Key order and a
 * colour written as a hex string are kept as they were in `previous`.
 */
export function editorConfig(data, previous = {}) {
  const config = {};
  const keep = (key, value) => {
    if (value === undefined || value === null) return;
    if (key === "compact") return; // replaced by `layout`
    if (key in DEFAULTS && key !== "entity" && sameValue(value, DEFAULTS[key])) return;
    if (key === "fallback_color" && sameValue(parseColor(previous[key]), value)) value = previous[key];
    config[key] = value;
  };
  for (const key of Object.keys(previous)) if (key in data) keep(key, data[key]);
  for (const key of Object.keys(data)) if (!(key in config)) keep(key, data[key]);
  return config;
}

// Home Assistant loads its form elements only when one of its own editors
// needs them. Asking two built-in cards for their editors pulls them in.
function loadFormElements() {
  const ask = (card) => {
    try {
      const cls = customElements.get(card);
      if (cls && cls.getConfigElement) cls.getConfigElement();
    } catch (err) { /* the form may be there already; whenDefined will tell */ }
  };
  if (!customElements.get("ha-form")) ask("hui-button-card");
  if (!customElements.get("ha-entity-picker")) ask("hui-entities-card");
}

class AlbumGlowCardEditor extends ElementBase {
  setConfig(config) {
    this._config = config;
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
    else this._render();
  }

  connectedCallback() {
    this._render();
  }

  async _render() {
    if (!this._config || !this._hass || !this.isConnected) return;
    if (!this._form) {
      if (this._loading) return;
      this._loading = true;
      loadFormElements();
      await customElements.whenDefined("ha-form");
      const form = document.createElement("ha-form");
      const { schema, computeLabel, computeHelper } = editorForm();
      form.schema = schema;
      form.computeLabel = computeLabel;
      form.computeHelper = computeHelper;
      form.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        const config = editorConfig(ev.detail.value, this._config);
        this._config = config;
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: { config }, bubbles: true, composed: true,
        }));
      });
      this.replaceChildren(form);
      this._form = form;
    }
    this._form.hass = this._hass;
    this._form.data = editorData(this._config);
  }
}

class AlbumGlowCard extends ElementBase {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = { ...DEFAULTS };
    this._built = false;
    this._timer = null;
    this._sig = "";
    this._picked = null; // last palette picked from a cover
    this._waitingFor = ""; // cover URL whose palette this card is waiting on
    this._badCover = ""; // cover URL that failed to load
    this._wanted = ""; // cover URL the card should be showing
    this._shown = ""; // cover URL it is showing
    this._dragging = false; // volume slider in the user's hand
  }

  static getStubConfig(hass, entities) {
    const players = (entities || Object.keys((hass && hass.states) || {}))
      .filter((id) => id.startsWith("media_player."));
    const playing = players.find((id) => hass && hass.states[id] && hass.states[id].state === "playing");
    return { entity: playing || players[0] || "" };
  }

  static getConfigElement() {
    return document.createElement("album-glow-card-editor");
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("album-glow-card: set `entity` to a media_player entity");
    }
    this._config = normalizeConfig(config);
    this._sig = "";
    if (this._hass) this._update();
  }

  set hass(hass) {
    this._hass = hass;
    this._update();
  }

  getCardSize() {
    return { full: 8, compact: 3, mini: 1 }[this._config.layout];
  }

  getGridOptions() {
    const full = this._config.layout === "full";
    return { columns: 6, rows: "auto", min_columns: full ? 4 : 6 };
  }

  connectedCallback() {
    this._tick();
    this._timer = setInterval(() => this._tick(), 1000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._timer = null;
  }

  _build() {
    this.shadowRoot.innerHTML = `<style>${STYLE}</style>${HTML}`;
    const el = (this._el = {});
    this.shadowRoot.querySelectorAll("[id]").forEach((n) => { el[n.id] = n; });
    el.card = this.shadowRoot.querySelector("ha-card");
    el.prev.addEventListener("click", () => this._call("media_previous_track"));
    el.next.addEventListener("click", () => this._call("media_next_track"));
    el.toggle.addEventListener("click", () => this._call("media_play_pause"));
    el.shuffle.addEventListener("click", () => this._call("shuffle_set", { shuffle: !this._m.shuffle }));
    el.repeat.addEventListener("click", () =>
      this._call("repeat_set", { repeat: REPEAT_NEXT[this._m.repeat] || "all" }));
    el.mute.addEventListener("click", () => this._call("volume_mute", { is_volume_muted: !this._m.muted }));
    el.level.addEventListener("input", () => { this._dragging = true; });
    el.level.addEventListener("change", () => {
      this._dragging = false;
      this._call("volume_set", { volume_level: Number(el.level.value) / 100 });
    });
    el.bar.addEventListener("click", (ev) => {
      const m = this._m;
      if (!m || !m.canSeek || !(m.duration > 0)) return;
      const box = el.bar.getBoundingClientRect();
      const share = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width));
      this._call("media_seek", { seek_position: share * m.duration });
    });
    const coverClick = () => {
      const action = this._config.cover_action;
      if (action === "play-pause") {
        if (this._m && this._m.canToggle) this._call("media_play_pause");
      } else if (action === "more-info") {
        this.dispatchEvent(new CustomEvent("hass-more-info", {
          detail: { entityId: this._config.entity }, bubbles: true, composed: true,
        }));
      }
    };
    el.cover.addEventListener("click", coverClick);
    el.noart.addEventListener("click", coverClick);
    el.cover.addEventListener("error", () => this._coverFailed(el.cover.getAttribute("src") || ""));
    this._built = true;
  }

  // A cover that will not load is treated as no cover.
  _coverFailed(url) {
    if (!url || url !== this._wanted) return;
    this._badCover = url;
    this._shown = "";
    this._refresh();
  }

  // Puts a cover on the card and behind it. The first cover goes straight
  // in. A later one is loaded out of sight first and swapped in when ready,
  // so a re-fetch of an unchanged picture shows no blink, and the backdrop
  // and the cover always change together.
  _setCover(url) {
    const el = this._el;
    if (!url) {
      this._wanted = this._shown = "";
      el.backdrop.style.backgroundImage = "none";
      return;
    }
    if (url === this._wanted) return;
    this._wanted = url;
    const show = () => {
      if (this._wanted !== url) return;
      this._shown = url;
      el.cover.src = url;
      el.backdrop.style.backgroundImage =
        `url("${url.replace(/["\\\n]/g, (ch) => encodeURIComponent(ch))}")`;
    };
    if (!this._shown) {
      show();
      return;
    }
    const next = new Image();
    next.onload = show;
    next.onerror = () => this._coverFailed(url);
    next.src = url;
  }

  _call(service, data = {}) {
    this._hass.callService("media_player", service, { entity_id: this._config.entity, ...data });
  }

  _refresh() {
    this._sig = "";
    this._update();
  }

  _isLight() {
    const theme = this._config.theme;
    if (theme !== "auto") return theme === "light";
    const themes = this._hass && this._hass.themes;
    return !!themes && themes.darkMode === false;
  }

  // Colours for the card: from the palette sensor when one is set, else
  // picked from the cover. Never waits: until a cover's colours are ready
  // the card keeps the last cover's, or the fallback colour.
  _palette(cover, light) {
    const c = this._config;
    const arrange = (colors, neutral) => arrangePalette(colors, { accent: c.accent, neutral, light });
    const fallback = { ...arrange([c.fallback_color], false), dots: 0 };

    if (c.palette_entity) {
      const st = this._hass.states[c.palette_entity];
      const a = (st && st.attributes) || {};
      if (!isRgb(a.rgb_color)) return fallback;
      return arrange([a.rgb_color, a.rgb_color2, a.rgb_color3].filter(isRgb), false);
    }

    if (!cover) {
      this._picked = null;
      return fallback;
    }
    const entry = paletteFor(cover);
    if (entry.value === undefined) {
      if (this._waitingFor !== cover) {
        this._waitingFor = cover;
        entry.promise.then(() => {
          if (this._waitingFor === cover) this._refresh();
        });
      }
    } else {
      this._waitingFor = "";
      this._picked = entry.value;
    }
    return this._picked ? arrange(this._picked.colors, this._picked.neutral) : fallback;
  }

  // Everything the card shows, worked out from the entity.
  _model() {
    const c = this._config;
    const light = this._isLight();
    const st = this._hass.states[c.entity];
    if (!st) return { missing: true, light, palette: this._palette("", light) };
    const a = st.attributes || {};
    const state = st.state;
    const name = c.name || a.friendly_name || c.entity;
    let cover = coverAddress(c, this._hass.states);
    if (cover && this._hass.hassUrl) cover = this._hass.hassUrl(cover);
    const active = ACTIVE_STATES.includes(state);
    const idle = !active || (!a.media_title && !cover);
    if (idle || cover === this._badCover) cover = "";
    const title = a.media_title || name;
    const album = a.media_album_name || "";
    const feats = Number(a.supported_features) || 0;
    return {
      idle,
      light,
      name,
      state,
      title,
      artist: a.media_artist || a.media_album_artist || "",
      album: album !== title ? album : "",
      source: a.app_name || a.source || "",
      cover,
      palette: this._palette(cover, light),
      canToggle: !!(feats & (FEAT.PLAY | FEAT.PAUSE)),
      canPrev: !!(feats & FEAT.PREVIOUS),
      canNext: !!(feats & FEAT.NEXT),
      canSeek: !!(feats & FEAT.SEEK),
      canShuffle: !!(feats & FEAT.SHUFFLE),
      canRepeat: !!(feats & FEAT.REPEAT),
      canVolume: !!(feats & FEAT.VOLUME_SET) && Number.isFinite(Number(a.volume_level)),
      canMute: !!(feats & FEAT.VOLUME_MUTE),
      shuffle: !!a.shuffle,
      repeat: a.repeat || "off",
      volume: Number(a.volume_level) || 0,
      muted: !!a.is_volume_muted,
      duration: Number(a.media_duration) || 0,
      position: Number(a.media_position) || 0,
      positionAt: a.media_position_updated_at || "",
    };
  }

  // hide_when_idle: the card takes no room while nothing is playing, except
  // in the dashboard editor, where a card that vanished could not be edited.
  _setHidden(hide) {
    hide = hide && !this.preview && !this.editMode;
    if (hide === this.hasAttribute("hidden")) return;
    this.toggleAttribute("hidden", hide);
    this.dispatchEvent(new Event("card-visibility-changed", { bubbles: true, composed: true }));
  }

  _update() {
    if (!this._hass) return;
    const m = this._model();
    const c = this._config;
    const sig = JSON.stringify(m);
    if (sig === this._sig) return;
    this._sig = sig;
    this._m = m;
    if (!this._built) this._build();
    const el = this._el;
    const p = m.palette;
    const mini = c.layout === "mini";

    const css = el.card.style;
    css.setProperty("--c1", p.c1.join(", "));
    css.setProperty("--c2", p.c2.join(", "));
    css.setProperty("--c3", (p.c3 || p.c2).join(", "));
    css.setProperty("--c1-text", p.text1.join(", "));
    css.setProperty("--c2-text", p.text2.join(", "));
    css.setProperty("--blur", `${c.blur}px`);
    // The backdrop is dimmed on the dark theme and lifted on the light one.
    css.setProperty("--dim", String(m.light ? 1 + c.darkness * 0.4 : 1 - c.darkness));
    css.setProperty("--glow", String(c.glow));
    css.setProperty("--cover-radius", `${c.cover_radius}px`);
    css.setProperty("--cover-size", `${c.cover_size}px`);
    for (const layout of LAYOUTS) el.card.classList.toggle(layout, c.layout === layout);
    el.card.classList.toggle("light", m.light);
    el.card.classList.toggle("clickable", c.cover_action !== "none");

    const idle = !!(m.missing || m.idle);
    this._setHidden(idle && c.hide_when_idle);
    el.idle.hidden = !idle;
    for (const k of ["top", "main", "bottom", "volume"]) el[k].hidden = idle;
    this._setCover(idle ? "" : m.cover);
    if (idle) {
      el.progress.hidden = true;
      el["idle-text"].textContent = m.missing
        ? `Entity not found: ${c.entity}`
        : m.state === "unavailable" ? `${m.name} is unavailable` : m.name;
      return;
    }

    const playing = m.state === "playing";
    el.card.classList.toggle("paused", !playing);

    // With no cover, the full layout drops the artwork; the smaller ones
    // keep a placeholder so the row holds its shape.
    el.cover.hidden = !m.cover;
    el.noart.hidden = !!m.cover;
    el.art.hidden = !m.cover && c.layout === "full";

    el.title.textContent = m.title;
    el.title.title = m.title;
    el.artist.textContent = m.artist;
    el.artist.hidden = !m.artist;
    el.album.textContent = m.album;
    el.album.title = m.album;
    el.album.hidden = !c.show_album || !m.album;

    el.source.textContent = m.source;
    el.pill.hidden = !c.show_source || !m.source;
    el.status.hidden = !c.show_state;
    el["status-icon"].setAttribute("d", playing ? ICON.play : ICON.pause);
    el["status-text"].textContent = m.state === "on" ? "Playing" : m.state;
    el.top.hidden = el.pill.hidden && el.status.hidden;

    el.dot1.style.background = `rgb(${p.c1.join(",")})`;
    el.dot2.style.background = `rgb(${p.c2.join(",")})`;
    if (p.c3) el.dot3.style.background = `rgb(${p.c3.join(",")})`;
    el.dot1.hidden = p.dots < 1;
    el.dot2.hidden = p.dots < 2;
    el.dot3.hidden = p.dots < 3;
    el.swatches.hidden = !c.show_swatches || p.dots < 1;

    el.toggle.hidden = !m.canToggle;
    el.prev.hidden = !m.canPrev;
    el.next.hidden = !m.canNext;
    el["toggle-icon"].setAttribute("d", playing ? ICON.pause : ICON.play);
    el.toggle.setAttribute("aria-label", playing ? "Pause" : "Play");
    el.shuffle.hidden = !c.show_shuffle_repeat || !m.canShuffle;
    el.shuffle.classList.toggle("active", m.shuffle);
    el.shuffle.setAttribute("aria-pressed", String(m.shuffle));
    el.repeat.hidden = !c.show_shuffle_repeat || !m.canRepeat;
    el.repeat.classList.toggle("active", m.repeat !== "off");
    el["repeat-icon"].setAttribute("d", m.repeat === "one" ? ICON.repeatOne : ICON.repeat);
    el.repeat.setAttribute("aria-label", `Repeat: ${m.repeat}`);
    const anyControl = m.canToggle || m.canPrev || m.canNext || !el.shuffle.hidden || !el.repeat.hidden;
    el.controls.hidden = !c.show_controls || !anyControl;
    el.bottom.hidden = (el.swatches.hidden || mini) && el.controls.hidden;

    el.volume.hidden = !c.show_volume || !m.canVolume;
    el.mute.hidden = !m.canMute;
    el["mute-icon"].setAttribute("d", m.muted ? ICON.muted : ICON.volume);
    el.mute.setAttribute("aria-label", m.muted ? "Unmute" : "Mute");
    if (!this._dragging) el.level.value = String(Math.round(m.volume * 100));

    el.progress.classList.toggle("seekable", m.canSeek);
    this._tick();
  }

  // Progress between state updates: the player reports a position and when
  // it was taken, so while playing the bar is that plus the time since.
  _tick() {
    if (!this._built || !this._m) return;
    const m = this._m;
    const el = this._el;
    const show = this._config.show_progress && !m.missing && !m.idle && m.duration > 0;
    el.progress.hidden = !show;
    if (!show) return;
    let pos = m.position;
    if (m.state === "playing" && m.positionAt) {
      const since = (Date.now() - new Date(m.positionAt).getTime()) / 1000;
      if (Number.isFinite(since) && since > 0) pos += since;
    }
    pos = Math.min(Math.max(pos, 0), m.duration);
    el.fill.style.width = `${(pos / m.duration) * 100}%`;
    el.pos.textContent = fmtTime(pos);
    el.dur.textContent = fmtTime(m.duration);
  }
}

if (globalThis.customElements && !customElements.get("album-glow-card-editor")) {
  customElements.define("album-glow-card-editor", AlbumGlowCardEditor);
}

if (globalThis.customElements && !customElements.get("album-glow-card")) {
  customElements.define("album-glow-card", AlbumGlowCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "album-glow-card",
    name: "Album Glow Card",
    description: "Now-playing card with a blurred cover backdrop and accents picked from the album art.",
    preview: true,
    documentationURL: "https://github.com/VagueDustin/album-glow-card",
  });
  console.info(`%c album-glow-card %c ${VERSION} `, "background:#82aaff;color:#14141a", "");
}
