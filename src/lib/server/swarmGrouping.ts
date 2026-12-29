/**
 * 1. Relative path: cockpit/src/lib/server/swarmGrouping.ts
 * 2. Description: Pure fold of discovered mDNS peers into major sessions, each holding its swarms.
 * 3. Expects: The flat DiscoveredNode[] from the mDNS listener, each carrying an advertised
 *    swarmId / swarmName / session (all 'unknown' for a swarmless node).
 * 4. Provides: A strict SessionGroupDTO[] — the data the login dropdown and dashboard swarm
 *    switcher read. Swarm identity comes from the wire, not the keystone bond, so a single
 *    bond/cockpit can hold many swarms grouped by session.
 * 5. SPDX-License-Identifier: MPL-2.0
 * 6. Copyright (c) 2026 Homahuki GmbH
 */

import type { DiscoveredNode } from './discovery.js';

/** One swarm, identified by its stable swarmId (swarmName may repeat across swarms). */
export interface SwarmGroupDTO {
  /** Stable grouping key. 'unknown' for a node that advertises no swarm yet. */
  readonly swarmId: string;
  /** Advertised display name (may repeat across swarms). 'unknown' when unadvertised. */
  readonly swarmName: string;
  /** The session this swarm belongs to — echoed for the switcher's grouping. */
  readonly session: string;
  /** Peers flying this swarm, sorted by peerId for a stable render. */
  readonly peers: ReadonlyArray<DiscoveredNode>;
}

/** A major session (office/home) and the swarms it holds. */
export interface SessionGroupDTO {
  /** Session tag from the mDNS TXT. 'unknown' for nodes that advertise no session. */
  readonly session: string;
  readonly swarms: ReadonlyArray<SwarmGroupDTO>;
}

const comparePeerId = (a: DiscoveredNode, b: DiscoveredNode): number =>
  a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0;

const compareSession = (a: SessionGroupDTO, b: SessionGroupDTO): number =>
  a.session < b.session ? -1 : a.session > b.session ? 1 : 0;

/**
 * Fold a flat peer list into sessions → swarms. Pure and deterministic: same input, same
 * output, sorted by session then peerId so the login dropdown and dashboard never reorder
 * between polls. A peer with no session tag lands in the 'unknown' bucket (ungrouped).
 */
/**
 * A bonded cockpit IS the conductor and holds the swarm name + session in the keystone
 * ledger. Its peers advertise 'unknown' (their env vars were never set), so the cockpit
 * fills the bond's name in — relabelling the one swarm / one session the wire groups. An
 * 'unknown' (or unset) override value is a no-op, so an unbonded cockpit is unchanged.
 */
export interface SwarmGroupingOverride {
  readonly swarmName?: string;
  readonly session?: string;
}

export function groupSwarms(
  nodes: ReadonlyArray<DiscoveredNode>,
  override: SwarmGroupingOverride = {},
): SessionGroupDTO[] {
  // A named bond relabels the grouped swarm + session; 'unknown'/'empty' leaves the wire as-is.
  const swarmName =
    override.swarmName && override.swarmName !== 'unknown' ? override.swarmName : undefined;
  const session =
    override.session && override.session !== 'unknown' ? override.session : undefined;

  // Mutable working accumulators, frozen into the readonly DTO shape at the final map so the
  // interface's `readonly peers` never fights construction.
  const sessions = new Map<
    string,
    Map<string, { swarmId: string; swarmName: string; session: string; peers: DiscoveredNode[] }>
  >();

  for (const node of nodes) {
    const sessionTag = session ?? node.session;
    const swarmId = node.swarmId;

    let swarms = sessions.get(sessionTag);
    if (swarms === undefined) {
      swarms = new Map();
      sessions.set(sessionTag, swarms);
    }

    let swarm = swarms.get(swarmId);
    if (swarm === undefined) {
      swarm = { swarmId, swarmName: swarmName ?? node.swarmName, session: sessionTag, peers: [] };
      swarms.set(swarmId, swarm);
    }
    swarm.peers.push(node);
  }

  return [...sessions.entries()]
    .map(([session, swarms]) => ({
      session,
      swarms: [...swarms.values()].map((s) => ({
        swarmId: s.swarmId,
        swarmName: s.swarmName,
        session: s.session,
        // Sort the copied array (not the working one) so the frozen DTO is in stable order.
        peers: [...s.peers].sort(comparePeerId),
      })),
    }))
    .sort(compareSession);
}
