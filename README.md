# Album Glow Card

A now-playing card for [Home Assistant](https://www.home-assistant.io/) that takes its colours from the album cover. A blurred copy of the cover sits behind the card, and the artist line, source pill, progress bar, play button and swatches use up to three colours picked from the art.

![Four album-glow-cards, each coloured from its own cover](docs/screenshot.jpg)

*The covers in the screenshot are drawings made for the demo page.*

- Works with any `media_player` entity.
- Picks up to three colours from the cover, in the browser. No integration, sensor or server-side script is needed.
- Progress bar that keeps moving between state updates. Click it to seek, if the player supports seeking.
- Play/pause, previous and next appear only when the player supports them.
- Optional volume slider and mute button.
- Full and compact layouts.
- Visual editor.
- One JavaScript file with no dependencies.

## How the colours are picked

Most media cards take one "vibrant" swatch from a quantised palette. That goes wrong in two ways. On dark art a speck of near-black can win, because a colour like `#020001` counts as fully saturated in HSL, and once it is brightened for display it comes out neon. And ranking by vividness alone ignores how much of the cover a colour covers, so a small bright detail can beat the colour the cover is plainly about.

This card picks by region instead:

1. Pixels too grey or too dark to name a colour are left out. The cuts are on chroma and lightness in [Oklab](https://bottosson.github.io/posts/oklab/), a colour space built to match how the eye judges colour.
2. The rest are grouped with k-means clustering in Oklab (16 clusters, fixed seed).
3. Clusters within 30° of hue of each other are merged, so light red and dark red are one colour and don't take two of the three slots.
4. A colour's area counts only where it forms connected blobs of at least 0.09% of the cover. Grain, noise and scattered specks add nothing, however many there are.
5. Colours are ranked by that area times their average chroma. A colour must cover at least 0.5% of the cover to be picked.

If no colour is found, the card looks once more with a lower lightness cut, so deep navy and purple covers still get their colour. If that finds nothing either, the cover is black, white or grey, and the card uses a light neutral tint that keeps the cover's warm or cool lean.

Picked colours are then adjusted to stay readable on the dark card: lightness is kept between 0.58 and 0.82 and saturation at 0.45 or more (HLS).

The cover is read at up to 640 pixels a side. Picking takes roughly 20 to 60 ms on a desktop and runs in short slices, so the page stays responsive. Results are cached by image URL, so the picker runs once per cover, not on every state update. A given cover always gives the same colours.

## Install

### HACS (custom repository)

1. In Home Assistant, open **HACS**.
2. Open the menu (⋮) and choose **Custom repositories**.
3. Enter `https://github.com/VagueDustin/album-glow-card`, choose the type **Dashboard**, and select **Add**.
4. Find **Album Glow Card** in HACS and select **Download**.
5. Reload the browser when asked.

HACS adds the dashboard resource for you.

### Manual

1. Download `album-glow-card.js` from this repository.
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

With every option:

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

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `entity` | string | required | The `media_player` entity to show. |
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
| `palette_entity` | string | none | Take the colours from this entity instead of picking them in the browser. See below. |

Clicking the cover opens the entity's more-info dialog.

### Colours from a sensor

If you already work out cover colours on the server, for example to drive lights, set `palette_entity` and the card uses those colours so the two always match. The entity needs these attributes:

| Attribute | Value |
| --- | --- |
| `rgb_color` | `[r, g, b]`, the main colour. Required. |
| `rgb_color2` | `[r, g, b]`, the second colour. Optional. |
| `rgb_color3` | `[r, g, b]`, the third colour. Optional. |

The colours are used as given. If `rgb_color` is missing, the card uses `fallback_color`.

## Good to know

- **Covers from other sites.** Home Assistant serves most covers itself, and those always work. A few integrations hand the browser a cover URL on another site. The cover still shows, but the browser lets the card read its pixels only if that site allows it (CORS). If it does not, the card uses `fallback_color`.
- **While a new cover loads**, the card keeps the last cover's colours, then changes to the new ones.
- **The card is always dark**, whatever the dashboard theme, so the cover's colours have something to glow against.
- **Labels are in English** ("Playing", "Paused", "Nothing playing").

## Develop

There is no build step. `album-glow-card.js` is the source and the file Home Assistant loads.

```sh
node --test            # picker tests
node demo/serve.mjs    # demo page at http://localhost:8377/demo/
```

The demo page runs the card outside Home Assistant against a mocked `hass` object, in every state. Drop an image on the page to try your own cover.

## Licence

[MIT](LICENSE)
