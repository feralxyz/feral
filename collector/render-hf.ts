// Writes saved tiles into hedge-fund-data/index.html (for the local site), and all tiles into
// collector/data/tiles.json (what the online site gets: see .github/workflows/collect.yml).

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, ROOT, type Saved } from "./lib";
import { applyTiles, type TileSet } from "./tiles";

const PAGE = join(ROOT, "hedge-fund-data", "index.html");
export const TILES_FILE = join(DATA_DIR, "tiles.json");

export function renderHf(saved: Record<string, Saved>): string[] {
  const tiles: TileSet = {};
  for (const [name, s] of Object.entries(saved)) tiles[name] = { tile: s.tile, asof: s.asof, readAt: s.readAt };
  writeFileSync(TILES_FILE, JSON.stringify(tiles));
  const { html, done } = applyTiles(readFileSync(PAGE, "utf8"), tiles);
  writeFileSync(PAGE, html);
  return done;
}
