# Zerathyne · a grimoire of agent skills

**Live: [skills.saradhi.dev](https://skills.saradhi.dev)**

<a href="docs/demo.mp4"><img src="docs/demo.webp" alt="Zerathyne floats in a lava cavern. A spellbook opens and a torn parchment page with the Grill Me skill grows out of it, then a second book opens to the Review skill." width="800"></a>

<sub>Click the preview for the full-quality MP4.</sub>

A hellfire valkyrie floats in a lava-lit cavern, surrounded by four spellbooks. Each book holds a real **AI agent skill**, a `SKILL.md` file of the kind Claude Code and other coding agents load as instructions. Click a book and it flies open, and a torn parchment page grows out of it with:

- a one-line "ancient" summary in red, which inks in letter by letter and can be **voiced** in a whispered, reverberant voice;
- the skill itself, rendered from its markdown (in full, or as an excerpt for long skills);
- **Copy markdown** and **Download .md** buttons that give you the complete, unmodified `SKILL.md`, with its source link and MIT notice, ready to drop into your agent's skills folder.

It's a playful way to browse and share good agent skills. Everything runs in the browser with [three.js](https://threejs.org), and there is no backend.

## The skills

| Book (wide layout) | Skill | What it does | Author | Source |
|---|---|---|---|---|
| Upper left | **grill-me** (+ grilling) | Interviews you relentlessly until a plan or design holds up | Matt Pocock | [mattpocock/skills](https://github.com/mattpocock/skills) |
| Lower left | **emil-design-eng** | Design engineering and motion principles for UI | Emil Kowalski | [emilkowalski/skills](https://github.com/emilkowalski/skills) |
| Upper right | **review** | Structured pre-landing code review | Garry Tan | [garrytan/gstack](https://github.com/garrytan/gstack) |
| Lower right | **how** | Explains how a part of a codebase works | Lauren Tan | [backnotprop/pstack](https://github.com/backnotprop/pstack) |

All four are MIT-licensed. The files in [`public/skills/`](public/skills) are copied unmodified, and their license texts are in [`public/skills/licenses/`](public/skills/licenses). The red one-liners are original to this project.

**To change the skills**, edit [`src/skills.ts`](src/skills.ts). Each entry lists the markdown file(s), the license, the red line and the excerpt rules (`full`, chosen `sections`, or an `outline` of headings).

## How it works

- **Runtime rigging.** The character model ships as a single static mesh with no skeleton. [`src/character/rig.ts`](src/character/rig.ts) holds hand-placed joints, and [`skinning.ts`](src/character/skinning.ts) computes skin weights in the browser from each vertex's distance to the bone segments. It also cuts the fused triangles that joined her arms to her cloth and hair.
- **Procedural animation.** [`animations.ts`](src/character/animations.ts) builds every pose from sine waves and aimed limbs, with no keyframes. The site uses `float`. You can try `idle`, `walk`, `wave`, `cast` and `power` from the browser console with `zerathyne.play('wave')`.
- **Folding books.** The book model is an *open* book. A vertex shader in [`books.ts`](src/books.ts) squeezes its pages around the spine to close it, and animating that factor opens it.
- **Camera choreography.** When a book opens, the camera flies to a pose solved from the window's aspect ratio, so the page, the open book and Zerathyne each get their own part of the screen. [`layout.ts`](src/layout.ts) keeps the page size and the camera in agreement.
- **Voice.** [`voice.ts`](src/voice.ts) plays pre-generated clips through Web Audio with a slight pitch drop, a synthetic stone-hall reverb and a whispered high-passed double. The red text re-inks in time with the clip.

### Layouts

- **Wide screens:** two books on each side of her. The opened book's page appears on that book's side at 90% of the screen height.
- **Phones held upright** (aspect < 0.9): a row of four books below her. An opened book rises to the top and the page becomes a sheet over the lower part of the screen.
- **Short landscape screens** (height < 500 px): a wider page with slimmer buttons.

### URL options

- `?bg=none` turns off the 3D background (backgrounds are configured in [`src/background.ts`](src/background.ts)).

## Development

Requires Node.js 20 or newer.

```sh
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check, then build to dist/
npm run preview    # serve dist/ locally
```

The dev server also serves [`/rigview.html`](rigview.html), which shows front and side views of the skeleton drawn over the mesh. Use it when a limb bends in the wrong place, and adjust the joints in `rig.ts`. This page is not included in production builds.

### Project layout

```
index.html            page shell and credits dialog
src/
  main.ts             renderer, camera, lights and render loop
  character/          rig, skinning, procedural animations
  books.ts            floating books, fold shader, picking, camera flights
  scroll.ts           the parchment page (HTML/CSS overlay)
  skills.ts           which skill goes in which book
  skill-loader.ts     markdown fetching, excerpts and the Copy/Download file
  voice.ts            Web Audio voice chain
  background.ts       the hellscape scene (and ?bg= options)
  tools/rigview.ts    dev-only skeleton viewer
public/               models, audio, parchment texture, skill files (served as-is)
licenses/             license notices that came with the 3D models
docs/                 README demo video
```

## Deployment

The site is deployed with [Cloudflare Workers static assets](https://developers.cloudflare.com/workers/static-assets/). [`wrangler.jsonc`](wrangler.jsonc) serves `dist/`.

```sh
npm run deploy     # build, then wrangler deploy
```

For Workers Builds (Git-connected deploys), set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. If you fork this repo, change or remove the `routes` entry in `wrangler.jsonc`, because it points at this site's custom domain.

## Credits and licenses

The **source code** in this repository is released under the [MIT License](LICENSE). The **assets** keep their own licenses, listed below. Two of them are **non-commercial (CC BY-NC 4.0)**, so this project as a whole can't be used commercially unless you replace those assets.

| Asset | Author | License | Changes |
|---|---|---|---|
| Character: [“ZERATHYNE // The Hellfire Valkyrie”](https://sketchfab.com/3d-models/zerathyne-the-hellfire-valkyrie-f09e25a56c9d4694874f04bbc5556358) | [Atahan3D](https://sketchfab.com/Atahan3D) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Rigged and animated at runtime. Fused arm/cloth triangles removed. Compressed with Draco and WebP (3.7 MB). |
| Background: [“Hellscape Diorama”](https://sketchfab.com/3d-models/hellscape-diorama-44da6e4c907b4c779d3d61c42af428ee) | Casey Bauers | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) | Hellhound hidden, rescaled 4×, relit, compressed (2.1 MB). |
| Books: [“Paladin's book”](https://sketchfab.com/3d-models/paladins-book-09544c73158c4947815ff6d4c57c6e2e) | [AlexChuchvaga](https://sketchfab.com/AlexChuchvaga) | [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) | Folded closed by a shader. Textures resized to WebP (2.7 MB). Based on World of Warcraft © Blizzard Entertainment. |
| Parchment: [“Notebook & Torn Page”](https://sketchfab.com/3d-models/notebook-torn-page-0ef9886bc96a4c7ba4f6c339c425a206) | [FrodoUndead](https://sketchfab.com/FrodoUndead) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Blank parchment texture cropped into `public/assets/parchment.jpg`. |
| Voice-over (`public/audio/`) | Generated with [ElevenLabs](https://elevenlabs.io), voice “Enchantress” | ElevenLabs free plan, non-commercial | Pitch, reverb and whisper layer added at playback. |
| Skills (`public/skills/`) | Matt Pocock, Emil Kowalski, Garry Tan, Lauren Tan | MIT (see table above) | Unmodified. |
| Fonts: Cinzel, Cinzel Decorative, IM Fell English | via Google Fonts | SIL Open Font License | None. |

The original license notices that came with the book and parchment models are in [`licenses/`](licenses).
