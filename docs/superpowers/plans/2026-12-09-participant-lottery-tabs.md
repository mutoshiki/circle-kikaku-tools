# Participant lottery and tab navigation implementation plan

> **For agentic workers:** Use superpowers:executing-plans for native implementation in this session.

**Goal:** Replace redundant roster selection controls with a capacity-aware lottery draft and restore the permanent tab editor tab.
**Architecture:** Pure lottery service builds candidates and validates/draws drafts; React owns drafts; an explicit store command atomically confirms names and vehicle policy using existing entity synchronization.
**Tech Stack:** React, Carbon, Web Crypto, Node tests, Playwright, Firebase Emulator.
**Spec:** docs/superpowers/specs/2026-12-09-participant-lottery-tabs-design.md (approved by user).

## Global constraints

No production business data writes. Preserve tombstones; explicit re-add uses a new ID. Draft operations never save. Capacity excludes the driver. Manual roster uses individual add/edit/delete. Use existing Release / Readiness and React Production Release.

## Review focus

Missing capacities must not silently default; repeated applicant identities must not count twice; unused cars must stay disabled after form updates; concurrent roster edits must reject old confirmations; editing tabs must remain reachable when every other tab is hidden.

### 1. Lottery domain and store

- [x] Create `apps/react/src/services/participant-lottery.js`: `lotteryCandidates(room, applicants)`, `lotteryConditionsKey(room)`, `drawParticipants({keys, fixed, count}, randomIndex)`, `validateLottery(...)`.
- [x] Add meaningful tests in `apps/react/tests/participant-lottery.test.mjs`: fixed drivers, no duplicates, integer bounds, missing/zero capacity, manual candidates, same-name identity, stale draft and new-ID explicit re-add.
- [x] Add `confirmLottery` to room-store; consume `{conditionsKey, selectedKeys, vehicles}`; reuse applySelection with explicit restoration opt-in; apply selected/disabled vehicle policy; enforce drivers selected and capacities valid. Persist policy and shared patch; retain legacy policy handling in ensureDriver. Generate domain from owners.
- [x] Test local save/reload, remote patch application, form-update policy retention and deletion non-revival except explicit confirm. Use preconditions for relevant shared room data.
- [x] Commit passing domain/store changes.

### 2. Participant UI

- [x] Create `ParticipantLottery.jsx` using Carbon fieldsets, checkboxes, inputs, buttons and existing confirmation modal. Settings -> draw/manual selection -> result -> confirm/cancel; fixed drivers cannot be removed; condition changes invalidate results.
- [x] Integrate into Participants; remove manual-only selection branch and old selection toggle/copy. Normal form roster exposes one lottery action. Confirm impacts list removed people/cars and explicit restorations.
- [x] Browser test `participant-lottery.spec.js`: draft cancellation, capacity defaults/override, driver retention, unselected car, manual adjustment, fresh identity re-add, stale metadata; mobile/desktop both themes and focus.
- [x] Update obsolete tests to exercise replacement flow without losing their deletion/filter/focus assertions.
- [x] Commit passing UI changes.

### 3. Tab editor navigation

- [x] Restore system editor to every tab list, keep list visible on editor, render editor in its panel, remove header callback/menu item.
- [x] Update routing/navigation browser tests and exact tab-count expectations. Test direct links, history, all-hidden, standalone, legacy entry and keyboard/overflow.
- [x] Verify Carbon styles and document evidence; commit.

### 4. Review and release

- [ ] Run changed unit/browser suites and relevant Emulator/shared/legacy checks, capture local-only identity-checked previews at 390/1280 light/dark.
- [ ] Fresh whole-branch review; resolve important findings.
- [ ] Push PR, CI, merge, exact main SHA Readiness, existing production release and both browser smokes; verify run-scoped cleanup and root/react manifests.

## Execution ledger

- 2026-12-09: User approved implementation. Native execution; no repeated approval step. Existing untracked dist-offline-test preserved.

- Ruling: retain one physical outbox record with an ordered logical queue around guarded confirmations. Later ordinary edits cannot erase guard/dependency metadata, and rejected lottery-created identities cannot be recreated by dependent edits. Existing unguarded coalescing remains compatible.
- Ruling: preserve existing manual vehicle capacities up to99; new unanswered form capacities require input. Driver-only capacity0 is preserved through canonical migration, assignment and randomization conditions.
- Review: fresh reviewer identified guard loss, policy overwrite, identity matching and impact-copy gaps; fixed with regressions. Final followup reviewer was unavailable due usage limit, so the last scoped fixes were checked locally with regression tests.
- Local evidence: full unit241 passed before the last additional expiry regression (sync-service21 passed); Emulator7 passed after queue/policy fixes; targeted browser114/116 passed, then final20/20 including the corrected mobile shell and zero-person case. Legacy static contracts passed. Preview identity, four theme/viewport states and Carbon audit verified. CI remains the final whole-matrix gate.

- User steering: initial UI was too raw; moved vehicle/fixed/manual controls into optional Accordion, showed selected names without checkboxes by default, moved result adjustments to overflow menu, and removed redundant first-confirm modal when no impact needs review.
- User steering: use ordinary-room data at realistic scale. Added normal command/form-metadata fixture with fictitious names,4 cars20 occupied seats and5 cars25 occupied seats. Both pass browser and Emulator confirmation/allocation/reload paths without debug-sample runtime.
- Follow-up local evidence: simplified browser64/64 and realistic-name lottery28/28 passed; Emulator9/9 passed. Full CI found obsolete strict header-menu and standalone tab arrays; updated those expectations to the new permanent tab and retained their full exact-list assertions.
