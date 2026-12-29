// 1. Relative path: cockpit/src/routes/api/sessions/+server.ts
// 2. Description: PUBLIC session catalog for the login dropdown — reachable before the
//    session unlocks, so the user can pick which bond to log into.
// 3. Expects: A SvelteKit RequestEvent. The 401 gate in hooks.server.ts already lets this
//    through (its '/api/session' prefix exception also matches '/api/sessions').
// 4. Provides: One entry per BOND the node holds (the multi-bond model), redacted to exactly
//    what the login dropdown renders. The dropdown lists the bonds (each bond = one session)
//    and never shows peer detail — so the catalog omits the mDNS discovery fold (peers
//    advertise 'unknown' and can't be attributed to a bond) and the full ledger.
// 5. SPDX-License-Identifier: MPL-2.0
// 6. Copyright (c) 2026 Homahuki GmbH

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { bondId } from 'swisd-network/ownership/index.js';

export const GET: RequestHandler = async ({ locals }) => {
  // One entry per held bond, primary first (the keystone's collection order). A null/empty
  // collection (unbonded) yields an empty catalog — the dropdown shows only "Create new session".
  const bonds = locals.keystone.getBonds();
  // Redact to exactly what the login dropdown renders — bondId (value) + session (label) +
  // swarmName. No ledger detail (conductors/signature/recoveryPhraseHash) crosses the
  // pre-unlock boundary, matching the redaction doctrine the discovery fold used before.
  const sessions = bonds.map((ledger) => ({
    bondId: bondId(ledger),
    session: ledger.session,
    swarmName: ledger.swarmName,
  }));
  return json({ sessions });
};
