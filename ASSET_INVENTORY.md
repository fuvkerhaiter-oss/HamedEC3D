# Asset Inventory

Source folder: `assets-src/3D models/` (originals — never modified or deleted). Optimized copies used by the app: `public/models/`.
Build scripts: `tools/assets/` (Python 3 + numpy + Pillow). Registry: `src/features/store3d/assets/registry.ts`.
Audited 2026-11-20 (structure, bounds, materials, textures, triangle counts, orthographic + first-person renders).

## Web-optimized copies (2026-11-21, Phase 3)
`node tools/assets/optimize-glb.mjs <in> <out> [--simplify=r] [--error=e] [--webp=q]` → meshopt compression (EXT_meshopt_compression + KHR_mesh_quantization), WebP textures (EXT_texture_webp), optional simplification. Used by the app (registry):
| File | Before | After | Tris |
|---|---|---|---|
| `public/models/props/trolley.opt.glb` | 9.5 MB | 0.8 MB | 163k → 32.5k (`--simplify=0.2 --error=0.004`) |
**Retired on 2026-12-24** (copies kept in `assets-src/retired/`, originals in `assets-src/3D models/`): the supermarket building, the iron chain and the string lights. The store is now the code-built entrance hall and mall; how the old building was prepared is in the git history of this file.

