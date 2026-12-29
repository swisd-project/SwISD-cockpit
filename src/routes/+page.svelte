<!--
1. Relative path: cockpit/src/routes/+page.svelte
2. Description: The main Conductor Cockpit dashboard. Polls the BFF for live swarm metrics, topology, and sovereignty state.
3. Expects: Svelte 5 runes, typed BFF API responses, and composable UI primitives.
4. Provides: A real-time, accessible, and strictly themed view of the swarm.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->
<script lang="ts">
  import type { SwarmSnapshot } from 'swisd-core/observability/index.js';
  import type { SwarmTopologyDTO, SessionGroupDTO } from '#lib/server/index.js';
  import { Button, Card, EmptyState, PageShell, Select, Stat } from '#lib/components/ui/index.js';
  import DiscoveryPanel from '#lib/components/DiscoveryPanel.svelte';
  import PendingTrustPanel from '#lib/components/PendingTrustPanel.svelte';
  import SwarmSidebar from '#lib/components/SwarmSidebar.svelte';
  import FoundingModal from '#lib/components/FoundingModal.svelte';
  import RenameSessionModal from '#lib/components/RenameSessionModal.svelte';
  import RecoveryPhraseDisplay from '#lib/components/RecoveryPhraseDisplay.svelte';
  import NodeDetailModal from '#lib/components/NodeDetailModal.svelte';

  let snapshot = $state<SwarmSnapshot | null>(null);
  let topology = $state<SwarmTopologyDTO | null>(null);
  let selectedPeerId = $state<string | null>(null);
  let telemetryError = $state<string | null>(null);

  // Multi-bond cockpit: the login dropdown is the multi-bond chooser (sessionStore); the
  // dashboard shows the PRIMARY bond's swarm/peer topology. It groups the discovered peers by
  // session -> swarm and lets the user switch between the primary bond's swarms. Swarm
  // identity comes from the wire (/api/swarms), relabelled to the primary bond's session.
  let swarmCatalog = $state<SessionGroupDTO[]>([]);
  // '' = no explicit pick, so activeSwarm falls back to the first swarm in the active session.
  let selectedSwarmId = $state('');

  // Sovereignty State
  let isBonded = $state(false);
  let setupOpen = $state(false);
  let renameOpen = $state(false);
  let recoveryPhrase = $state<string | null>(null);
  // The bond's current session name (from /api/ownership/status) — prefills the rename modal.
  let currentSession = $state('unknown');

  // The cockpit IS the conductor — it is always present. "No peers discovered yet" is a
  // swarmless state (no swarm to join), NOT "no node / waiting to boot". Greying out as
  // "Searching for swarm…" was the conflation: it hid a present-but-swarmless cockpit.
  const isGenesis = $derived(false);

  // The dashboard shows the PRIMARY bond's swarm/peer topology: the discovery fold relabels
  // 'unknown' peers to one bond (the primary), so it can't attribute peers to a picked
  // non-primary bond. currentSession is the primary bond's session (from /api/ownership/status),
  // so matching by it keeps the topology honest. The login dropdown is the multi-bond chooser.
  const activeSession = $derived(
    swarmCatalog.find((s) => s.session === currentSession) ?? swarmCatalog[0] ?? null,
  );
  // The selected swarm falls back to the first in the active session (so a fresh cockpit
  // shows something) and to null when the session has no swarms yet.
  const activeSwarm = $derived(
    activeSession?.swarms.find((w) => w.swarmId === selectedSwarmId) ?? activeSession?.swarms[0] ?? null,
  );
  // The switcher options are the active session's swarms; the label shows the advertised
  // swarm name (or "Nameless" for a swarm that advertises none).
  const swarmOptions = $derived(
    (activeSession?.swarms ?? []).map((w) => ({
      value: w.swarmId,
      label: w.swarmName === 'unknown' ? 'Nameless' : w.swarmName,
    })),
  );
  // The discovery view and the stats card scope to the SELECTED swarm: the topology carries
  // every peer, so filtering by the active swarm's advertised peerIds keeps both consistent.
  const activeSwarmPeerIds = $derived(
    new Set((activeSwarm?.peers ?? []).map((p) => p.peerId)),
  );
  const activeSwarmPeers = $derived(
    (topology?.peers ?? []).filter((p) => activeSwarmPeerIds.has(p.peerId)),
  );
  const activeSwarmSize = $derived(
    activeSwarmPeers.filter((p) => p.trustState === 'trusted' && p.presence === 'online').length,
  );
  const activeGhostCount = $derived(
    activeSwarmPeers.filter((p) => p.trustState === 'pending').length,
  );

  async function fetchTelemetry(): Promise<void> {
    try {
      const [snapRes, topoRes, ownRes, swarmRes] = await Promise.all([
        fetch('/api/snapshot'),
        fetch('/api/topology'),
        fetch('/api/ownership/status'),
        fetch('/api/swarms')
      ]);

      if (!snapRes.ok || !topoRes.ok) {
        throw new Error(`Telemetry unavailable (${snapRes.status}/${topoRes.status})`);
      }

      snapshot = await snapRes.json() as SwarmSnapshot;
      topology = await topoRes.json() as SwarmTopologyDTO;

      if (swarmRes.ok) {
        const swarmData = await swarmRes.json() as { sessions: SessionGroupDTO[] };
        swarmCatalog = swarmData.sessions;
      }

      if (ownRes.ok) {
        const ownData = await ownRes.json() as { isBonded: boolean; session: string };
        isBonded = ownData.isBonded;
        currentSession = ownData.session ?? 'unknown';
      }

      telemetryError = null;
    } catch (err) {
      telemetryError = err instanceof Error ? err.message : 'Unknown telemetry error';
    }
  }

  $effect(() => {
    void fetchTelemetry();
    const interval = setInterval(() => void fetchTelemetry(), 2000);
    return () => clearInterval(interval);
  });
