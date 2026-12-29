<!--
1. Relative path: cockpit/src/lib/components/DiscoveryPanel.svelte
2. Description: A Svelte 5 reactive component that polls the BFF for mDNS-discovered swarm nodes and fuses each with its stage view (trust, tasks, capabilities).
3. Expects: Svelte 5 runes for local state, the SwarmTopologyDTO to join by peerId, and the swarm name for the heading.
4. Provides: A visual, auto-updating 2-column masonry of swarm nodes, each showing discovery + stage state.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->
<script lang="ts">
  import type { SwarmTopologyDTO } from '#lib/server/index.js';
  import { StatusPill } from '#lib/components/ui/index.js';
  import { trustToStatus } from '#lib/adapters/index.js';

  interface DiscoveredNode {
    peerId: string;
    hostname: string;
    role: string;
    version: string;
    host: string;
    port: number;
    lastSeen: number;
  }

  interface Props {
    topology: SwarmTopologyDTO;
    swarmName: string | null;
    onSelectPeer: (peerId: string) => void;
    /** When set, only nodes whose peerId is in this set are shown (per-swarm scoping). */
    filterPeerIds?: ReadonlySet<string>;
  }

  let { topology, swarmName, onSelectPeer, filterPeerIds = undefined }: Props = $props();

  let nodes = $state<DiscoveredNode[]>([]);
  let isLoading = $state(true);
  // The swarm status dot is green when healthy, red only when the BFF discovery
  // poll actually fails — not on empty/loading, which is not an error.
  let hasError = $state(false);

  // Stage view is joined into the masonry by peerId: a discovered node with a
  // topology match gains its trust state, active tasks, and capabilities.
  const peerById = $derived(new Map(topology.peers.map(p => [p.peerId, p])));
  const swarmLabel = $derived(
    swarmName && swarmName.trim() ? `Swarm: ${swarmName}` : 'Swarm: Nameless',
  );
  // Scope the masonry to the selected swarm: filter the discovered nodes by the active
  // swarm's peerIds, then join each with its stage view by peerId.
  const rows = $derived(
    nodes
      .filter(node => !filterPeerIds || filterPeerIds.has(node.peerId))
      .map(node => ({ node, peer: peerById.get(node.peerId) })),
  );

  async function fetchNodes() {
    try {
      const res = await fetch('/api/discovery');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { nodes: DiscoveredNode[] };
      nodes = data.nodes;
      hasError = false;
    } catch (err) {
      console.error('[DiscoveryPanel] Failed to fetch nodes:', err);
      hasError = true;
    } finally {
      isLoading = false;
    }
  }

  $effect(() => {
    fetchNodes();
    const interval = setInterval(fetchNodes, 3000);
    return () => clearInterval(interval);
  });
</script>

<div class="bg-surface border border-border rounded-lg p-6 shadow-lg">
  <h3 class="text-lg font-semibold text-text-1 mb-4 flex items-center gap-2">
    <span class="w-2 h-2 rounded-full animate-pulse {hasError ? 'bg-danger' : 'bg-live'}"></span>
    {swarmLabel}
  </h3>

  {#if isLoading && rows.length === 0}
    <p class="text-text-3 text-sm animate-pulse">Scanning local network...</p>
  {:else if rows.length === 0}
    <p class="text-text-3 text-sm">No swarm nodes discovered yet. Ensure the core engine is running on the same network.</p>
  {:else}
    <ul class="columns-2 gap-3">
      {#each rows as { node, peer } (node.peerId)}
        <li class="mb-3 break-inside-avoid">
          <button
            type="button"
            class="w-full text-left flex flex-col gap-3 p-3 bg-surface-2 rounded-lg border border-border hover:border-accent transition-colors"
            onclick={() => onSelectPeer(node.peerId)}
          >
          <div class="flex items-start justify-between gap-3">
            <div class="flex flex-col min-w-0">
              <!-- PRIMARY: Friendly hostname (or peer ID slice if unknown) -->
              <span class="font-bold text-text-1 text-sm">
                {node.hostname !== 'unknown' ? node.hostname : node.peerId.slice(0, 16)}
              </span>
              <!-- SECONDARY: Raw peer ID in small monospace -->
              <span class="mono text-text-3 text-xs">{node.peerId}</span>
              <span class="text-text-3 text-xs">{node.host}:{node.port}</span>
            </div>
            <div class="flex flex-col items-end gap-1">
              {#if peer}
                <StatusPill status={trustToStatus(peer.trustState)} label={peer.trustState} />
              {/if}
              <span class="uppercase text-xs font-bold text-accent">{node.role}</span>
              <span class="text-xs text-text-2">v{node.version}</span>
            </div>
          </div>
          {#if peer}
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="text-text-2">Tasks: <b class="text-text-1">{peer.activeTaskCount ?? '—'}</b></span>
              <span class="text-text-2 text-right">Caps: <b class="text-text-1">{peer.capabilities.length ? peer.capabilities.join(', ') : 'None'}</b></span>
            </div>
          {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