## Christmas decoration (2026-11-27)
Sources in `assets-src/christmas/` (owner-supplied, untouched, git-ignored like `assets-src/3D models/`). Optimized copies in `public/models/xmas/` (meshopt + WebP ≤ 1024 px; `optimize-glb.mjs` gained `--tex=<px>` and now reads interleaved buffers). Rendered by `src/features/store3d/xmas/ChristmasDecor.tsx`.
| File | Source | Before | After | Tris |
|---|---|---|---|---|
| `tree.opt.glb` | `xmas_tree_-_cartoonish__stylized..glb` (toon outlines, snowy base + presents) | 50.0 MB | 2.2 MB | 421k → 89k (`--simplify=0.05 --error=0.03 --tex=1024`); backdrop card `material_0` hidden at runtime |
| `sleigh.opt.glb` | `santa_sleigh.glb` | 21.3 MB | 0.5 MB | 573k → 25k (`--simplify=0.04 --error=0.005`) |
| `decorations.opt.glb` | `christmas_decorations.glb` (4 stockings `group6`, 2 snowman baubles `group4`, bunting `sweep4`) | 33.0 MB | 1.6 MB | 23k → 17k |
| `model.opt.glb` | `source/model.glb` (Santa figure) | 5.9 MB | 0.3 MB | 12.5k |
| `wreath.opt.glb` | `source/ChristmasWreath.glb` | 0.4 MB | 0.1 MB | 6.8k → 5.8k (flat-shaded, barely simplifies) |
| `snowman.opt.glb` | `source/Snowmen2.fbx` → `fbx-scene-to-glb.mjs --node=snowman:Body1,Nose1,Arms1,Scarf1,Coals1 --unit=0.0022` + colour overrides (its body texture isn't in the folder) | 0.7 MB | 0.07 MB | 17k → 6k |

## Summary

| File | Size | Tris | Units / orientation | Purpose | Decision |
|---|---|---|---|---|---|
| `super_market_for_free.glb` | 26.9 MB | 388k (3,598 meshes) | meters, Y-up | Full supermarket building | **Retired** 2026-12-24 (was the store until then) |
| `cart_basket.glb` | 16.4 MB | 163k | **centimeters**, Y-up, front = +Z | Realistic wire shopping trolley | **Used** → `public/models/props/trolley.glb` |
| `LPG_Lite.glb` | 1.5 MB | 20k | meters, Y-up | Low-poly kit: walls, floor tiles, door, window, pillar, gondola, fridge, counter, register, basket, mop bucket, wet-floor sign | **Not used yet** (style mismatch) |
| `mini_market.glb` | 45.3 MB | 1,016k | meters, Y-up | Small kiosk with branded products | **Excluded** |

## Films and pictures of the store (2026-12-24)

Recorded from our own 3D store, nothing from outside: `public/video/mall-walk-wide.mp4` (1600×900) and `-tall.mp4` (720×1280), 720 frames each, H.264 without B-frames, a stand-alone picture every 20 frames, index in front (`tests/unit/film.test.ts` checks this; the player needs it, `src/features/home/film/`). Stills: `src/assets/home/mall/*.webp`, `src/assets/hero/store-first-view.webp` (loading screen), share pictures `src/app/{opengraph,twitter}-image.jpg`. New pictures of the view from above need new shop outlines in `src/features/home/roof-shops.ts`.

## cart_basket.glb → `public/models/props/trolley.glb` (9.5 MB, 163k tris)

- **Issues found**
  - Requires `KHR_materials_pbrSpecularGlossiness`, which three.js no longer supports → converted to metallic-roughness (Khronos/Babylon conversion). Base color and metalness come from the specular map (chrome), roughness from gloss. Normal and AO maps are kept.
  - Authored in centimeters (103 cm tall) with the front at +Z.
  - Textures 4 × 2048 px (9.4 MB) → 1024 px.
- **Registry:** scale 0.01, yaw 180° (front = −Z), casts shadows.
- **Measured basket:** wire floor y 0.435–0.49 m (sloped, higher at the front), z −0.42…+0.24, half-width 0.18 → `trolley/geometry.ts`.
- **Note:** wheels are part of one mesh, so there is no wheel-spin animation; the trolley rattles while rolling instead.

## LPG_Lite.glb — not used yet

Modular low-poly kit with one 256 px atlas texture. Its flat, stylized look doesn't match the mall. Candidate uses if needed: `LPG_Prop_WetSign_A_01` or `LPG_Prop_MopBucket_A_01` as decor, `LPG_Prop_Basket_A_01` as hand baskets. Pieces are 1:1 meters; each node is offset along X in the file, so use the node geometry, not the node position.

## mini_market.glb — excluded

- 1.0 M triangles and 45 MB for a 5.5 × 8 m kiosk: too heavy for the browser.
- Contains real branded products (materials named by EAN barcodes), a stock-photo backdrop and a photo cut-out of a real person.
- It is a different, small store and doesn't fit the mall.

## Mapping

| Store component | Asset |
|---|---|
| Entrance hall and mall (floors, walls, glass roofs, shops, trees, fountain, balloon dog and cat) | our own code: `src/features/store3d/hall/*`, `src/features/store3d/mall/*`; textures made by `scripts/assets/mall-textures.mjs` |
| House shelving | four wall niches in the entrance hall (`env/hall.ts`, W1–W4) |
| Product displays | catalog products from Supabase, placed on measured faces (labelled placeholder shapes until per-product GLBs are uploaded) |
| Price tags, shelf signs | runtime (live prices in EUR/USD) |
| Customer trolley | trolley.glb |
| Checkout area | our own till in the entrance hall + interaction zone |

## Browser verification (2026-11-20)

- trolley.glb: correct scale/orientation (handle toward player, green grips), basket holds cart units.

## Licence register — ACTION NEEDED (updated 2026-11-28)

Rule: **an asset may be served on the public site only when its row says "confirmed"**. Unknown = owner must check the
source page / receipt and fill Author + Licence + Proof. Never write a licence you have not seen. CC-BY assets need a
visible credit (add it to the site footer or an /about credits section once the author is known).

| Served file | Source | Author | Licence | Proof | Status |
|---|---|---|---|---|---|
| `public/models/props/trolley.opt.glb` | Sketchfab "cart_basket" | ? | ? | — | UNKNOWN |
| (supermarket, chain, string lights, LPG_Lite.glb, mini_market.glb — not served) | Sketchfab / Meshy | ? | ? | — | not in use (replaced by our own code-built entrance hall and mall on 2026-12-24; copies in `assets-src/retired/`) |
| `public/models/xmas/*.opt.glb` | Sketchfab (tree, sleigh, Santa, snowman, wreath, decoration set) | ? | ? | — | UNKNOWN — seasonal, can be switched off with `NEXT_PUBLIC_CHRISTMAS=off` |
| `public/audio/store-music.mp3` | "Funny Song / Comedic Background Music / Silly Chicken" (original in `assets-src/root/`) | ? | ? | — | UNKNOWN — confirm it is royalty-free for commercial use |
| `public/audio/xmas/christmas-song.mp3` | Christmas track (source not recorded) | ? | ? | — | UNKNOWN — withdrawn to `licensing-hold/` (not served); Christmas music stays OFF in code until this says confirmed (`src/lib/launch/asset-licences.ts`). To use it: record the licence, move the file back, set `confirmed: true` there |
| Fonts (Bricolage Grotesque, Plus Jakarta Sans, JetBrains Mono via next/font; public/fonts/bricolage-*.woff) | Google Fonts | various | SIL OFL 1.1 | fonts.google.com | confirmed (OFL) |

### Withdrawn (2026-11-28, IP risk) — kept on disk in `licensing-hold/` (gitignored, never served)
| File | Why |
|---|---|
| `ps5.opt.glb` + `source/PS5_Box.fbx`, `box.jpeg` | Sony PlayStation trademark / trade dress shown as a "prize" under the lucky wheel. Replaced by original unbranded gift boxes (`wing/WheelPrizes.tsx`). |
| `gta6-case.opt.glb` + `source/Grand Theft Auto 6.*`, `HLGy5QhXcAAe75S.jp(e)g` | Rockstar/Take-Two trademark and copyrighted cover art. |
| `public/audio/xmas/christmas-instrumental.mp3` | Commercial recording ("All I Want for Christmas Is You" instrumental): no public performance licence. The store track plays at Christmas instead; a licensed track can be set with `NEXT_PUBLIC_XMAS_MUSIC_SRC`. |

Note: these files are still in **git history**. If the repository is ever made public or shared, purge them with
`git filter-repo` (owner decision; rewrites history).

## Rebuild

Intermediate (un-optimised) GLBs live in `assets-src/intermediate/` (not served); only the `*.opt.glb` files below `public/models/` are loaded by the site (`src/features/store3d/assets/registry.ts`).

```
python tools/assets/build_trolley.py "assets-src/3D models/cart_basket.glb" assets-src/intermediate/trolley.glb
```

## Audio

| File | Source | Size | Notes |
|---|---|---|---|
| `public/audio/store-music.mp3` | existing | 2.4 MB | Store music outside the Christmas season. |
| ~~`public/audio/xmas/christmas-instrumental.mp3`~~ | withdrawn 2026-11-28 | — | Moved to `licensing-hold/` (no licence). |
