/**
 * 1. Relative path: cockpit/src/routes/api/peers/[peerId]/ping/+server.ts
 * 2. Description: BFF proxy endpoint to trigger a manual liveness check on a specific remote swarm node.
 * 3. Expects: The target peerId in the URL path.
 * 4. Provides: A manual liveness check. Tries the node's Admin API; when it isn't up yet
 *            (a post-enrollment wire), reports the liveness the cockpit already has — via the
 *            SAME presence rule the topology panels use, so the two can never disagree.
 * 5. SPDX-License-Identifier: MPL-2.0
 * 6. Copyright (c) 2026 Homahuki GmbH
 */

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types.js';
import { getDiscoveredNodes, resolvePresence } from '#lib/server/index.js';

export const POST: RequestHandler = async ({ params, locals }) => {
  const { peerId } = params;

  if (!peerId) {
    return json({ success: false, error: 'Missing peerId' }, { status: 400 });
  }

  // Read liveness from the SAME sources the topology panels use, so a manual ping
  // can never contradict a panel about this node. The trust registry is the canonical
  // "does this peer exist" source (the panels iterate it); mDNS discovery supplies
  // lastSeen and the host/port an Admin API probe would need.
  const peer = locals.coreSource.getPeerInfo().find(p => p.peerId === peerId);
  const discovery = getDiscoveredNodes().find(n => n.peerId === peerId);

  // Not in the trust registry: the cockpit has never recorded this node — the same
  // reason a panel never shows it. Report it honestly instead of faking a pass.
  if (!peer) {
    return json({
      success: false,
      method: 'mdns',
      message: `No record for ${peerId} — not known to the cockpit.`,
    }, { status: 404 });
  }

  // 1) Try the Admin API — but only when a token is configured and a host is known.
  //    A missing token is not a failure: the Admin API is a post-enrollment wire that
  //    isn't started until then.
  const coreToken = process.env.SWISD_ADMIN_TOKEN;
  if (coreToken && discovery) {
    try {
      const res = await fetch(`http://${discovery.host}:${discovery.port}/v1/health`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${coreToken}` },
        // Short timeout so the UI doesn't hang if the node is ghosted.
        signal: AbortSignal.timeout(3000),
      });
      if (res.ok) {
        const healthData = await res.json() as { version?: string };
        return json({
          success: true,
          method: 'admin',
          message: `Liveness confirmed via Admin API (v${healthData.version ?? 'unknown'}).`,
        });
      }
      // Reachable but rejecting — fall through to the cockpit-held liveness below.
    } catch {
      // Unreachable / timeout — fall through to the cockpit-held liveness below.
    }
  }

  // 2) Report the liveness the cockpit already has, through the SAME presence rule the
  //    panels use. A trusted node is online even when mDNS is quiet; a pending node
  //    needs a recent mDNS signal. This is honest liveness, not a fake pass.
  const presence = resolvePresence(
    { trustState: peer.trustState, lastSeenAt: discovery?.lastSeen ?? null },
    Date.now(),
  );

  if (presence === 'online') {
    return json({
      success: true,
      method: 'mdns',
    });
  }

  return json({
    success: false,
    method: 'mdns',
    message: `No recent signal for ${peerId} — node may be offline.`,
  }, { status: 503 });
};
