<!--
- Path: 12_SwISD-collection/SwISD-cockpit/mcp/BACKLOG.md
- Description: Work ledger for swisd-cockpit — phases, tasks, state.
- Input: Owner tasks and completed work.
- Output: Open and done items with state markers.
- Provides: Task state. Never holds locked decisions (GOSPEL.md owns those).
-->

# SwISD-Cockpit backlog

State markers (standard §3): `[ ]` open · `[~]` under development · `[x]` done and tested.

- [x] Onboarding wizard UI (from 03_Swisd cockpit routes). Done (commit 03a3b29): owner chose Road A (bench); route `/wizard` renders swisd-core `provision/wizardPage` template in device frame with simulated portal backend (join → 202, status poll from bench controls). Files: `src/routes/wizard/` + `src/lib/server/wizardBench.ts`. Provision engine: `../SwISD-core` (`src/provision/`).
- [ ] Live passthrough wizard surfaces (real portal join/status, not bench) — deferred by owner's Road A choice.

- [ ] Password-login option (keystone + recovery-phrase fallback covers MVP).
- [ ] Trust-gossip between cockpit and nodes.
- [x] First push to GitHub done — remote https://github.com/swisd-project/SwISD-cockpit.git, main at a832b97 (in sync with origin/main).
- [ ] No test suite yet (no test script; bondtest.ts is scratch).

## Shipped work (2026-12, main at a832b97, in sync with origin/main)
- [x] Restructure to collection paths — repo now at 12_SwISD-collection/SwISD-cockpit; deps to sibling names (0612836).
- [x] C-1 default-deny gate re-applied in hooks.server.ts; svelte-check 0/0, 22/22 green (f26c5f2).
- [x] Multi-bond cut: per-bond sessions + new ownership routes + 500 symptom fix (dcf09f7).
- [x] Layout standard: drop PageShell, add Panel titleAction; Engine Room tidy + nav icon (a832b97).

## Swarm task I/O (experiment bench)
- [ ] In-process executor stub + dev bench route to run a task through the envelope without hardware
- [ ] Task status display in Engine Room (frames → progress/done/failed states)
