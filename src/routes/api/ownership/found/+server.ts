/**
 * 1. Relative path: cockpit/src/routes/api/ownership/found/+server.ts
 * 2. Description: POST endpoint to execute the Swarm Founding Ceremony.
 * 3. Expects: JSON body with `swarmName` (required) and `session` (optional major-session tag).
 * 4. Provides: The one-time 128-bit recovery phrase (hex-encoded) + the new bond's bondId, so the
 *    login overlay can make the just-founded bond the active bond (sessionStore).
 * 5. SPDX-License-Identifier: MPL-2.0
 * 6. Copyright (c) 2026 Homahuki GmbH
 */

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { bytesToHex } from 'swisd-core/crypto/hex.js';
import { bondId } from 'swisd-network/ownership/index.js';

interface FoundBody {
  readonly swarmName: string;
  readonly session?: string;
}

export const POST: RequestHandler = async ({ request, locals }) => {
  const body = (await request.json()) as FoundBody;
  if (!body.swarmName || typeof body.swarmName !== 'string') {
    throw error(400, 'Missing or invalid swarmName');
  }

  try {
    const kp = locals.conductorIdentity.getKeyPair();
    const result = await locals.keystone.foundSwarm(body.swarmName, kp, {
      session: body.session,
    });
    const phraseHex = bytesToHex(result.recoveryPhrase);

    // unlock-then-found: a multi-bond node is node-policy 'locked' (the primary bond sealed
    // it), so bonding this new bond would throw BondSealedError. Open the node policy first,
    // anchor the new bond (which re-locks via lockAfterBond=true), so founding a SECOND
    // session is a deliberate, session-unlocked operator action — not an ungated mutation.
    if (locals.bondAnchor.getNodePolicy() === 'locked') {
      await locals.bondAnchor.setNodePolicy('open');
    }

    // Immediately bond this node to its own ledger
    const blob = locals.keystone.emitBackupBlob();
    const blobRaw = new TextDecoder().decode(blob);
    await locals.bondAnchor.bond(blobRaw, true); // Lock after bond

    // The new bond's bondId lets the login overlay make it the active bond once the phrase is secured.
    return json({ recoveryPhrase: phraseHex, bondId: bondId(result.ledger) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Founding failed';
    throw error(500, msg);
  }
};