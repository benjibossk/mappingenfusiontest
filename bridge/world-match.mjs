// The mask files go to the folder of the world named in the site's Terrain field. When another world is open in the
// Workbench that field is stale, and the export would overwrite the other map's files (seen 2026-12-24).
import { basename } from "node:path";

/** "$Addon:Worlds/X.ent", "C:\\...\\X.ent" or "Worlds/X" -> "x" */
export const worldStem = (p) => basename(String(p ?? "").replace(/\\/g, "/").replace(/^\$[^:]*:/, "")).replace(/\.ent$/i, "").toLowerCase();

/** Error text when the open world is known and is not the requested one, else "" (nothing open, no answer: allowed). */
export function worldMismatch(openWorld, wanted) {
  const open = worldStem(openWorld);
  if (!open || open === worldStem(wanted)) return "";
  return `masks not written: the Terrain world is "${wanted}" but the Workbench has "${openWorld}" open. Set the world field to the open world.`;
}
