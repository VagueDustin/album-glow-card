<div align="center">

# Album Glow Card

**A now-playing card for Home Assistant that takes its colours from the album cover.**

[![Home Assistant Marketplace: custom repository](https://img.shields.io/badge/Marketplace-Custom_repository-41BDF5?style=for-the-badge&logo=homeassistant&logoColor=white)](https://www.home-assistant.io/integrations/marketplace/)
[![Version](https://img.shields.io/github/package-json/v/VagueDustin/album-glow-card?style=for-the-badge&label=version&color=d9534f)](https://github.com/VagueDustin/album-glow-card/blob/main/package.json)
[![Tests](https://img.shields.io/github/actions/workflow/status/VagueDustin/album-glow-card/test.yml?style=for-the-badge&label=tests)](https://github.com/VagueDustin/album-glow-card/actions/workflows/test.yml)
[![Licence: MIT](https://img.shields.io/github/license/VagueDustin/album-glow-card?style=for-the-badge&color=59cec2)](LICENSE)

[![Open this repository in the Marketplace on your Home Assistant.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=VagueDustin&repository=album-glow-card&category=plugin)

[Install](#install) · [Use](#use) · [Options](#options) · [How the colours are picked](#how-the-colours-are-picked) · [Questions](#questions) · [Develop](#develop)

<br>

<img src="docs/now-playing.jpg" alt="The same track in the full, compact and mini layouts, on the dark and light themes" width="860">

<sub>One track in the full, compact and mini layouts, on the dark and light themes.</sub>

</div>

<br>

A blurred copy of the cover sits behind the card. The artist and album lines, progress bar, play button, glow and swatches use up to three colours picked from the art. The picking happens in the browser, so there is nothing to set up beyond the card itself.

## Features

| | |
| --- | --- |
| 🎨 **Three colours from the cover** | Picked by area and vividness, not a single "vibrant" swatch. See [how](#how-the-colours-are-picked). |
| 🖼️ **Blurred cover backdrop** | With a colour wash and a dark floor, so text stays readable on any cover. Blur and darkness are adjustable. |
| 🔌 **Any `media_player`** | No integration, sensor or server-side script needed. |
| ⏱️ **Live progress bar** | Keeps moving between state updates. Click it to seek, if the player supports seeking. |
| ⏯️ **Only the controls that work** | Play/pause, previous and next appear only when the player supports them. |
| 🔊 **Optional volume** | A slider, plus a mute button if the player supports muting. |
| 📐 **Three layouts** | Full, with a large cover; compact, with a small cover beside the text; and mini, a single row. |
| 🌗 **Dark and light themes** | Or follow the dashboard's own theme. |
| 🔀 **Shuffle and repeat** | Optional buttons, shown when the player supports them. |
| 🧰 **Visual editor** | Every option can be set from the dashboard editor. |
| 📦 **One file** | No dependencies and no build step. |

## Screenshots

<div align="center">

<sub>The covers in the screenshots below are drawings made for the demo page.</sub>

### A different palette for every cover

<img src="docs/hero.jpg" alt="Four cards, each coloured from its own cover" width="860">

### Colours that follow the cover

<img src="docs/picker.jpg" alt="Three cards: a sunset cover with pink, purple and gold; a black cover with a red flame; a greyscale cover" width="860">

<sub>Left: three colours from one cover. Middle: a black cover with pink specks, where the specks are ignored and the red wins. Right: a greyscale cover gets a neutral tint, not an invented hue.</sub>

### Compact and mini layouts

<img src="docs/layouts.jpg" alt="Two compact cards, one with shuffle and repeat and one with a volume slider, and three one-row mini cards" width="860">

### Light theme

<img src="docs/light.jpg" alt="Full, compact and mini cards on the light theme" width="860">

<sub>On the light theme the picked colours are darkened so they still read as text.</sub>

### No artwork, idle and unavailable

<img src="docs/states.jpg" alt="Cards for a player with no artwork, an idle player and an unavailable player" width="860">

<sub>With no cover the card uses <code>fallback_color</code>.</sub>

</div>

## Install

### Marketplace (recommended)

For Home Assistant 2026.11 or newer, where the Marketplace is built in.

[![Open this repository in the Marketplace on your Home Assistant.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=VagueDustin&repository=album-glow-card&category=plugin)

Select the button above, or add the repository by hand:

1. Go to **Settings** > **Marketplace**.
2. In the upper-right corner, select **Add from link**.
3. Under **GitHub link**, enter `https://github.com/VagueDustin/album-glow-card`, then select **Add**.
4. If you are asked for a type, choose the one for dashboards, then select **Add** again.
5. Open **Album Glow Card**, select **Install**, check the version, then select **Install** again.
6. Reload the browser.

The Marketplace adds the dashboard resource for you. If you manage dashboard resources in YAML, it shows you the line to add instead.

### HACS

For Home Assistant 2026.10 or older. The Marketplace replaced HACS in 2026.11, and HACS can't be installed on newer versions.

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
layout: compact
show_volume: true
show_swatches: false
```

</details>

<details>
<summary><b>Example: one-row card that hides when nothing is playing</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.kitchen
layout: mini
hide_when_idle: true
```

</details>

<details>
<summary><b>Example: follow the dashboard theme, with shuffle and repeat</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.living_room
theme: auto
show_shuffle_repeat: true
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
<summary><b>Example: every option, with its default</b></summary>

```yaml
type: custom:album-glow-card
entity: media_player.living_room
name: ""
layout: full
theme: dark
accent: primary
cover_action: more-info
hide_when_idle: false
show_source: true
show_state: true
show_album: true
show_swatches: true
show_progress: true
show_controls: true
show_shuffle_repeat: false
show_volume: false
blur: 36
darkness: 0.45
glow: 0.5
cover_radius: 12
cover_size: 84
fallback_color: "#82aaff"
palette_entity: ""
cover_entity: ""
cover_url: ""
```

</details>

## Options

**Basics**

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `entity` | string | **required** | The `media_player` entity to show. |
| `name` | string | player's name | Shown in place of the player's name when nothing is playing or the track has no title. |
| `layout` | string | `full` | `full` has a large cover. `compact` puts a small cover beside the text. `mini` is one row: cover, title, artist, play/pause and next, with the progress as a line along the bottom edge. |
| `theme` | string | `dark` | `dark`, `light`, or `auto` to follow the dashboard's theme. |
| `hide_when_idle` | boolean | `false` | Hide the card while nothing is playing. It stays visible in the dashboard editor. |

**What to show**

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `show_source` | boolean | `true` | Show the pill with the app or source name (`app_name`, or `source` if there is none). |
| `show_state` | boolean | `true` | Show "Playing" or "Paused" at the top right. |
| `show_album` | boolean | `true` | Show the album line under the artist. |
| `show_swatches` | boolean | `true` | Show a dot for each colour picked from the cover. |
| `show_progress` | boolean | `true` | Show the progress bar and times. It appears only when the player reports a duration. Click the bar to seek, if the player supports seeking. |
| `show_controls` | boolean | `true` | Show play/pause, previous and next. Each button appears only if the player supports it. |
| `show_shuffle_repeat` | boolean | `false` | Show shuffle and repeat buttons, if the player supports them. Repeat steps through off, all and one. |
| `show_volume` | boolean | `false` | Show a volume slider, and a mute button if the player supports muting. |

The mini layout never shows the source pill, playing state, album, swatches, previous, shuffle, repeat or volume.

**Look**

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `accent` | string | `primary` | Which of the cover's colours leads: `primary`, `secondary` or `tertiary`. If the cover has fewer colours, the first is used. |
| `blur` | number | `36` | Blur of the cover backdrop, in pixels. `0` shows the cover sharp. |
| `darkness` | number | `0.45` | How much the backdrop is darkened, from `0` (not at all) to `1` (black). On the light theme it lightens the backdrop instead. |
| `glow` | number | `0.5` | Strength of the coloured glow around the card, from `0` (none) to `1`. |
| `cover_radius` | number | `12` | Corner radius of the cover, in pixels. Half of `cover_size` or more makes the compact cover a circle. The mini layout uses at most 8. |
| `cover_size` | number | `84` | Width of the cover in the compact layout, in pixels (40 to 240). |
| `fallback_color` | colour | `"#82aaff"` | Accent used when there is no cover or its colours can't be read. A hex string, or a list such as `[130, 170, 255]`. |

**Behaviour**

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `cover_action` | string | `more-info` | What clicking the cover does: `more-info` opens the entity's dialog, `play-pause` toggles playback, `none` does nothing. |
| `palette_entity` | string | none | Take the colours from this entity instead of picking them in the browser. See [below](#colours-from-a-sensor). |
| `cover_entity` | string | none | Show this entity's picture instead of the player's. See [below](#cover-from-somewhere-else). |
| `cover_url` | string | none | Show the image at this address instead of the player's picture. See [below](#cover-from-somewhere-else). |

`compact: true` from version 0.1 still works and means `layout: compact`.

### Colours from a sensor

If you already work out cover colours on the server, for example to drive lights, set `palette_entity` and the card uses those colours, so the two always match. The entity needs these attributes:

| Attribute | Value |
| --- | --- |
| `rgb_color` | `[r, g, b]`, the main colour. Required. |
| `rgb_color2` | `[r, g, b]`, the second colour. Optional. |
| `rgb_color3` | `[r, g, b]`, the third colour. Optional. |

The colours are used as given, except that text drawn in a colour too dark to read is lightened (see [Text](#how-the-colours-are-picked)). If `rgb_color` is missing, the card uses `fallback_color`.

### Cover from somewhere else

By default the card shows the player's own picture. Two options change that, for players that report no artwork, low-quality artwork, or artwork your browser can't reach.

| Option | What the card shows | When it is fetched again |
| --- | --- | --- |
| `cover_url` | The image at a fixed address: a path on your Home Assistant such as `/local/cover.png`, or a full URL. | When the track changes (title, artist, album or content id). If `palette_entity` is set, also whenever that entity's state or attributes change. |
| `cover_entity` | The picture of another entity, such as an image or camera entity. | When that entity's state changes, or its picture address does. |

If both are set, `cover_url` wins. If `cover_entity` has no picture, the card uses the player's.

```yaml
type: custom:album-glow-card
entity: media_player.living_room
cover_url: /local/cover.png
```

- The backdrop and the colours come from the image that is shown, unless `palette_entity` supplies the colours.
- To fetch a fixed address again, the card adds an `agc` parameter to it. An address that already has a query string keeps it.
- The new image is loaded out of sight and swapped in when it is ready, so fetching an unchanged picture again doesn't make the card blink.
- With `cover_url` and no `palette_entity`, the card fetches the image as soon as the track changes. If the file is written a moment later, the card can show the previous picture until the next track. Use `cover_entity` with an image entity, or set `palette_entity` to a sensor that updates after the file is written, to avoid this.
- A full URL on another site must allow cross-origin reading for the colours to be picked from it. If it doesn't, the image still shows and the card uses `fallback_color`.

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
- **Covers with one colour.** The second colour is the cover's own neutral tone when lit greys or whites cover at least 2% of it, such as the silver on a black, silver and red cover. Otherwise it is a deeper shade of the one colour, so an all-red cover gets a dark red, not a white it doesn't have.

Picked colours are then adjusted to stay readable on the dark card: lightness is kept between 0.58 and 0.82, and saturation at 0.45 or more (HLS).

**Text.** The source pill and the playing state are drawn in white (dark grey on the light theme), so they read on any cover. The artist and album lines keep the cover's colours, but on the dark theme a colour darker than Oklab lightness 0.70 is lightened to that for the text, with its hue unchanged. That gives at least 4.5:1 contrast. The swatches, glow, progress bar and play button keep the colour as it is.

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

Yes. Set `theme: auto`. The default is `dark` whatever the dashboard theme, because the cover's colours glow best against a dark card.

</details>

<details>
<summary><b>A black-and-white cover gives a white accent</b></summary>

That is intended. A cover with no colour gets a near-white accent on the dark theme (near-black on the light one), tinted slightly warm or cool to match the cover, so the card looks monochrome and not washed out.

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