</script>

<PageShell>

  {#if telemetryError}
    <Card title="Connection Error">
      <p style="color: var(--danger);">{telemetryError}</p>
    </Card>
  {:else if snapshot && topology}
    <div class="dashboard-grid flex flex-col gap-6 min-h-0" class:genesis-inactive={isGenesis}>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
        {#snippet bondAction()}
          {#if !isBonded}
            <Button variant="primary" size="sm" icon="flag" onclick={() => setupOpen = true}>
              Found Swarm
            </Button>
          {:else}
            <Button variant="primary" size="sm" icon="edit" onclick={() => renameOpen = true}>
              Rename Session
            </Button>
          {/if}
        {/snippet}
        <Card title="Swarm Overview" action={bondAction}>
          <Stat label="Swarm Size" value={activeSwarmSize.toString()} />
          <Stat label="Pending Trust" value={activeGhostCount.toString()} />
        </Card>
        <Card title="Conductor Load">
          <Stat label="Local Load" value={`${(snapshot.load.loadScore * 100).toFixed(1)}%`} />
          <Stat label="Backpressure" value={snapshot.load.backpressureState.toUpperCase()} />
        </Card>
        <Card title="Delivery Status">
          <Stat label="Supervisor" value={snapshot.delivery.supervisorPresent ? 'ONLINE' : 'OFFLINE'} />
          <Stat label="Heartbeat" value={snapshot.delivery.heartbeatOk ? 'OK' : 'STALE'} />
        </Card>
      </div>

      <div class="min-h-0 flex-1 flex flex-col gap-4">
        {#if swarmOptions.length > 1}
          <div class="max-w-xs">
            <Select label="Swarm" bind:value={selectedSwarmId} options={swarmOptions} />
          </div>
        {/if}
        <DiscoveryPanel
          {topology}
          swarmName={activeSwarm?.swarmName ?? null}
          filterPeerIds={activeSwarmPeerIds}
          onSelectPeer={(id) => selectedPeerId = id}
        />
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SwarmSidebar
          peers={topology.peers}
          events={snapshot.recentEvents}
          onSelectPeer={(id) => selectedPeerId = id}
        />
        <PendingTrustPanel />
      </div>
    </div>

    {#if isGenesis}
      <div class="genesis-overlay" role="alert" aria-live="polite">
        <div class="genesis-content">
          <div class="genesis-spinner" aria-label="Searching for swarm"></div>
          <h2 class="text-2xl font-bold mt-6" style="color: var(--text-2);">Searching for swarm...</h2>
          <p class="mt-2 text-center" style="color: var(--text-3);">The cockpit will wake up when the first peer connects.</p>
        </div>
      </div>
    {/if}
  {:else}
    <EmptyState title="Connecting to swarm..." icon="swarm" />
  {/if}

  <NodeDetailModal 
    open={selectedPeerId !== null} 
    peer={topology?.peers.find(p => p.peerId === selectedPeerId) ?? null} 
    topology={topology}
    onclose={() => selectedPeerId = null} 
  />

  <FoundingModal 
    open={setupOpen && !recoveryPhrase} 
    onclose={() => setupOpen = false} 
    onfound={(phrase) => { recoveryPhrase = phrase; }} 
  />

  <RenameSessionModal 
    open={renameOpen} 
    session={currentSession} 
    onclose={() => renameOpen = false} 
    onrenamed={(next) => {
      // The bondId (sessionStore) is stable across a rename, so the store is untouched; the
      // dashboard re-matches the relabelled session via the re-fetched currentSession below.
      renameOpen = false;
      void fetchTelemetry();
    }} 
  />

  <RecoveryPhraseDisplay 
    open={recoveryPhrase !== null} 
    phrase={recoveryPhrase ?? ''} 
    onclose={() => { recoveryPhrase = null; setupOpen = false; void fetchTelemetry(); }} 
  />
</PageShell>

<style>
  @layer components {
    .dashboard-grid {
      transition: filter 0.5s ease, opacity 0.5s ease;
    }
    .genesis-inactive {
      filter: grayscale(100%) blur(2px);
      opacity: 0.3;
      pointer-events: none;
      user-select: none;
    }
    .genesis-overlay {
      position: fixed;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 50;
      /* pointer-events: none — the dashboard is already locked by .genesis-inactive's
         own pointer-events: none; this overlay is a visual "searching…" indicator, not a
         click gate. (auto here ate every click in the bench, where peers never connect.) */
      pointer-events: none;
    }
    .genesis-content {
      text-align: center;
      padding: 2rem;
    }
    .genesis-spinner {
      width: 64px;
      height: 64px;
      border: 4px solid var(--border);
      border-top-color: var(--accent);
      border-radius: 50%;
      animation: spin 1.5s linear infinite;
      margin: 0 auto;
    }
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
  }
</style>