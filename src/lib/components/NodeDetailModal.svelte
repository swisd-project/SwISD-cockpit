<!--
1. Relative path: cockpit/src/lib/components/NodeDetailModal.svelte
2. Description: Modal for viewing and customizing a specific swarm node's identity and triggering manual pings.
3. Expects: Selected peer DTO, open state, and close callback.
4. Provides: A themed, accessible modal with TextField for naming, icon grid for device type, and a ping action button.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->
<script lang="ts">
  import type { TopologyPeerDTO, SwarmTopologyDTO } from '#lib/server/index.js';
  import type { DeviceType } from 'swisd-core/observability/index.js';
  import { Modal, TextField, Button, StatusPill } from '#lib/components/ui/index.js';
  import { peerOverrideStore } from '#lib/peerOverrides.svelte.js';

  import raspiIcon from '#lib/assets/icons/device-raspi.svg?raw';
  import arduinoIcon from '#lib/assets/icons/device-arduino.svg?raw';
  import androidIcon from '#lib/assets/icons/device-android.svg?raw';
  import iosIcon from '#lib/assets/icons/device-ios.svg?raw';
  import windowsIcon from '#lib/assets/icons/device-windows.svg?raw';
  import linuxIcon from '#lib/assets/icons/device-linux.svg?raw';
  import appleIcon from '#lib/assets/icons/device-apple.svg?raw';
  import unknownIcon from '#lib/assets/icons/device-unknown.svg?raw';

  interface Props {
    open: boolean;
    peer: TopologyPeerDTO | null;
    topology: SwarmTopologyDTO | null;
    onclose: () => void;
  }

  let { open, peer, topology, onclose }: Props = $props();

  const deviceOptions: { type: DeviceType; label: string; icon: string }[] = [
    { type: 'raspi', label: 'Raspberry Pi', icon: raspiIcon },
    { type: 'linux', label: 'Linux', icon: linuxIcon },
    { type: 'windows', label: 'Windows', icon: windowsIcon },
    { type: 'apple', label: 'Apple', icon: appleIcon },
    { type: 'android', label: 'Android', icon: androidIcon },
    { type: 'ios', label: 'iOS', icon: iosIcon },
    { type: 'arduino', label: 'Arduino', icon: arduinoIcon },
    { type: 'unknown', label: 'Unknown', icon: unknownIcon },
  ];

  let customName = $state('');
  let selectedIcon = $state<DeviceType>('unknown');
  let isPinging = $state(false);
  let pingStatus = $state<'idle' | 'success' | 'error'>('idle');
  let pingMessage = $state('');
  let isRenaming = $state(false);
  let renameStatus = $state<'idle' | 'success' | 'error'>('idle');
  let role = $state<string | null>(null);
  
  // Guard against the 2-second telemetry poll overwriting the form state
  let lastOpenedPeerId = $state<string | null>(null);

  $effect(() => {
    if (open && peer && peer.peerId !== lastOpenedPeerId) {
      lastOpenedPeerId = peer.peerId;
      const override = peerOverrideStore.getOverride(peer.peerId);
      customName = override?.name ?? peer.hostname ?? '';
      selectedIcon = override?.icon ?? peer.deviceType;
      pingStatus = 'idle';
      renameStatus = 'idle';
      role = null; // the role is refetched below once the modal is open for this peer
    }
  });

  // Role is self-reported via mDNS and lives only in the discovery map, not the topology —
  // fetch it once on open (DiscoveryPanel is the same pattern), then read it back.
  $effect(() => {
    if (!open || !peer) {
      role = null;
      return;
    }
    void fetch('/api/discovery')
      .then((res) => (res.ok ? res.json() as Promise<{ nodes: { peerId: string; role: string }[] }> : null))
      .then((data) => {
        const found = data?.nodes.find((n) => n.peerId === peer.peerId);
        role = found?.role && found.role !== 'unknown' ? found.role : null;
      })
      .catch(() => { role = null; });
  });

  // Neighbours are DERIVED: the topology is a flat peer list (no edges). A node cooperates
  // with the other trusted+online peers.
  const cooperating = $derived(
    topology && peer
      ? topology.peers.filter(
          (p) => p.peerId !== peer.peerId && p.trustState === 'trusted' && p.presence === 'online',
        )
      : [],
  );

  function saveOverrides(): void {
    if (!peer) return;
    peerOverrideStore.setOverride(peer.peerId, {
      name: customName.trim() || undefined,
      icon: selectedIcon,
    });
  }

