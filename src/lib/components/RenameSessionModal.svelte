<!--
1. Relative path: cockpit/src/lib/components/RenameSessionModal.svelte
2. Description: Modal to rename the major session the bond rides in (a bond mutation, re-signed).
3. Expects: Open state, the current bond session name (for prefill), and close/renamed callbacks.
4. Provides: A themed, accessible modal mirroring FoundingModal; POSTs to /api/ownership/session.
5. SPDX-License-Identifier: MPL-2.0
6. Copyright (c) 2026 Homahuki GmbH
-->
<script lang="ts">
  import { Modal, TextField, Button } from '#lib/components/ui/index.js';

  interface Props {
    open: boolean;
    // The current bond session name — prefills the field each time the modal opens.
    session: string;
    onclose: () => void;
    onrenamed: (session: string) => void;
  }

  let { open, session, onclose, onrenamed }: Props = $props();

  let value = $state('');
  let loading = $state(false);
  let error = $state<string | null>(null);

  // (Re)prefill from the current bond session. The effect only re-runs when `session`
  // changes, and that only happens after a rename (which closes the modal) — so while
  // the field is open and the bond is stable, it never clobbers what the user is typing.
  $effect(() => {
    value = session;
  });

  async function handleRename() {
    const next = value.trim();
    if (!next) return;
    loading = true;
    error = null;
    try {
      const res = await fetch('/api/ownership/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: next }),
      });
      if (!res.ok) throw new Error('Rename failed');
      onrenamed(next);
    } catch (err) {
      error = err instanceof Error ? err.message : 'Unknown error';
    } finally {
      loading = false;
    }
  }
</script>

<Modal {open} onclose={onclose} title="Rename Session">
  <p class="mb-4">Rename the major session this cockpit's bond rides in. Re-signs the Ownership Ledger (revision +1); a change re-derives the swarm id, so existing peers re-group on the next sync.</p>
  <TextField label="Session" bind:value={value} placeholder="e.g. office" />
  {#if error}
    <p class="mt-2 text-sm" style="color: var(--danger);">{error}</p>
  {/if}

  {#snippet footer()}
    <Button variant="ghost" onclick={onclose}>Cancel</Button>
    <Button variant="primary" onclick={handleRename} disabled={loading || !value.trim()}>
      {loading ? 'Renaming...' : 'Rename Session'}
    </Button>
  {/snippet}
</Modal>
