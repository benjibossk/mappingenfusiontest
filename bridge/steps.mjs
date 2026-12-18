// Indexed build steps: a big world is built step by step, each step saved, and a step already built with the
// same content is never sent again (profile/MapGen/<stem>.mgindex.json).
//
//   index = { format: 1, stem, steps: { <id>: { hash, status: "done"|"running"|"error", count, ms, memGB, at } },
//             fams: { <FAM_>: hash of all its steps }, relief: { hash } }
//   step ids: "relief:<row>"  terrain tile row of the heightmap (hash = whole grid + row)
//             "prep"          removals + families no longer sent (mapgen.json, part 1)
//             "shape:<FAM_>:<n>"  shapes of one name family, chunk n (ROAD_ last: road generators are heaviest)
//             "obj:<FAM_>:<n>"    objects of one family, chunk n
// A family whose content changed is redone from its first step, which clears the family in the world (plugin
// "clear" on part > 1); unchanged families are skipped. Before each step the memory gate waits until the
// Workbench and the machine have room (and can run MG_WB_RESTART_CMD to restart the Workbench), then the step
// waits for the NET API to answer again: a Workbench restarted between steps resumes from the index.

import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const hash = (x) => createHash("sha1").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 16);

/** step shown by GET /progress (the site's send step) */
export const current = { active: false, k: 0, n: 0, id: "", skipped: 0, wait: "" };

export function indexFile(dir, stem) { return join(dir, `${stem}.mgindex.json`); }
export function loadIndex(dir, stem) {
  try { const x = JSON.parse(readFileSync(indexFile(dir, stem), "utf-8")); if (x && x.format === 1) return x; } catch {}
  return { format: 1, stem, steps: {}, fams: {}, relief: {} };
}
export function saveIndex(dir, stem, idx) { writeFileSync(indexFile(dir, stem), JSON.stringify(idx, null, 1), "utf-8"); }

export const family = (id) => { const u = String(id ?? "").indexOf("_"); return u >= 1 ? String(id).slice(0, u + 1) : "MISC"; };

/** shapes and objects cut into steps by family, chunks of ~partSize bytes; stable when one family changes */
export function planSteps(shapes, entities, partSize) {
  const groups = new Map();
  const put = (kind, item) => { const key = `${kind}:${family(item.id)}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); };
  for (const s of shapes) put("shape", s);
  for (const e of entities) put("obj", e);
  const rank = (key) => (key.startsWith("obj:") ? 1 : key === "shape:ROAD_" ? 2 : 0); // shapes, objects, roads
  const keys = [...groups.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  const steps = [];
  for (const key of keys) {
    const [kind, fam] = key.split(":");
    // road generators: one 483-shape chunk took the Workbench from 3 to 16-19 GB (16 km Utah), so road chunks
    // are cut MG_ROAD_PART_DIV (default 4) times smaller and the gate can restart the Workbench between them
    const cap = key === "shape:ROAD_" ? partSize / Math.max(1, Number(process.env.MG_ROAD_PART_DIV ?? 4)) : partSize;
    let cur = [], size = 0, n = 0;
    const flush = () => { if (cur.length) steps.push({ id: `${kind}:${fam}:${n++}`, kind, fam, items: cur, hash: hash(cur) }); cur = []; size = 0; };
    for (const it of groups.get(key)) { const l = JSON.stringify(it).length; if (size + l > cap && cur.length) flush(); cur.push(it); size += l; }
    flush();
  }
  const famHash = {};
  for (const st of steps) famHash[st.fam] = hash((famHash[st.fam] ?? "") + st.kind + st.hash);
  return { steps, famHash };
}

// ---- memory gate -------------------------------------------------------------------------------------------
function ps(cmd) {
  return new Promise((resolve) => execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", cmd], { timeout: 30_000, windowsHide: true }, (e, out) => resolve(e ? "" : String(out).trim())));
}
/** private GB of the Workbench listening on the NET API port, and free commit GB of the machine */
export async function memInfo(port) {
  const out = await ps(`$c=Get-NetTCPConnection -LocalPort ${Number(port)} -State Listen -ErrorAction SilentlyContinue|Select-Object -First 1;` +
    `$p=if($c){(Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue).PrivateMemorySize64}else{0};` +
    `$m=Get-CimInstance Win32_PerfRawData_PerfOS_Memory;"$(if($c){$c.OwningProcess}else{0}) $p $($m.CommitLimit-$m.CommittedBytes)"`);
  const [pid, priv, free] = out.split(/\s+/).map(Number);
  return { pid: pid || 0, wbGB: (priv || 0) / 2 ** 30, freeGB: (free || 0) / 2 ** 30 };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Before a step: wait for the Workbench to answer and for memory room. Above MG_MEM_RESTART_GB (default 9) the
 * Workbench is restarted by MG_WB_RESTART_CMD when set (the world was saved by the previous step), else the gate
 * waits (MG_MEM_WAIT_S, default 3600 s) for someone to restart it. Free commit under MG_MIN_FREE_GB (default 6)
 * also waits. Returns the memory seen.
 */
export async function gate(port, ping, log = console.log) {
  const maxWb = Number(process.env.MG_MEM_RESTART_GB ?? 9), minFree = Number(process.env.MG_MIN_FREE_GB ?? 6);
  const until = Date.now() + 1000 * Number(process.env.MG_MEM_WAIT_S ?? 3600);
  let restarted = false;
  for (;;) {
    const up = await ping().then(() => true, () => false);
    const m = await memInfo(port);
    if (up && m.wbGB < maxWb && (m.freeGB >= minFree || !m.freeGB)) { current.wait = ""; return m; }
    if (Date.now() > until) throw new Error(`memory gate timeout (Workbench ${m.wbGB.toFixed(1)} GB, free commit ${m.freeGB.toFixed(1)} GB, up ${up})`);
    if (up && m.wbGB >= maxWb && process.env.MG_WB_RESTART_CMD && !restarted) {
      log(`[steps] Workbench ${m.wbGB.toFixed(1)} GB >= ${maxWb}: restart (${process.env.MG_WB_RESTART_CMD})`);
      current.wait = "restarting Workbench";
      await new Promise((r) => execFile("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", process.env.MG_WB_RESTART_CMD, String(m.pid)], { windowsHide: true, timeout: 900_000 }, (e, out) => { log(`[steps] restart: ${e ? e.message : String(out).trim().slice(-200)}`); r(); }));
      restarted = true;
      continue;
    }
    current.wait = up ? `memory: Workbench ${m.wbGB.toFixed(1)} GB, free ${m.freeGB.toFixed(1)} GB` : "waiting for the Workbench";
    log(`[steps] gate: ${current.wait}`);
    await sleep(10_000);
  }
}
