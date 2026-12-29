// 1. Relative path: cockpit/src/lib/session.svelte.ts
// 2. Description: Shared active-bond store for the cockpit (one client-side source of truth).
// 3. Expects: The login dropdown picks a bond (each bond = one session); the dashboard reads
//    the same one to scope its view.
// 4. Provides: Reactive current bond + a set() that persists the choice across reloads.
// 5. SPDX-License-Identifier: MPL-2.0
// 6. Copyright (c) 2026 Homahuki GmbH

// The active bond is the bondId the user picked at login (0x + sha256(recoveryPhraseHash)).
// A bond IS a session in the multi-bond model, and two bonds can share a session name — so
// the store keys by the stable, unique bondId, never by the session string. One global
// password (unchanged) unlocks the cockpit; this store picks WHICH bond the cockpit holds.
// null = the user has not picked yet (the login dropdown is pick-required, so a fresh cockpit
// stays null until a bond is chosen).
const STORAGE_KEY = 'swisd-active-session';

let active = $state<string | null>(null);

// Hydrate from storage on first load (client-only — SSR never sees localStorage).
if (typeof window !== 'undefined') {
  try {
    active = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* Storage unavailable (private mode) — the session stays null, the user must pick. */
  }
}

export const sessionStore = {
  /** The active bondId, or null when the user has not picked one. */
  get current(): string | null {
    return active;
  },

  set(next: string | null): void {
    if (next === active) return;
    active = next;
    try {
      if (next) localStorage.setItem(STORAGE_KEY, next);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* Storage unavailable — the session is in-memory only for this load. */
    }
  },
};
