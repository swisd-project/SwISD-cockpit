<!--
1. Relative path: cockpit/src/routes/+layout.svelte
2. Description: Global Conductor Cockpit layout shell, stylesheet loader, theme regime controller, session lock overlay, and sovereignty observability.
3. Expects: SvelteKit child route content; theme persisted per device in localStorage.
4. Provides: Global theme import, [data-theme] propagation, responsive navigation shell, regime quick-flip, and session lock.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->

<script lang="ts">
  import type { Snippet } from 'svelte';
  import './layout.css';
  import { Button, Icon, ThemeToggle } from '#lib/components/ui';
  import { themeStore, sessionStore } from '#lib';
  import SessionLockOverlay from '#lib/components/SessionLockOverlay.svelte';
  import KeystoneLossBanner from '#lib/components/KeystoneLossBanner.svelte';

  let { children }: { children: Snippet } = $props();

  let sessionLocked = $state(false);
  let hasPassword = $state(false);
  let isBonded = $state(false);
  let isWhitelisted = $state(false);
  let isKeystone = $state(false);
  // Until the status fetch resolves, the overlay must not paint — a "false" hasPassword
  // is indistinguishable from "no password yet", so the setup form would flash on reload.
  let statusLoaded = $state(false);

  async function fetchShellStatuses(): Promise<void> {
    try {
      const [sessionRes, ownershipRes] = await Promise.all([
        fetch('/api/session/status'),
        fetch('/api/ownership/status')
      ]);
      
      if (sessionRes.ok) {
        const sData = await sessionRes.json() as { locked: boolean; hasPassword: boolean };
        sessionLocked = sData.locked;
        hasPassword = sData.hasPassword;
      }
      
      if (ownershipRes.ok) {
        const oData = await ownershipRes.json() as { isBonded: boolean; isWhitelisted: boolean; isKeystone: boolean };
        isBonded = oData.isBonded;
        isWhitelisted = oData.isWhitelisted;
        isKeystone = oData.isKeystone;
      }
    } catch (err) {
      console.error('[Layout] Status poll failed:', err);
    } finally {
      // Once the status is known, the overlay may paint (setup only if hasPassword is truly false).
      statusLoaded = true;
    }
  }

  function handleUnlock(): void {
    void fetchShellStatuses();
  }

  // Logout: re-lock the session (the password screen reappears), drop the picked session
  // so re-login forces a fresh pick, and re-poll so the overlay paints now, not on the
  // next 3s tick. /api/session is the 401-exception route, so this call is not gated.
  async function handleLogout(): Promise<void> {
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'lock' }),
      });
      if (res.ok) {
        sessionStore.set(null);
        await fetchShellStatuses();
      }
    } catch (err) {
      console.error('[Layout] Logout failed:', err);
    }
  }

  $effect(() => {
    themeStore.adopt();
    void fetchShellStatuses();
    const interval = setInterval(() => void fetchShellStatuses(), 3000);
    return () => clearInterval(interval);
  });
</script>

<style>
  .loading-spinner {
    position: fixed;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: var(--space-lg);
    background: var(--bg);
    color: var(--text-3);
  }
  .spinner-ring {
    width: 64px;
    height: 64px;
    border: 4px solid var(--border);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 1.5s linear infinite;
  }
  @keyframes spin {
    to { transform: rotate(360deg); }
  }
</style>

<SessionLockOverlay {statusLoaded} locked={sessionLocked} {hasPassword} {isBonded} onunlock={handleUnlock} />

{#if statusLoaded}
<div class="flex min-h-screen bg-bg text-text-1">
  <!-- SIDEBAR -->
  <aside class="hidden lg:flex w-64 flex-col border-r border-border bg-surface p-6">
    <h1 class="mb-8 text-2xl font-bold text-accent">SwISD</h1>

    <nav class="flex flex-col gap-2">
      <a href="/" class="flex items-center gap-3 rounded-md px-4 py-2 text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1">
        <Icon name="dashboard" size="sm" aria-hidden={true} />
        Dashboard
      </a>
      <a href="/engine" class="flex items-center gap-3 rounded-md px-4 py-2 text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1">
        <Icon name="monitor_speed" size="sm" aria-hidden={true} />
        Engine
      </a>
      <a href="/models" class="flex items-center gap-3 rounded-md px-4 py-2 text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1">
        <Icon name="folder" size="sm" aria-hidden={true} />
        Models
      </a>
      <a href="/settings" class="flex items-center gap-3 rounded-md px-4 py-2 text-text-2 transition-colors hover:bg-surface-2 hover:text-text-1">
        <Icon name="tune" size="sm" aria-hidden={true} />
        Settings
      </a>
    </nav>

    <div class="mt-auto pt-8 flex flex-col gap-3">
      <ThemeToggle regime={themeStore.regime} ontoggle={(next) => themeStore.flipRegime(next)} />
      <Button variant="danger" size="sm" icon="logout" onclick={handleLogout}>
        Logout
      </Button>
    </div>
  </aside>

  <!-- MAIN CONTENT -->
  <main class="flex flex-1 flex-col overflow-hidden">
    <KeystoneLossBanner {isBonded} {isWhitelisted} {isKeystone} />
    <div class="flex-1 overflow-auto p-4 lg:p-8">
      {@render children()}
    </div>
  </main>
</div>
{:else}
<div class="loading-spinner" role="status" aria-live="polite">
  <div class="spinner-ring"></div>
  <p>Loading cockpit…</p>
</div>
{/if}