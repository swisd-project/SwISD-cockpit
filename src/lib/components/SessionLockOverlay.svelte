<!--
1. Relative path: cockpit/src/lib/components/SessionLockOverlay.svelte
2. Description: Full-screen overlay for the UI-only session lock.
3. Expects: Lock state and unlock callback.
4. Provides: A themed, accessible lock screen.
-->
<script lang="ts">
  import { TextField, Button, Select } from '#lib/components/ui/index.js';
  import { sessionStore } from '#lib';
  import FoundingModal from '#lib/components/FoundingModal.svelte';
  import RecoveryPhraseDisplay from '#lib/components/RecoveryPhraseDisplay.svelte';

  interface Props {
    statusLoaded: boolean;
    locked: boolean;
    hasPassword: boolean;
    isBonded: boolean;
    onunlock: () => void;
  }

  let { statusLoaded, locked, hasPassword, isBonded, onunlock }: Props = $props();

  let phrase = $state('');
  let confirm = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);
  let pendingFounding = $state(false);
  let recoveryPhrase = $state<string | null>(null);
  // The bondId the just-founded bond returns, committed to the store once the phrase is secured.
  let pendingBondId = $state('');

  // The login dropdown lists the bonds the node holds (the public /api/sessions catalog,
  // reachable before unlock). The user picks one, then unlocks with the one global password.
  // Pick is required: a bond must be chosen before the password is spent. The bond persists in
  // the store. "Create new session" founds a new bond (unlock-then-found, the found ceremony).
  let catalog = $state<{ bondId: string; session: string; swarmName: string }[]>([]);
  let catalogLoaded = $state(false);
  // '' = no pick yet (falsy, so the pick-required guard catches it); a real bondId once chosen;
  // CREATE_NEW = the user wants to found a new bond (the found ceremony runs after unlock).
  const CREATE_NEW = '__found';
  let selectedBond = $state<string>(sessionStore.current ?? '');

  $effect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/sessions');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json() as { sessions: typeof catalog };
        catalog = data.sessions;
      } catch {
        catalog = [];
      } finally {
        catalogLoaded = true;
      }
    })();
  });

  // One option per bond (value = bondId, label = the session the bond rides in) plus a
  // "Create new session" option that runs the founding ceremony. 'unknown' shows 'Ungrouped'.
  const sessionOptions = $derived(
    [
      ...catalog.map((b) => ({
        value: b.bondId,
        label: b.session === 'unknown' ? 'Ungrouped' : b.session,
      })),
      { value: CREATE_NEW, label: 'Create new session' },
    ],
  );

  // Show only once the status is known — otherwise a "false" hasPassword (pre-fetch)
  // flashes the setup form on reload. Setup is first-run only (hasPassword is truly false).
  // The overlay ALSO stays alive while a ceremony is in-flight (pendingFounding / recovery
  // shown) — otherwise the setup() POST unlocks the backend session, the poll flips
  // locked/hasPassword, and the overlay (and its FoundingModal) unmounts before you can
  // click "Found Swarm".
  const ceremonyActive = $derived(pendingFounding || recoveryPhrase !== null);
  const show = $derived(statusLoaded && (ceremonyActive || locked || !hasPassword));
  const setupMode = $derived(!hasPassword);

  // Setup is a two-stage ceremony: set the session password, then (if the swarm is not
  // yet bonded) run the founding so the 128-bit recovery phrase is shown exactly once.
  function submit() {
    if (setupMode) return setup();
    unlock();
  }

  // Enter in a field submits the form; the submit button and Enter share one path.
  function handleFormSubmit(e: Event) {
    e.preventDefault();
    submit();
  }

  // Commit the picked bond to the store (the dashboard reads it). '__found' is committed later,
  // from the found result's bondId (onRecoveryClose), since the new bondId is unknown until then.
  function commitBond() {
    if (selectedBond && selectedBond !== CREATE_NEW) sessionStore.set(selectedBond);
  }

  async function setup() {
    if (!selectedBond) {
      error = 'Pick a session first';
      return;
    }
    if (!phrase || phrase !== confirm) {
      error = phrase === confirm ? 'Enter a password' : 'Passwords do not match';
      return;
    }
    loading = true;
    error = null;
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set', phrase })
      });
      if (!res.ok) throw new Error('Set failed');
      // Password is set and persisted; open the cockpit. Commit the picked bond, then found a
      // new bond if asked (CREATE_NEW) or the node is unbonded — to receive the recovery phrase.
      commitBond();
      if (selectedBond === CREATE_NEW || !isBonded) {
        pendingFounding = true;
        return;
      }
      onunlock();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Set failed';
    } finally {
      loading = false;
    }
  }

  async function unlock() {
    if (!selectedBond) {
      error = 'Pick a session first';
      return;
    }
    if (!phrase) return;
    loading = true;
    error = null;
    try {
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', phrase })
      });
      if (!res.ok) throw new Error('Invalid password');
      commitBond();
      // "Create new session" founds a new bond (unlock-then-found) before opening the cockpit.
      if (selectedBond === CREATE_NEW) {
        pendingFounding = true;
        return;
      }
      onunlock();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Action failed';
    } finally {
      loading = false;
    }
  }

  // Founding cancelled but the password is already set — finish setup without the ceremony.
  function onFoundingClose() {
    pendingFounding = false;
    onunlock();
  }

  // The recovery phrase is secured — commit the just-founded bond as the active bond, then open.
  function onRecoveryClose() {
    recoveryPhrase = null;
    if (pendingBondId) sessionStore.set(pendingBondId);
    onunlock();
  }
