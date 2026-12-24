# assets-src/ — source originals (not served, not committed)

Everything in this folder except this README is git-ignored. The site never loads files from here.
Optimised copies the app actually serves live in `public/` (see `ASSET_INVENTORY.md` for the file-by-file
mapping and licence status).

| Folder | What | Used to build |
|---|---|---|
| `3D models/` | Original GLB/FBX downloads (supermarket, trolley, chain…) | `public/models/env`, `public/models/props` via `tools/assets/*` |
| `christmas/` | Seasonal model originals | `public/models/xmas/*.opt.glb` |
| `source/`, `textures/` | Christmas presents FBX + PBR textures, a reference screenshot | — |
| `root/` | Files that used to sit loose in the repo root: logo/banner/hero artwork (PNG/WebP), the store-music MP3 original, the Meshy iron-chain FBX + textures, the cinematic tour MP4 | `public/audio/store-music.mp3`, `public/models/props/chain.opt.glb`, marketing |
| `intermediate/` | Un-optimised GLBs produced by `tools/assets/build_*.py` (supermarket 12.6 MB, trolley 9.5 MB), moved out of `public/` on 2026-11-30: never loaded by the site | `*.opt.glb` via `tools/assets/optimize-glb.mjs` |
| `xmas-slides-original/` | The 3 full-size Christmas TV slide PNGs (7.6 MB) replaced on the site by WebP copies on 2026-11-29 | `public/images/xmas/*.webp` |

| `retired/` | Models and pictures the site used until 2026-12-24 (supermarket building, chain, string lights, old landing-page pictures) | nothing: replaced by the code-built entrance hall and mall |

Rules:
- Never delete originals; re-export from here when an optimised copy needs changing.
- Licence first: a file may only go into `public/` once its row in `ASSET_INVENTORY.md` says "confirmed".
- Withdrawn IP-risk files stay in `licensing-hold/` (also git-ignored), not here.

The film at the top of the landing page (`public/video/mall-walk-*.mp4`) and the mall pictures are recordings of our own
3D store; format and rules are in `ASSET_INVENTORY.md`, "Films and pictures of the store".