// Inside NodeDetailModal.svelte, find the triggerRename function and update the fetch call:

  async function triggerRename(): Promise<void> {
    if (!peer || !customName.trim() || isRenaming) return;
    isRenaming = true;
    renameStatus = 'idle';
    try {
      const res = await fetch('/api/system/hostname', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          peerId: peer.peerId, // <-- ADD THIS
          hostname: customName.trim() 
        }),
      });
      
      const data = await res.json() as { success: boolean; error?: string };
      
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Unknown rename error');
      }
      
      renameStatus = 'success';
      saveOverrides();
      setTimeout(() => { renameStatus = 'idle'; }, 2000);
    } catch (err) {
      console.error('[NodeDetailModal] Rename failed:', err);
      renameStatus = 'error';
    } finally {
      isRenaming = false;
    }
  }

  // Bare timestamp for the ping result line: DD.MM.YYYY, HH:MM:SS (local).
  function formatTimestamp(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  async function triggerPing(): Promise<void> {
    if (!peer || isPinging) return;
    isPinging = true;
    pingStatus = 'idle';
    pingMessage = '';
    try {
      const res = await fetch(`/api/peers/${encodeURIComponent(peer.peerId)}/ping`, { method: 'POST' });
      const data = await res.json() as { success: boolean; message?: string; error?: string };
      const outcome = data.success
        ? 'OK'
        : (data.message || data.error || `Ping failed (HTTP ${res.status}).`);
      pingMessage = `${formatTimestamp()} — ${outcome}`;
      pingStatus = data.success ? 'success' : 'error';
      setTimeout(() => { pingStatus = 'idle'; }, 2000);
    } catch {
      pingMessage = `${formatTimestamp()} — Ping failed (could not reach the BFF).`;
      pingStatus = 'error';
    } finally {
      isPinging = false;
    }
  }
</script>

<Modal {open} onclose={onclose} width="min(800px, 100%)" hideHeader title={peer ? `Node Details: ${peer.peerId.slice(0, 8)}...` : 'Node Details'}>
  {#if peer}
    <div class="grid grid-cols-2 gap-4">
      <!-- LEFT column: interactive controls -->
      <div class="space-y-4">
      <div class="space-y-2">
        <TextField
          id="node-custom-name"
          label="Swarm Hostname"
          bind:value={customName}
          helper="Updates the core's persistent mDNS hostname globally."
        />
        <div class="flex justify-end">
          <Button 
            variant="primary" 
            size="sm" 
            onclick={triggerRename} 
            disabled={isRenaming || !customName.trim()}
          >
            {isRenaming ? 'Updating...' : 'Update Hostname'}
          </Button>
        </div>
        {#if renameStatus === 'success'}
          <p class="text-xs text-live text-right">Hostname updated successfully.</p>
        {:else if renameStatus === 'error'}
          <p class="text-xs text-danger text-right">Failed to update hostname.</p>
        {/if}
      </div>

      <div>
        <div class="text-xs font-semibold uppercase tracking-wider text-text-2 mb-2">Local Display Icon</div>
        <div class="grid grid-cols-4 gap-2" role="group" aria-label="Device Icon selection">
          {#each deviceOptions as opt}
            <button
              type="button"
              class="icon-picker-btn"
              class:icon-picker-btn--active={selectedIcon === opt.type}
              onclick={() => { selectedIcon = opt.type; saveOverrides(); }}
              aria-label={`Select ${opt.label} icon`}
              aria-pressed={selectedIcon === opt.type}
            >
              <div class="icon-svg">{@html opt.icon}></div>
              <span class="icon-label">{opt.label}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="flex items-center justify-between rounded-sm border border-border bg-bg p-3">
        <Button
          variant="secondary"
          size="sm"
          icon="wifi_tethering"
          onclick={triggerPing}
          disabled={isPinging}
        >
          {isPinging ? 'Pinging...' : 'Ping'}
        </Button>
        <span class="text-xs text-text-2">{pingMessage}</span>
      </div>
      </div>

      <!-- RIGHT column: read-only inspector -->
      <div class="space-y-4">
      <!-- READ-ONLY control inspector: what the cockpit can READ about this node.
           role is self-reported via mDNS; tasks are a count (no assignment path);
           neighbours are derived, since the topology is a flat list with no edges. -->
      <div class="space-y-2">
        <div class="text-xs font-semibold uppercase tracking-wider text-text-2">Control Inspector</div>

        <div class="rounded-sm border border-border bg-bg p-3 font-mono text-xs">
          <div class="flex justify-between py-1">
            <span class="text-text-3">Role</span>
            <span class="text-text-1">{role ? role : 'None — not yet chosen by the node'}</span>
          </div>
          <div class="flex justify-between py-1">
            <span class="text-text-3">Active Tasks</span>
            <span class="text-text-1">{peer.activeTaskCount ?? '—'}</span>
          </div>
        </div>

        <div>
          <div class="flex items-center justify-between mb-1">
            <span class="text-xs font-semibold uppercase tracking-wider text-text-2">Direct Neighbours</span>
          </div>
          <ul class="neighbour-log" role="log" aria-label="Direct neighbours this node cooperates with">
            {#each cooperating as n}
              <li class="flex justify-between py-1">
                <span class="text-text-1">{n.hostname ?? n.peerId}</span>
                <StatusPill status="live" label={n.trustState} />
              </li>
            {/each}
          </ul>
        </div>
      </div>

      <div class="rounded-sm border border-border bg-bg p-3 font-mono text-xs">
        <div class="flex justify-between py-1">
          <span class="text-text-3">Peer ID</span>
          <span class="text-text-1">{peer.peerId}</span>
        </div>
        <div class="flex justify-between py-1">
          <span class="text-text-3">mDNS Hostname</span>
          <span class="text-text-1">{peer.hostname ?? 'N/A'}</span>
        </div>
        <div class="flex justify-between py-1">
          <span class="text-text-3">Trust State</span>
          <span class="text-text-1 uppercase">{peer.trustState}</span>
        </div>
      </div>
      </div>
    </div>

    {#snippet footer()}
      <Button variant="ghost" onclick={onclose}>Close</Button>
    {/snippet}
  {/if}
</Modal>

<style>
  @layer components {
    .icon-picker-btn {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 8px 4px;
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: var(--r-sm);
      cursor: pointer;
      transition: all var(--duration-fast) var(--ease);
    }
    .icon-picker-btn:hover {
      border-color: var(--accent-2);
      background: var(--surface-2);
    }
    .icon-picker-btn--active {
      border-color: var(--accent);
      background: var(--surface-2);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .icon-svg {
      width: 24px;
      height: 24px;
      color: var(--text-1);
    }
    .icon-svg :global(svg) {
      width: 100%;
      height: 100%;
      fill: currentColor;
    }
    .icon-picker-btn--active .icon-svg {
      color: var(--accent);
    }
    .icon-label {
      font-size: 10px;
      color: var(--text-3);
      text-align: center;
      line-height: 1.2;
    }
    .icon-picker-btn--active .icon-label {
      color: var(--text-1);
      font-weight: 600;
    }
    .neighbour-log {
      list-style: none;
      margin: 0;
      padding: 0;
      max-height: 132px;
      overflow-y: auto;
      border-top: 1px solid var(--border);
    }
  }
</style>