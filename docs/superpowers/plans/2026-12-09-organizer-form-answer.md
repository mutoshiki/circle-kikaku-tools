# Organizer form answer implementation plan

> Use superpowers:executing-plans for native execution in this session.

**Goal:** Optional organizer answers at form creation, normal response persistence, organizer badges, mandatory lottery participation.
**Architecture:** Portal package canonicalizes bounded optional input; worker submits with a recoverable journal and publishes stable organizer identity; Circle derives roles from shared applicant IDs.
**Tech Stack:** React/Carbon, Google Apps Script, Firebase Rules/Emulator, Node tests, Playwright.
**Spec:** docs/superpowers/specs/2026-12-09-organizer-form-answer-design.md (user approved the behavior and instructed continued implementation).

## Constraints and review focus

Preserve existing work/untracked files. No normal production-room writes. No duplicate submission after an uncertain outcome. No names-only organizer matching. Private student/LINE/department answers must not enter shared room snapshots. Old requests without organizer remain byte/hash compatible. Fixed organizers cannot be removed through a crafted lottery confirmation. Tombstones must not revive on sync.

### 1. Creation input and worker
- [x] RED/GREEN: package optional input validation, room-scoped draft retention, old input unchanged.
- [x] Add optional Carbon fields and conditional required validation in portal packages/form-maker; versioned package export.
- [x] RED/GREEN: worker queue validation/hash compatibility; organizer response creation, journal recovery/no duplicate, optional no-op.
- [x] Worker creation/managed-sync publish organizer identity and preserve role across incremental/full sync and reanswers without exposing private answers.
- [x] Add bounded Rules/schema support with Emulator negative tests. Preserve current Portal-managed worker source and verify actual merged source contracts.

### 2. Roster and lottery
- [x] RED/GREEN: organizer mandatory with or without car, stable identity, duplicate names, tombstones, crafted confirmations.
- [x] Add organizer badge to roster/result and disable removal from mandatory selection; legacy compatibility; generated domain.
- [x] Browser normal-room fixtures at 4/5 full cars; optional input, reload, light/dark, mobile/desktop, error and keyboard.

### 3. Review and release
- [x] Whole-branch fresh-context review; resolve important findings.
- [ ] Source PRs/CI, worker backup/target/compatibility deployment and Rules release gates.
- [ ] Circle exact-main Readiness, standard React Production Release, both-browser production smoke, cleanup and manifests. Actual form acceptance only in tracked dedicated test resources.

## Execution ledger

- 2026-12-09: Circle branch codex/organizer-form-answer from main 1b31a840. Portal worktree from main b7bb7fc; worker from main 316a534. Existing unrelated untracked files preserved. Current public Circle baseline 1b31a840 / c1d041eed5bf77e6fef17f67599626662393220cf2b9b86239b3c699ae8a4fd3.
- 2026-12-10: Actual worker owner is Portal `apps-script/form-maker-worker/Code.js`, which includes current fast callback, early result, public form URL and empty-meta fixes absent from the older worker main. Preserved these through source merge. Actual-source12/12 checks and re-review pass after fixing full-process checkpoint recovery (both persisted and unpersisted outcomes). Circle unit245, legacy36, Rules4 and SDK Emulator9 pass. Browser16/16 covers organizer and creation; prior adjacent lottery28/28 also pass. Runtime/source backups match live baselines. Publication remains pending.
- 2026-12-10: Final optional-note disclosure and checkbox alignment passed creation8/8 across Chromium/WebKit desktop/mobile. Ordinary preview reviewed at390/1280px in light/dark, including keyboard opt-in and full25-person result; no overflow/runtime errors or production requests. Portal PR38 first head CI passed; final UI follow-up and Circle PR pending.
