/**
 * Asset licence register, mirrored from the "Licence register" table in ASSET_INVENTORY.md (the source of truth the
 * owner edits). tests/unit/asset-licences.test.ts parses that table and fails if this list disagrees with it, so the
 * admin launch page and the code-level guards (e.g. Christmas music) can never claim a licence the register lacks.
 *
 * To confirm a licence: fill Author + Licence + Proof in ASSET_INVENTORY.md, set Status to "confirmed", then set
 * `confirmed: true` here. Never mark a licence you have not seen.
 */
export interface AssetLicence {
  /** First column of the register row (served path, or a note for assets not served). */
  file: string;
  confirmed: boolean;
  /** false for rows the register marks "not in use" (not served, nothing to licence for the site). */
  inUse: boolean;
}

export const ASSET_LICENCES: readonly AssetLicence[] = [
  { file: "public/models/env/supermarket.opt.glb", confirmed: false, inUse: true },
  { file: "public/models/props/trolley.opt.glb", confirmed: false, inUse: true },
  { file: "(LPG_Lite.glb, mini_market.glb — not served)", confirmed: false, inUse: false },
  { file: "public/models/props/chain.opt.glb", confirmed: false, inUse: true },
  { file: "public/models/xmas/*.opt.glb", confirmed: false, inUse: true },
  { file: "public/audio/store-music.mp3", confirmed: false, inUse: true },
  { file: "public/audio/xmas/christmas-song.mp3", confirmed: false, inUse: true },
  { file: "Fonts (Bricolage Grotesque, Plus Jakarta Sans, JetBrains Mono via next/font)", confirmed: true, inUse: true },
];

export const XMAS_SONG_FILE = "public/audio/xmas/christmas-song.mp3";

export function licenceConfirmed(file: string, register: readonly AssetLicence[] = ASSET_LICENCES): boolean {
  return register.some((r) => r.file === file && r.confirmed);
}

/** Rows of the "Licence register" table in ASSET_INVENTORY.md (pure; used by the consistency test). */
export function parseLicenceRegister(markdown: string): AssetLicence[] {
  const start = markdown.search(/^## Licence register/m);
  if (start < 0) return [];
  const rest = markdown.slice(start);
  const end = rest.slice(3).search(/^#{2,3} /m);
  const section = end < 0 ? rest : rest.slice(0, end + 3);
  const rows: AssetLicence[] = [];
  for (const line of section.split(/\r?\n/)) {
    if (!line.startsWith("|") || /^\|\s*-/.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length < 6 || cells[0] === "Served file") continue;
    const status = cells[cells.length - 1]!.replace(/\*/g, "");
    rows.push({ file: cells[0]!.replace(/`/g, ""), confirmed: /^confirmed\b/i.test(status), inUse: !/not in use/i.test(status) });
  }
  return rows;
}
