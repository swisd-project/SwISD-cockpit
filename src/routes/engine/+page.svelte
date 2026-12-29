<!--
1. Relative path: cockpit/src/routes/engine/+page.svelte
2. Description: The Engine Room page — sysadmin-focused swarm telemetry, network/CRDT stats, and node management, lifted out of the dashboard as its own route.
3. Expects: Svelte 5 runes and typed BFF API responses (snapshot + topology).
4. Provides: A live, strictly themed Engine Room view fed by the same BFF the dashboard polls.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->
<script lang="ts">
  import type { SwarmSnapshot } from 'swisd-core/observability/index.js';
  import type { SwarmTopologyDTO } from '#lib/server/index.js';
  import { EmptyState } from '#lib/components/ui/index.js';
  import EngineRoomView from '#lib/components/EngineRoomView.svelte';

  let snapshot = $state<SwarmSnapshot | null>(null);
  let topology = $state<SwarmTopologyDTO | null>(null);
  let error = $state<string | null>(null);

  async function fetchTelemetry(): Promise<void> {
    try {
      const [snapRes, topoRes] = await Promise.all([
        fetch('/api/snapshot'),
        fetch('/api/topology'),
      ]);
      if (!snapRes.ok || !topoRes.ok) {
        throw new Error(`Telemetry unavailable (${snapRes.status}/${topoRes.status})`);
      }
      snapshot = await snapRes.json() as SwarmSnapshot;
      topology = await topoRes.json() as SwarmTopologyDTO;
      error = null;
    } catch (err) {
      error = err instanceof Error ? err.message : 'Unknown telemetry error';
    }
  }

  $effect(() => {
    void fetchTelemetry();
    const interval = setInterval(() => void fetchTelemetry(), 2000);
    return () => clearInterval(interval);
  });
</script>

{#if error}
  <EmptyState title={error} icon="swarm" />
{:else if snapshot && topology}
  <EngineRoomView {snapshot} {topology} />
{:else}
  <EmptyState title="Connecting to swarm..." icon="swarm" />
{/if}
