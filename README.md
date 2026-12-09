# Zerathyne – animated demo

A browser demo of an auto-rigged, animated character. You can pick five animations: Idle, Walk, Wave, Cast fire and Power up. Use keys 1–5 or the buttons.

## Run it
In this folder:

    python -m http.server 8765

Then open http://localhost:8765. three.js loads from unpkg, so the first run needs internet.

## Files
- `index.html`: page, UI and credits
- `app.js`: scene, auto skin weights, procedural animations
- `rig.js`: joint positions (edit these if a limb bends in the wrong place)
- `rigview.html`: front and side view of the skeleton over the mesh, for adjusting `rig.js`
- `index.html?w=shoulder|elbow|wrist`: debug view that colors the mesh by bone weight (any regex works)

## Credits
Model: "ZERATHYNE // The Hellfire Valkyrie" by Atahan3D on Sketchfab
https://sketchfab.com/3d-models/zerathyne-the-hellfire-valkyrie-f09e25a56c9d4694874f04bbc5556358
License: CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
Changes: auto-rigged and animated. Some fused triangles between the arms and the cloth/hair were removed so the arms can move freely. Compressed with Draco and WebP (model/zerathyne.glb, 3.7 MB).

Book: "Paladin's book" by AlexChuchvaga on Sketchfab
https://sketchfab.com/3d-models/paladins-book-09544c73158c4947815ff6d4c57c6e2e
License: CC BY-NC 4.0 (non-commercial), https://creativecommons.org/licenses/by-nc/4.0/
Based on World of Warcraft © Blizzard Entertainment.
Changes: a shader folds the open book closed and animates it opening. Textures resized and converted to WebP (book/book.glb, 2.7 MB).

Parchment page: "Notebook & Torn Page" by FrodoUndead on Sketchfab
https://sketchfab.com/3d-models/notebook-torn-page-0ef9886bc96a4c7ba4f6c339c425a206
License: CC BY 4.0. Changes: its blank parchment texture is cropped into assets/parchment.jpg for the skill scroll.

Fonts: Cinzel Decorative and IM Fell English (Google Fonts, SIL Open Font License).

## Background
"Hellscape Diorama" by Casey Bauers on Sketchfab
https://sketchfab.com/3d-models/hellscape-diorama-44da6e4c907b4c779d3d61c42af428ee
License: CC BY-NC 4.0 (non-commercial). Changes: hellhound hidden, rescaled 4x, relit, compressed to `bg/hellscape.glb` (2.1 MB). Settings are in `bg.js`. `?bg=none` turns it off.

## Skills in the books (all MIT License)
Each book opens a parchment scroll with an excerpt of a skill. **Copy markdown** and **Download .md** give the complete original SKILL.md, with its source link and MIT notice. The red one-line "ancient" descriptions are our own. Full license texts are in `skills/licenses/`.

| Book | Skill | Author | Source |
|---|---|---|---|
| Upper-left | grill-me (+ grilling) | Matt Pocock, Copyright (c) 2026 | https://github.com/mattpocock/skills |
| Lower-left | emil-design-eng | Emil Kowalski, Copyright (c) 2026 | https://github.com/emilkowalski/skills |
| Upper-right | review | Garry Tan, Copyright (c) 2026 | https://github.com/garrytan/gstack |
| Lower-right | how | Lauren Tan, Copyright (c) 2026 | https://github.com/backnotprop/pstack |

Edit which skill goes in which book, the excerpt rules and the red lines in `skills/skills.js`.

## Voice-over
The red one-line descriptions are voiced with **ElevenLabs** (voice "Enchantress", model eleven_v4, free plan, non-commercial). The clips are in `audio/<skill id>.mp3`. `voice.js` plays them with a slight pitch drop, a stone-hall reverb and a whispered double, and the red text inks in time with the voice. Voice by ElevenLabs (elevenlabs.io).

## Layouts
- Wide screens: two books on each side of her. An opened book's page sits on that book's side at 90% of the height.
- Phones held upright (aspect < 0.9): a row of four books below her. An opened book goes to the top, with the page as a sheet over the lower part of the screen.
- Short landscape screens (height < 500 px): a wider page with slimmer buttons.
- A small **Credits** link at the bottom right lists every asset and license.

## Deploy
Live at https://skills.saradhi.dev, on Cloudflare Workers static assets (the successor to Pages). `wrangler.jsonc` holds the config and custom domain, and `.assetsignore` keeps the README, the config and the dev tools off the site.
- Manual deploy from this folder: `npx wrangler deploy`
- Automatic: Cloudflare Workers Builds is connected to this repo, so every push to `main` redeploys.
