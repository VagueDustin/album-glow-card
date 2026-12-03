<div align="center">

# Album Glow Card

**A now-playing card for Home Assistant that takes its colours from the album cover.**

[![HACS: Custom](https://img.shields.io/badge/HACS-Custom-41BDF5?style=for-the-badge&logo=homeassistantcommunitystore&logoColor=white)](https://hacs.xyz/)
[![Version](https://img.shields.io/github/package-json/v/VagueDustin/album-glow-card?style=for-the-badge&label=version&color=d9534f)](https://github.com/VagueDustin/album-glow-card/blob/main/package.json)
[![Tests](https://img.shields.io/github/actions/workflow/status/VagueDustin/album-glow-card/test.yml?style=for-the-badge&label=tests)](https://github.com/VagueDustin/album-glow-card/actions/workflows/test.yml)
[![Licence: MIT](https://img.shields.io/github/license/VagueDustin/album-glow-card?style=for-the-badge&color=59cec2)](LICENSE)

[![Open your Home Assistant instance and open this repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=VagueDustin&repository=album-glow-card&category=plugin)

[Install](#install) · [Use](#use) · [Options](#options) · [How the colours are picked](#how-the-colours-are-picked) · [Questions](#questions) · [Develop](#develop)

<br>

<img src="docs/hero.jpg" alt="Four album-glow-cards, each coloured from its own cover" width="860">

<sub>The covers in these screenshots are drawings made for the demo page.</sub>

</div>

<br>

A blurred copy of the cover sits behind the card. The artist line, source pill, progress bar, play button and swatches use up to three colours picked from the art. The picking happens in the browser, so there is nothing to set up beyond the card itself.

## Features

| | |
| --- | --- |
| 🎨 **Three colours from the cover** | Picked by area and vividness, not a single "vibrant" swatch. See [how](#how-the-colours-are-picked). |
| 🖼️ **Blurred cover backdrop** | With a colour wash and a dark floor, so text stays readable on any cover. Blur and darkness are adjustable. |
| 🔌 **Any `media_player`** | No integration, sensor or server-side script needed. |
| ⏱️ **Live progress bar** | Keeps moving between state updates. Click it to seek, if the player supports seeking. |
| ⏯️ **Only the controls that work** | Play/pause, previous and next appear only when the player supports them. |
| 🔊 **Optional volume** | A slider, plus a mute button if the player supports muting. |
| 📐 **Two layouts** | Full, with a large cover, and compact, with a small cover beside the text. |
| 🧰 **Visual editor** | Every option can be set from the dashboard editor. |
| 📦 **One file** | No dependencies and no build step. |

## Screenshots

<div align="center">

### Colours that follow the cover

<img src="docs/picker.jpg" alt="Three cards: a sunset cover with pink, purple and gold; a black cover with a red flame; a greyscale cover" width="860">

<sub>Left: three colours from one cover. Middle: a black cover with pink specks, where the specks are ignored and the red wins. Right: a greyscale cover gets a neutral tint, not an invented hue.</sub>

### Compact layout

<img src="docs/compact.jpg" alt="Three compact cards, one with a volume slider and one with the swatches and source pill hidden" width="860">

### No artwork, idle and unavailable

<img src="docs/states.jpg" alt="Cards for a player with no artwork, an idle player and an unavailable player" width="860">

<sub>With no cover the card uses <code>fallback_color</code>.</sub>

</div>

## Install

### HACS (recommended)

[![Open your Home Assistant instance and open this repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=VagueDustin&repository=album-glow-card&category=plugin)

Select the button above, or add the repository by hand:

1. In Home Assistant, open **HACS**.
2. Open the menu (⋮) and choose **Custom repositories**.
3. Enter `https://github.com/VagueDustin/album-glow-card`, choose the type **Dashboard**, and select **Add**.
4. Find **Album Glow Card** in HACS and select **Download**.
5. Reload the browser when asked.

HACS adds the dashboard resource for you.

### Manual

1. Download [`album-glow-card.js`](album-glow-card.js) from this repository.
2. Copy it to the `www` folder inside your Home Assistant config folder (create `www` if it is not there).
3. Go to **Settings → Dashboards**, open the menu (⋮), and choose **Resources**.
4. Add a resource with the URL `/local/album-glow-card.js` and the type **JavaScript module**.
5. Reload the browser.

## Use

Add the card from the dashboard's card picker (search for "Album Glow"), or in YAML:

```yaml
type: custom:album-glow-card
entity: media_player.living_room
```

<details>
<summary><b>Example: compact card with volume</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.kitchen
compact: true
show_volume: true
show_swatches: false
```

</details>

<details>
<summary><b>Example: sharper, brighter backdrop</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.living_room
blur: 12
darkness: 0.25
```

</details>

<details>
<summary><b>Example: every option</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.living_room
compact: false
show_source: true
show_state: true
show_swatches: true
show_progress: true
show_controls: true
show_volume: false
blur: 36
darkness: 0.45
fallback_color: "#82aaff"
palette_entity: sensor.cover_palette
```

</details>

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `entity` | string | **required** | The `media_player` entity to show. |
| `compact` | boolean | `false` | Small cover beside the text, for a shorter card. |
| `show_source` | boolean | `true` | Show the pill with the app or source name (`app_name`, or `source` if there is none). |
| `show_state` | boolean | `true` | Show "Playing" or "Paused" at the top right. |
| `show_swatches` | boolean | `true` | Show a dot for each colour picked from the cover. |
| `show_progress` | boolean | `true` | Show the progress bar and times. It appears only when the player reports a duration. |
| `show_controls` | boolean | `true` | Show play/pause, previous and next. Each button appears only if the player supports it. |
| `show_volume` | boolean | `false` | Show a volume slider, and a mute button if the player supports muting. |
| `blur` | number | `36` | Blur of the cover backdrop, in pixels. `0` shows the cover sharp. |
| `darkness` | number | `0.45` | How much the backdrop is darkened, from `0` (not at all) to `1` (black). |
| `fallback_color` | colour | `"#82aaff"` | Accent used when there is no cover or its colours can't be read. A hex string, or a list such as `[130, 170, 255]`. |
| `palette_entity` | string | none | Take the colours from this entity instead of picking them in the browser. See [below](#colours-from-a-sensor). |

Clicking the cover opens the entity's more-info dialog.

### Colours from a sensor

If you already work out cover colours on the server, for example to drive lights, set `palette_entity` and the card uses those colours, so the two always match. The entity needs these attributes:

| Attribute | Value |
| --- | --- |
| `rgb_color` | `[r, g, b]`, the main colour. Required. |
| `rgb_color2` | `[r, g, b]`, the second colour. Optional. |
| `rgb_color3` | `[r, g, b]`, the third colour. Optional. |

The colours are used as given. If `rgb_color` is missing, the card uses `fallback_color`.

## How the colours are picked

Most media cards take one "vibrant" swatch from a quantised palette. That goes wrong in two ways:

- **Specks win on dark art.** A colour like `#020001` counts as fully saturated in HSL. Once it is brightened for display, a near-black cover comes out neon.
- **Area is ignored.** Ranking by vividness alone lets a small bright detail beat the colour the cover is plainly about.

This card picks by region instead:

| Step | What happens |
| --- | --- |
| **1. Filter** | Pixels too grey or too dark to name a colour are left out. The cuts are on chroma and lightness in [Oklab](https://bottosson.github.io/posts/oklab/), a colour space built to match how the eye judges colour. |
| **2. Cluster** | The rest are grouped with k-means clustering in Oklab (16 clusters, fixed seed). |
| **3. Merge** | Clusters within 30° of hue of each other become one colour, so light red and dark red don't take two of the three slots. |
| **4. Drop specks** | A colour's area counts only where it forms connected blobs of at least 0.09% of the cover. Grain, noise and scattered specks add nothing, however many there are. |
| **5. Rank** | Colours are ranked by that area times their average chroma. A colour must cover at least 0.5% of the cover to be picked. |

Two fallbacks follow:

- **Dark covers.** If no colour is found, the card looks once more with a lower lightness cut, so deep navy and purple covers still get their colour.
- **Black, white and grey covers.** If that finds nothing either, the card uses a light neutral tint that keeps the cover's warm or cool lean.

Picked colours are then adjusted to stay readable on the dark card: lightness is kept between 0.58 and 0.82, and saturation at 0.45 or more (HLS).

**Cost.** The cover is read at up to 640 pixels a side. Picking takes roughly 20 to 60 ms on a desktop and runs in short slices, so the page stays responsive. Results are cached by image URL, so the picker runs once per cover, not on every state update. A given cover always gives the same colours.

## Questions

<details>
<summary><b>The cover shows, but the card stays on the fallback colour</b></summary>

Home Assistant serves most covers itself, and those always work. A few integrations hand the browser a cover URL on another site. The cover still shows, but the browser lets the card read its pixels only if that site allows it (CORS). If it does not, the card uses `fallback_color`.

</details>

<details>
<summary><b>The colours change a moment after the track does</b></summary>

While a new cover loads, the card keeps the last cover's colours, then fades to the new ones. This avoids a flash of the fallback colour between tracks.

</details>

<details>
<summary><b>Can the card follow my light or dark theme?</b></summary>

No. The card is always dark, whatever the dashboard theme, so the cover's colours have something to glow against.

</details>

<details>
<summary><b>Can it drive my lights from the cover colours?</b></summary>

No. A card runs only while a browser has the dashboard open, so it is the wrong place for that. If you pick colours on the server for your lights, point `palette_entity` at that sensor and the card will match them.

</details>

<details>
<summary><b>Is it translated?</b></summary>

Not yet. The labels ("Playing", "Paused", "Nothing playing") are in English.

</details>

## Develop

There is no build step. [`album-glow-card.js`](album-glow-card.js) is both the source and the file Home Assistant loads. The colour picker is the first half of the file and has no browser dependencies, so the tests run it directly under Node.

```sh
node --test            # picker tests
node demo/serve.mjs    # demo page at http://localhost:8377/demo/
```

The demo page runs the card outside Home Assistant against a mocked `hass` object, in every state. Drop an image on the page to try your own cover.

Bug reports and pull requests are welcome. For a colour that looks wrong, please attach the cover.

## Licence

[MIT](LICENSE) © Dustin Szabo