</script>

{#if show}
  {#if !pendingFounding && recoveryPhrase === null}
  <div class="lock-overlay" role="alertdialog" aria-modal="true" aria-labelledby="lock-title" tabindex="-1">
    <div class="lock-content">
      <h2 id="lock-title" class="text-2xl font-bold mb-4" style="color: var(--accent);">{setupMode ? 'Cockpit Setup' : 'Cockpit Locked'}</h2>
      <p class="mb-6 text-text-2">{setupMode ? 'Set a session password to open the cockpit.' : 'Enter your session password to regain access.'}</p>
      <form onsubmit={handleFormSubmit}>
        <Select
          label="Session"
          bind:value={selectedBond}
          options={sessionOptions}
          helper={catalogLoaded ? undefined : 'Scanning local network...'}
        />
        <TextField label="Session Password" type="password" bind:value={phrase} />
        {#if setupMode}
          <TextField label="Confirm Password" type="password" bind:value={confirm} />
        {/if}
        {#if error}
          <p class="mt-2 text-sm" style="color: var(--danger);">{error}</p>
        {/if}
        <div class="mt-6 flex justify-end">
          <Button
            variant="primary"
            type="submit"
            disabled={loading || !selectedBond || (setupMode ? !phrase || !confirm : !phrase)}
          >
            {loading ? 'Please wait...' : setupMode ? 'Set Password' : 'Unlock'}
          </Button>
        </div>
      </form>
    </div>
  </div>
  {/if}

  <FoundingModal open={pendingFounding} onclose={onFoundingClose} onfound={(phrase, bondId) => { pendingFounding = false; recoveryPhrase = phrase; pendingBondId = bondId; }} />
  <RecoveryPhraseDisplay open={recoveryPhrase !== null} phrase={recoveryPhrase ?? ''} onclose={onRecoveryClose} />
{/if}

<style>
  @layer components {
    .lock-overlay {
      position: fixed;
      inset: 0;
      z-index: 200;
      background: var(--bg);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: var(--space-xl);
    }
    .lock-content {
      /* CHAMELEON: make child inputs drink the darkest shade (--bg) so they're visible on the surface. */
      --field-bg: var(--bg);
      width: min(400px, 100%);
      background: var(--surface);
      border: 1px solid var(--border-strong);
      border-radius: var(--r-sm);
      padding: var(--space-xl);
      box-shadow: var(--shadow-modal, 0 0 40px rgba(0, 0, 0, 0.3));
    }
  }
</style>