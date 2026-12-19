# Consculpta

Interactive evolution of 3D sculptures from formulas over simplex noise, raymarched in WebGL 2.

<p align="center"><img src="docs/images/specimen-01.png" alt="A Consculpta specimen: a porous, bubbly sphere of noise sculpture in iridescent green, pink, yellow and blue on black" width="560"></p>

- **Live site:** https://carlok.github.io/consculpta/
- **Licence:** [Apache-2.0](LICENSE)

## About

Each sculpture is the region where a formula over [3D simplex noise](https://en.wikipedia.org/wiki/Simplex_noise) rises above an [iso level](https://en.wikipedia.org/wiki/Isosurface) inside a sphere, cube or drum. Formulas are trees of noise, trigonometry and space transforms (twist, mirror, rotate, warp). Every offspring changes its parent's tree by tweaking a number, swapping a function, grafting a new branch, wrapping a node or cutting one out. About one offspring in twelve switches to strands: thin filaments traced where the formula's surface crosses a rotated copy of itself. The page evaluates each formula on 520 sample points to normalise it, estimate a safe [raymarching](https://iquilezles.org/articles/raymarchingdf/) step and throw out empty or solid results before anything is compiled.

[Simplex noise](https://github.com/stegu/webgl-noise) by Ian McEwan, Ashima Arts and Stefan Gustavson ([MIT](https://opensource.org/license/MIT)). Colours use Inigo Quilez's [cosine palettes](https://iquilezles.org/articles/palettes/). Shader code exports a standalone [Shadertoy](https://www.shadertoy.com/) shader with the formula compiled in.

## How to use

Open the [live site](https://carlok.github.io/consculpta/) in a WebGL 2 browser. The main stage shows the current parent specimen; drag to orbit; click the stage (or hold ⌘/Ctrl) and scroll to zoom, or pinch on a trackpad or touch screen. On touch screens, drag two fingers up or down to tilt.

1. **Breed** — Each litter has six offspring. Click one to adopt it as the new parent (generation counter increases). Use **New litter** to regenerate the litter without changing the parent, or adjust **Mutation** and breed again after adopting.
   Rest the pointer on a thumbnail (long-press on a touch screen) to preview it on the main stage first. The strip of chips under the stage lists your last ten parents; click one to go back to it.
2. **Kept specimens** — Press **Keep** to pin the current parent on the shelf. When the shelf is non-empty, some offspring crossbreed with a kept formula.
3. **Genome** — The genome panel (open by default; closing it is remembered) lets you edit the formula, scalars, and palette (or pick one of the palette presets), or paste a genome code and **Load**. **Copy link** gives a URL that opens the current specimen for anyone.
4. **Export** — **Shader code** opens a sheet with a Shadertoy-ready GLSL export; **Snapshot** renders a high-resolution PNG from the current camera. **3D model** builds a closed triangle mesh and saves it as STL or OBJ, in millimetres, for 3D printing or CAD. It keeps only the largest piece unless you ask for all of them, and tells you about loose pieces, sealed hollows and very large meshes. Colours are not included.
5. **Large view** — On wide screens, **Large view** toggles a wider main stage versus giving the litter grid more room in the layout. On a first visit with no saved preference, it starts **off**. Your choice is stored in this browser (`localStorage` key `nsb.big`).
6. **Undo and shortcuts** — **Undo** / **Redo** step through parents; most actions also show an Undo button in the toast. Press `?` for the keyboard shortcuts (`1`–`6` adopt, `N` new litter, `K` keep, `Z` undo).
7. **Theme** — The footer switch picks System, Light or Dark; the choice is stored as `nsb.theme`.
8. **Sound** (experimental) — The speaker icon on the stage (or `A`) plays music generated from the specimen. The genome sets key, mode, pace and the band: a sphere plays vibraphone over a bowed-vibraphone drone with hand chimes, a cube marimba over pipe organ with kalimba, a drum kalimba over wine glasses with harp and frame drum; shells arpeggiate on harp, contours tap a slit drum, strands play glockenspiel with wind chimes, and a gong marks each new parent. Symmetry adds echo, warps add chorus, and gloss sets the size of the room. The melody is read off the sculpture itself: rings around it are sampled across the side facing you, so solid parts play and gaps rest, the top sings high and the bottom plays bass. Spin turns the phrase with the view; Morph changes it exactly as the shape flows. On by default: browsers block sound until you interact, so it starts with your first click, tap or key press. The speaker icon or `A` turns it off, and that choice is remembered (`nsb.sound`); volume is stored as `nsb.vol`. Instruments are samples from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0, thanks to Versilian Studios), served with the site and loaded only when you turn Sound on.
9. **AI breeder** (optional) — Off by default. Turn it on to let a configured model rank litters or suggest offspring. You choose the provider (Anthropic API or an OpenAI-compatible endpoint), model, and API key in the settings panel.

## Privacy and API keys

Consculpta has **no backend**. The app runs entirely in your browser.

- **API keys** live in page memory while you use the site. They are written to `localStorage` only if you tick **Remember the key on this device** (`nsb.keys`); otherwise they are cleared when you leave or reload.
- **Requests** go **directly** from your browser to the endpoint you configure (Anthropic API or an OpenAI-compatible base URL). Keys are not sent to the Consculpta repository, GitHub Pages, or any project server.
- **Logging** — The app does not log API keys or model responses to a remote service. Provider traffic is between you and that provider under their terms.

Other preferences (genome, current litter, recent parents for Undo, shelf, mutation rate, layout, theme, snapshot and 3D model options, AI settings without keys) may be stored locally under `nsb.v3`, `nsb.ai`, `nsb.snap`, `nsb.mesh`, `nsb.theme`, and related keys so you can resume a session.

## Development

```bash
npm ci
npm run check    # lint, typecheck, legacy bundles, GLSL check, coverage (CI + Pages)
npm run e2e      # Playwright smoke tests (separate CI job; needs chromium)
npm run dev      # Vite dev server (refactored shell under src/)
npm run build:engine   # refresh legacy/engine.bundle.js for the live page
```

The Pages deployment serves root `index.html`, `legacy/`, and vendored assets. See [CONTRIBUTING.md](CONTRIBUTING.md), [AGENT.md](AGENT.md) (for coding agents), and [docs/DECISIONS.md](docs/DECISIONS.md) for maintainer decisions. To report security vulnerabilities privately, see [SECURITY.md](SECURITY.md)—do not open public issues for them.

---

© 2026 carlok
