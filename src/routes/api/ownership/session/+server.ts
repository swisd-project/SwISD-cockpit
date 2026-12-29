/**
 * 1. Relative path: cockpit/src/routes/api/ownership/session/+server.ts
 * 2. Description: POST endpoint to rename the major session the bond rides in.
 * 3. Expects: JSON body with `session`. Gated by the session lock in hooks.server.ts
 *    (this route is NOT under the /api/session exception, so it 401s until unlocked —
 *    a rename is a bond mutation and must not run while the cockpit is locked).
 * 4. Provides: The new session name and the resulting ledger revision. Re-signs the
 *    Ownership Ledger (revision +1) and refreshes the bond anchor's cached ledger so
 *    /api/sessions and /api/swarms read the new session, not the stale one.
 * 5. SPDX-License-Identifier: MPL-2.0
 * 6. Copyright (c) 2026 Homahuki GmbH
 */

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';

interface SessionBody {
  readonly session: string;
}

export const POST: RequestHandler = async ({ request, locals }) => {
  const body = (await request.json()) as SessionBody;
  if (typeof body.session !== 'string' || body.session.trim().length === 0) {
    throw error(400, 'Missing or invalid session');
  }

  try {
    const kp = locals.conductorIdentity.getKeyPair();
    const before = locals.bondAnchor.getCachedLedger();
    const ledger = await locals.keystone.setSession(body.session.trim(), kp);

    // Only refresh the anchor when the revision actually moved. A no-op rename (same
    // value) returns the same ledger; verifyAndCacheLedger would reject a non-advancing
    // revision, so we skip the re-bond when nothing changed.
    if (before === null || ledger.revision !== before.revision) {
      const blob = locals.keystone.emitBackupBlob();
      await locals.bondAnchor.verifyAndCacheLedger(new TextDecoder().decode(blob));
    }

    return json({
      session: ledger.session ?? 'unknown',
      swarmName: ledger.swarmName,
      revision: ledger.revision,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Session rename failed';
    throw error(500, msg);
  }
};
