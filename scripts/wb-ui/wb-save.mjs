// Save the open world through the Workbench NET API (no keyboard, no focus: Benji may be playing).
import { WorkbenchClient } from 'file:///C:/Users/benbo/enfusion-mcp-local/enfusion-mcp-BK-src/dist/workbench/client.js';
const c = new WorkbenchClient('127.0.0.1', Number(process.env.MAPGEN_WB_PORT ?? 5777), undefined);
// no config + skipAutoLaunch: never let the client auto-launch a Workbench or "recover" handlers by
// installing scripts into whatever Workbench answers (2026-11-26: a save without the port hit 5775, another
// project's Workbench, and the client started reinstalling handlers there).
try {
  // the save handler refuses without expectedWorld: read the open world first, and when a world is named
  // (argv[2] or MAPGEN_WORLD, e.g. MG_Utah4k) refuse if another one is open
  const info = await c.call('EMCP_WB_EditorControl', { action: 'worldInfo' }, { timeout: 30000, skipAutoLaunch: true });
  const open = info?.worldPath ?? '';
  const want = process.argv[2] ?? process.env.MAPGEN_WORLD;
  if (!open) throw new Error('no world open');
  if (want && !open.replace(/\\/g, '/').toLowerCase().endsWith('/' + want.replace(/\.ent$/i, '').toLowerCase() + '.ent'))
    throw new Error(`open world is ${open}, not ${want}`);
  const r = await c.call('EMCP_WB_EditorControl', { action: 'save', expectedWorld: open }, { timeout: 60000, skipAutoLaunch: true });
  if (r?.status && r.status !== 'ok') throw new Error(r.message ?? JSON.stringify(r));
  console.log('saved via NET API', JSON.stringify(r).slice(0, 120));
} catch (e) { console.log('SAVE FAILED: ' + e.message); process.exit(2); }
