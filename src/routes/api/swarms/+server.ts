// 1. Relative path: cockpit/src/routes/api/swarms/+server.ts
// 2. Description: BFF API route exposing the discovered mDNS peers grouped into major sessions
//    (office/home) and their swarms, for the login dropdown and the dashboard swarm switcher.
// 3. Expects: A valid SvelteKit RequestEvent (gated by the session lock in hooks.server.ts).
// 4. Provides: A strictly typed SessionGroupDTO[] — the cockpit (the conductor) relabels the
//    wire's 'unknown' swarm + session with the one it holds in the bond, so a bonded cockpit
//    reads the named swarm / session rather than the 'unknown' the peers advertise.

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { groupSwarms, getDiscoveredNodes } from '#lib/server/index.js';

export const GET: RequestHandler = async ({ locals }) => {
  // The bond holds the swarm name + session the cockpit set at founding. A null ledger
  // (unbonded) passes no override, so the wire's 'unknown' stands — an unbonded cockpit is unchanged.
  const ledger = locals.bondAnchor.getCachedLedger();
  const sessions = groupSwarms(getDiscoveredNodes(), {
    swarmName: ledger?.swarmName,
    session: ledger?.session,
  });
  return json({ sessions });
};
