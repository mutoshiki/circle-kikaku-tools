# 作業元・プレビュー対応表

## 企画ホームの進捗とデバッグ用データ

- ブランチは `codex/project-home-workflow`、公開版の起点は `9851bb3768226f026e4586a454eef09debb0e117`。作業版のプレビューはローカル専用。
- 登山は `/?debugStage=hike:new`、スキーは `/?debugStage=ski:new`、お出かけは `/?debugStage=outing:new` から開く。画面の「デバッグ用の企画・段階を選ぶ」で切り替えられる。
- 確認できる段階は `new`、`issued`、`recruiting`、`closed`、`confirmed`、`prep`、`expenses`、`collection`、`funding`、`payout`、`complete`。
- 編集したデータはブラウザータブ内の種類・段階ごとに保持する。「企画作成直後に戻す」は、表示中の種類の作成直後のデータを初期化して開く。別の段階や別の種類に対する編集は保持される。
- このデータはローカル同期でのみ有効。各段階にある応募フォームと回答は架空で、Firebaseや実際のGoogleフォームには送信しない。

## 2026-12-13 サイトレビューの改善

- 作業ツリーは `C:/Users/toshi/.codex/worktrees/site-review-implementation/circle-kikaku-tools`、ブランチは `codex/site-review-implementation`。公開manifestの `e784963cc1fb75d6c37f773478267703308647f3` が起点。
- ローカルプレビューは `http://127.0.0.1:4339/`。同名者の確認は `/?debugSample=all-tools&view=participants`、人数入力は `/?screen=create&start=settlement` で確認できる。
- 合成データを使い、名簿、人数入力、企画一覧、タブ0件、支払い、車割と班割、企画リンク、タブ順を390px幅で操作した。ブラウザー内のローカル保存を使う。

## 2026-12-10 ordinary sample projects

- Worktree: `C:/Users/toshi/.codex/worktrees/site-audit-fixes/circle-kikaku-tools`, branch `codex/ordinary-samples`, base/public source baseline `6e7e8da36bec4beb0d3a3d542431c6b8bdfa8261`, refreshed asset digest `10b4c02178e94dc51b60228a9481e6366994d43d7899b304025a8928dbf94ab5`.
- Production examples are the normal form-linked room E2D46028 (25 responses, 20 confirmed, four full cars) and manual room FBC8FADC (25 participants, five full cars). Both contain saved fictional expense values and mixed collection/vehicle payment records. These rooms are user-requested examples; do not use them as release smoke rooms or remove them during cleanup.
- Local-only preview at `http://127.0.0.1:4303/` was built with the latest public source SHA as its baseline and verified using `check:preview`; the served index and all 8 bundled assets matched the worktree build. It did not use either production room or any production link for data entry.
- The sample entry test passed 4/4 across Chromium/WebKit desktop/mobile at 390×667 and 1280×900, light/dark. It confirmed the current room remains untouched, both links open separate tabs, and keyboard activation works. Final production side-browser checks also loaded both ordinary rooms and verified their shared state.
- Final production evidence: PR #163 merged as main SHA `d907e3f8d58f105d5b85ff87a4363bb9ceede3bb`; `React Production Release` run `48446663578` passed compatibility and root smoke in Chromium/WebKit, both smoke-room cleanup checks, and rollback artifact capture. The root and `/react/` manifests match source SHA `d907e3f8d58f105d5b85ff87a4363bb9ceede3bb` and asset digest `68f221681fb0f44739048c745762cf7bb7d65ff4e0193300ccb944c03b5ff148`.
- Final side-browser check used the published root. The form-linked example loaded 25 answers/20 confirmed people/four full cars, and the manual example loaded 25 people/five full cars. All nine cars showed saved fuel, cooperation, toll, and parking costs. Collection was restored to 8/16 and 10/20; vehicle payments remained 1/4 and 2/5. A temporary collection toggle synced to the other tab, then was restored and confirmed after reload in both rooms. Expense edits were canceled without changing values. Tab/Shift+Tab/Enter/Escape worked in the sample dialog; at 390×667 there was no horizontal overflow and both links and close action were keyboard reachable. The IAB viewport was reset afterward. IAB displayed light mode; its theme capability is unavailable, while the automated suite covered light and dark. Both sample tabs remain open as deliverables; the existing user room was untouched. Sample tab console errors: none.
- Additional results: React unit 252/252; Auth/RTDB Emulator 9/9 including full 4-car/20-person and 5-car/25-person rosters and legacy reads; static contracts 36/36; focused browser suite 230 passed with two existing WebKit skips in `modal-layout.spec.js`; ordinary sample UI audit 8/8. The sample-only suite has no skips.
- The untracked `apps/react/dist-offline-test/` directory is unrelated and must not be staged or modified.

## 2026-12-10 organizer form answers

- Circle: existing site-audit-fixes worktree, branch `codex/organizer-form-answer`, baseline public SHA `1b31a840f6c214f2452e5b238ea0fee3c735e215`, asset digest `c1d041eed5bf77e6fef17f67599626662393220cf2b9b86239b3c699ae8a4fd3` (refreshed before review).
- Portal owner: `C:/Users/toshi/.codex/worktrees/organizer-form-answer/sanpokai-kikaku-portal`, package1.0.16 and current `apps-script/form-maker-worker/Code.js`. Preserve its fast callback/public form result/empty metadata fixes; the older worker repository is a research reference rather than the active release source.
- Use fresh local-only preview port4301, built and identity checked against the above baseline before visual review. Ordinary synthetic4/5-car rooms use regular room data; no special debug-sample runtime or production room mutations.
- Release order: additive Rules and dedicated worker compatibility first, then Portal and Circle frontend. Current live worker/Rules were backed up and match source bases; no live mutation performed at this entry's creation.

## 2026-12-09 participant lottery and editor tab

- Branch `codex/participant-lottery-tabs` in the existing site-audit-fixes worktree.
- Public baseline refreshed: `3312015b03c4def3d5ed6c186fb33fd794207af6`, digest `de3e87e1e8950242f8bac2c974024cb0d3e8111a2b8409c17a19d4a81c7fe02a`.
- Lottery settings/results are local drafts, explicit confirmation writes roster and chosen vehicle policy. Header editor action is replaced by a permanent editor tab. Manual-only selection mode is removed.
- Verification uses ordinary room data created through regular commands and form metadata: 4 cars/20 full seats and 5 cars/25 full seats. No debug-sample runtime is used. Preview port 4299 is local-only and identity checked against the above baseline before visual review.


## 2026-12-09 project list open action

- Branch `codex/project-list-open-only`, existing site-audit-fixes worktree.
- Refreshed public manifest: source `0a7e4b5adee6d873106e006140753ab70cba85bd`, asset digest `b71aeffd99c58fa8203a68d2758a9b3ffe8992906acb628136a30f3d641ef057`.
- List uses original project names, list-only duplicate suffixes ordered by room ID, and one Carbon open action. Local aliases are no longer shown or editable.
- Preview and tests use synthetic local data only.


## 2026-11-28 site audit fixes

- Branch `codex/site-audit-fixes`, worktree `C:\Users\toshi\.codex\worktrees\site-audit-fixes\circle-kikaku-tools`.
- Public manifest refreshed on 2026-11-28. Source `9936ca75f275d3f114f13215356826eb3453e9a1`, asset digest `e5ff271fe11107877490e2764ddc2e7da34c0343457462e0aad0ab7fa5247578`.
- Local preview `http://127.0.0.1:4298/` is built from this worktree with `build:preview` and checked with `check:preview` against that public baseline. Its sync mode is local.
- Changed flows include adding people to a populated roster, resolving duplicate spreadsheet names before registration, showing confirmed participants in the normal roster, recording vehicle payments through the existing settlement command, and browser-local project aliases with project IDs and available event dates.
- Duplicate spreadsheet rows require distinct display names. Their original grades and driving answers remain attached to their rows. Repeated rows for one person can be removed from the pasted table.
- Unit/service verification passed 232/232. Final focused browser verification passed 48/48, payment-disclosure regression passed 4/4, payment keyboard regression passed 4/4, and light/dark modal boundary verification passed 8/8 across Chromium/WebKit desktop/mobile.
- The earlier 264-case matrix, built before the final responsive fix, passed 259 cases. Four failures used the old assertion that no unpaid state was visible; one exercised the older participant action layout. Final focused runs cover the corrected expectations and layout. The first focused run also exposed missing alias-dialog focus restoration, which was fixed. One WebKit preview-disclosure assertion failed once in the initial run and passed in the complete final focused run.
- The corrected disclosure expectation and participant layout were then rebuilt with the standard offline browser runner and passed 8/8 across the four projects.
- In-app browser review used synthetic local data at 390×844 and 1280×900. Mobile/desktop computed participant heading style was 14px/20px, and mobile duplicate-name inputs were 16px/24px. Viewport and emulated color preference were restored after review.
- Physical devices, assistive-technology reading, manual zoom, production synchronization, and real form creation were not exercised in this change.

この文書は、このworktreeの基準を記録したものです。作業開始ごとに、公開manifestを取り直して更新してください。ポート番号や画面の見た目だけでソースの一致を判断しません。

## 公開基準

- 公開URL: <https://mutoshiki.github.io/circle-kikaku-tools/>
- 確認日時: 2026-11-20（公開manifestを再取得）
- manifest: <https://mutoshiki.github.io/circle-kikaku-tools/release-build.json>
- 公開source SHA: `80372bea39646723a0a85260c022eedcbcd2e27e`（2026-11-20に再取得）
- 公開asset digest: `1be32a3f4b6191abe9da7de1d7c3064141067a0b185bf8c00395dc7eb21572d6`（同時取得）
- 公開サイトはReactのルートビルド。CIで`apps/react/dist`からPagesルートを構成する。
- 公開manifestからsource SHA・asset digestを再取得し、確認済み。

## 現在の実装プレビュー

- 日付: 2026-11-02
- 作業ブランチ: `codex/project-start-mobile-usability`（HEAD `ce17e5db3cafcf2b4a6374c833d53f0b2d765b83`。公開source SHAを祖先に持つ）
- 対象計画: `docs/superpowers/plans/2026-11-02-mobile-surface-and-tool-layout.md`
- プレビューは `apps/react/dist` から生成し、Vite preview `http://127.0.0.1:4296/` を照合済み。
- 確認ルームは `DEBUG-3AFDBB835FDB4218`（all-toolsサンプル）。全データはこのローカルoriginのlocalStorageに限り、Firebase・認証・Googleフォーム作成には接続しない。
- サイドブラウザーでForm Maker、参加者、登山計画書を確認。表示サイズ1280×720、ダークテーマ。モバイル幅はPlaywrightの390pxプロジェクトで検証し、Mountain Planの見出し・必須ラベル・日付欄の左右16px境界を確認した。
- `build:preview` と `check:preview` は公開manifest source SHA `e1c43ff3693d8d6a992e276b71c117b878b13e54` をbaselineに成功。照合時のworktree HEADは `ce17e5db3cafcf2b4a6374c833d53f0b2d765b83`、8個の配信assetが現在のworktree buildと一致。
- Side browser: 1280×720 dark。Form Makerの入力、参加者の通常一覧、Mountain Planの基本情報を確認。Mountain Plan見出し・ラベル・入力のmobile insetは390px Chromium geometry testで確認。iOS実機やscreen readerの確認ではない。
- 本番公開は行わない。

## 直近の作業元（2026-11-01まで）

- 専用worktree: `C:\Users\toshi\.codex\worktrees\project-management-integration\circle-kikaku-tools`
- branch: `codex/tabs-and-ui-behavior-consistency`
- 起点SHA: `9c7cc7bf96509785128165745517c9b36730806d`（2026-11-01に確認した公開manifest SHAと一致）
- この作業の主なReact owner: `apps/react/src/styles.scss`、`apps/react/src/components/ui/SectionHeading.jsx`、`ProjectEntry.jsx`、`Participants.jsx`、`ProjectToolsWorkspace.jsx`、`services/form-maker-workspace.js`
- 組込メーカー: Form Maker 1.0.7、Mountain Plan 1.0.9。ソースPRとPages production smokeは成功済み。
- 文字・余白の共通契約: `docs/design/react-typography-spacing.md`

## ブラウザーの使い分け

| 目的 | URL / 配信元 | 扱い |
|---|---|---|
| 実際の公開版を見る | `https://mutoshiki.github.io/circle-kikaku-tools/` | 読み取り専用の見た目参照。ライブの企画データは変更しない。版は毎回公開manifestで確認する。 |
| 以前から開かれている参照タブ | `http://127.0.0.1:4194/?room=PREVIEW-ORIGIN-VERIFY-20261011&view=seisan` | ユーザー指定のタブとして維持する。配信プロセス・build SHAを特定できるまでは、公開版や今回のpreviewと同一とは扱わない。 |
| このworktreeの変更後preview | `http://127.0.0.1:4292/?debugSample=all-tools&view=tools&room=DEBUG-TABS-20261101`（検証用port） | `apps/react/dist`をVite previewで配信。全ツールの架空サンプルはこのoriginのlocalStorageのみ。Firebase/Auth/本番ルーム・実フォーム作成には接続しない。 |

2026-11-01 tabs and UI behavior consistency: worktree `codex/tabs-and-ui-behavior-consistency`, source baseline `9c7cc7bf96509785128165745517c9b36730806d`. Preview URL `http://127.0.0.1:4292/?debugSample=all-tools&view=tools&room=DEBUG-TABS-20261101`; refresh the build/identity check before opening it. The debug sample and tab preferences are isolated to this preview origin.

2026-10-20 settlement detail refinement: preview URL `http://127.0.0.1:4281/?room=SETTLEMENT-DETAIL-20261020&view=seisan`. The in-app side-browser room uses only this preview origin's localStorage. A boundary example is currently stored there (per-person collection `¥1,234,567`, one detail `¥14,803,013`, long Japanese expense name); it is synthetic and does not affect the public site or another browser origin. Multiple driver names in the live side-browser view were not exercised.

2026-10-21 settlement workflow restructure: preview URL `http://127.0.0.1:4283/?room=SETTLEMENT-FLOW-LOCAL-20261021&view=seisan`. Port 4281 was stale and did not display this worktree's new UI; its process/tab was left untouched. Port 4283 is a fresh local-only Vite preview verified against the latest `apps/react/dist` build, and its synthetic sample is isolated to that origin's localStorage. The side-browser tab is marked as the current preview artifact. Mobile screenshots are saved under `.superpowers/sdd/2026-10-21-settlement-workflow-restructure/`.

## build・起動・照合

作業開始時に公開manifestを取得し、`sourceSha`を基準値にします。公開版が変わったらこの対応表を更新し、既存worktreeの基準を無言で入れ替えません。

```powershell
cd C:\Users\toshi\.codex\worktrees\project-management-integration\circle-kikaku-tools\apps\react
npm ci
npm run build:preview -- --baseline-source-sha 1936ea8dc7ff260e348946c25f295d8ce6563577
node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 4291 --strictPort
```

別のPowerShellで、ブラウザーで開く前に照合します。

```powershell
cd C:\Users\toshi\.codex\worktrees\project-management-integration\circle-kikaku-tools\apps\react
npm run check:preview -- --url http://127.0.0.1:4291/ --expected-source-sha 1936ea8dc7ff260e348946c25f295d8ce6563577
```

照合はmanifest基準SHA、worktreeのHEADとsource fingerprint、build metadata、配信中のHTMLとJS/CSSを確認する。ソースがbuild後に変わった場合、別worktree由来の場合、SHAやmetadataが違う場合は失敗する。成功は「このローカルpreviewが指定SHAを祖先に持つ現在のworktreeからbuildされ、ページ資産が一致する」ことを示す。公開manifestとpreviewを毎回取り直す前提なので、成功結果を次回の版確認に流用しない。

ローカルpreviewは公開source SHAからのビルドですが、データ接続をlocalに固定するため公開版と**同一バイナリではありません**。公開bundleの同一性はPages archiveの`assetDigest`で別に確認します。local previewは画面・ソース確認用です。

### データ接続

- `build:preview`は`VITE_REACT_SYNC_MODE=local`（未指定時もlocal）だけを許可し、Firebase設定値がある場合は停止する。
- Current sample room is `DEBUG-AB5CF31E9B9444DF` with `debugSample=all-tools`; data is synthetic and isolated to this origin. The unnecessary “初期状態に戻す” menu action has been removed.
- 検証用room: `PREVIEW-ORIGIN-VERIFY-20261011`。このroomの内容はこのブラウザoriginのlocalStorageにのみ保存する。
- 公開版の画面確認は読み取り専用にする。`148A7906`をlocal previewへ持ち込まず、検証用roomにsample dataを入れる。

## 以前の作業場所

### 2026-11-01 タブ編集・全画面の表示ルール統一

- 作業branch `codex/tabs-and-ui-behavior-consistency`。起点は公開source SHA `9c7cc7bf96509785128165745517c9b36730806d`。
- 最新local previewは `http://127.0.0.1:4292/?debugSample=all-tools&view=tools&room=DEBUG-BA87E067528B4EEA`。このroomは架空データで、preview originのlocalStorageだけに保存。Firebase/Auth、Google Forms、Apps Scriptには接続しない。
- Preview buildと配信中asset照合は起点SHAをbaselineに成功。manifest `sourceSha=9c7cc7bf96509785128165745517c9b36730806d`、asset digest `7e62879f2f70bb231237ff19c6b5c56623c44f8dca4d6447b2073aedebe19616`。
- Unit tests: 182/182 passed。Final browser matrix: 532 cases, 530 passed, 2 skipped, 0 failed across Chromium/WebKit desktop/mobile (20.1 minutes). The initial 30s limit on the WebKit-mobile all-tools sample flow timed out once during the combined suite; it passed twice in isolation (18.9s and 19.0s), was given a 60s budget, and passed in the final full matrix.
- Side-browser inspection covered tab editor, hidden/show tab change, inline Form Maker/Mountain Plan, participant selection, allocation overflow/capacity, settlement settings, and light/dark at the available fixed width (~536px). This is not a manual review of every modal or desktop viewport. Production release and production smoke have not been performed.

- `C:\Users\toshi\Documents\GitHub\circle-kikaku-tools`は`codex/react-migration-rc`上の既存作業場所。未コミット・未追跡変更85件をそのまま保持し、新しい作業の起点にしない。
- 既存の`public-current-parity` worktreeはAuth調査用のdirtyな別ブランチ。ここから公開版ソースを推測しない。
- 4184など、過去の誤ったローカルpreview portは再利用せず、現在のworktree・build・データ接続を照合してから新しい検証用portを選ぶ。

## 2026-10-26 site copy implementation

- Published baseline refreshed before preview: source SHA `5cbf3a4ab68af6909292412f03b7f389d7188c58`, asset digest `4233fce3d4bef9cbf74f182805f2d85b48ef55d28e35f532136c2916065ccd88` (retrieved from the live `release-build.json`).
- Isolated worktree: `C:\Users\toshi\.codex\worktrees\site-copy-improvements\circle-kikaku-tools`; build and preview identity checks use the published SHA as baseline.
- Local preview: `http://127.0.0.1:4284/?room=COPY-REVIEW-20261026&view=seisan`; local-only storage, synthetic regular sample. No production room/Firebase data used.
- Browser inspection included 393×852 and 1280×900 emulated viewports and light/dark themes. Modal evidence is recorded in `docs/design/react-typography-spacing.md`.

### 2026-10-28 vehicle action correction

- Public baseline refreshed: `f16105eca49f32da769b126f81825b8591dcd509`, asset digest `458bfb58fc370274b4ee73c709802a54539f9450504dea7c38c2b6a5dd7f1e49`.
- Same worktree, branch `codex/settlement-row-actions-from-main` (PR #115). Local-only preview remains `http://127.0.0.1:4284/?room=COPY-REVIEW-20261026&view=seisan`.
- Reproduced the misplaced arrow/label and narrowed amount column in the side browser. The corrected three-row header was inspected at 393×852 and 1280×900 in light/dark themes. Pointer and Space disclosure operations, collapsed-row expense editing, Escape dismissal and focus return were exercised. No horizontal page overflow was observed. The participant tab was also inspected.
- Physical-device behavior, browser zoom and screen readers were not manually exercised. Automated narrow-width cases cover 320px through desktop and both themes.

### 2026-10-28 cross-screen visual consistency

- Worktree: `C:\Users\toshi\.codex\worktrees\site-copy-improvements\circle-kikaku-tools`, branch `codex/cross-screen-visual-consistency`; public baseline at implementation start was `428224eba22e1358951c4002028b3fc5952af50e` (asset digest `afef2d8ccb21c24bffde3da8eb7ca7e5c01b02efd2b612b34cdb65606f7c9e39`).
- Preview: `http://127.0.0.1:4285/?room=CONSISTENCY-LOCAL-20261028&view=seisan`; sample data is synthetic and saved only to this preview origin. Port 4284 was already in use and was left unchanged.
- This change aligns the shared content inset and the typography/spacing roles on participants, car allocation, team allocation, and settlement. Allocation edits already present at task start were preserved. No calculation, persistence, sync, Firebase, schema, or permission behavior was changed.
- Browser evidence: Playwright checks cover 320px, 393px, 676px and desktop widths, both themes, and interaction/focus behavior. In-app side-browser inspection was available at approximately 420×594; this CUA surface has no viewport-resize control, so exact 393×852 and 1280×900 visual inspection is not claimed. Browser automation covers the plan's exact responsive ranges. Browser zoom, physical devices, and screen readers remain unverified.

### 2026-10-29 allocation row actions and fixed status

- Worktree: `C:\Users\toshi\.codex\worktrees\site-copy-improvements\circle-kikaku-tools`, branch `codex/allocation-row-overlap-fix`; preview baseline is public source SHA `eb5704634f606039bd56899b5801b3391d0f5a9f`.
- Preview: `http://127.0.0.1:4285/?room=CONSISTENCY-LOCAL-20261028&view=car`. The page uses synthetic room data in preview-origin localStorage only.
- Cause: Carbon positions `ContainedListItem` actions at the row edge. With the pin as a second direct action, the grade column crossed the pin button at 1280px.
- Fix: move pin/unpin into the participant's overflow menu. Show a gray `固定` Tag beside the name when pinned, using the same Carbon style as the driver Tag. This removes the frequent row-end icon and retains visible fixed status. No allocation or persistence semantics changed.
- Verification: geometry and menu interaction checks passed 8/8 in Chromium and WebKit at desktop and mobile. They assert a 4px gap between grade and the remaining overflow action at 1280px in light/dark, 390px and 320px, check no horizontal overflow at 320px, and exercise fix/unfix through the menu. The updated UI was also inspected in the in-app side browser.

### 2026-10-31 usable all-tools sample

- Worktree: `C:\Users\toshi\.codex\worktrees\project-management-integration\circle-kikaku-tools`, branch `codex/hide-debug-sample-banner`; public baseline `1936ea8dc7ff260e348946c25f295d8ce6563577`.
- Preview: `http://127.0.0.1:4291/?debugSample=all-tools&view=application-form&room=DEBUG-AB5CF31E9B9444DF`. It uses isolated local storage. It does not connect to Firebase, Apps Script, or Google Forms.
- The fixture populates applicants/participants, 3 vehicles with settlement details, 3 teams with one unassigned participant, CSV preview, Form Maker editable inputs, and Mountain Plan draft. Form Maker edits persist locally across tool tabs. The Mountain Plan fixture automatically loads a complete sample draft; its event date is derived from the linked project data.
- Verification: package tests 10/10, Form Maker build passed, Circle unit tests 179/179, focused sample unit tests 5/5, and the all-tools browser flow 4/4 in Chromium/WebKit desktop/mobile. Browser checks cover edits, save/restore, fee expansion, CSV preview, draft autosave, and zero external writes. `build:preview` and `check:preview` passed against the public baseline.
- Only the sample-data milestone is complete. The broader sitewide screen/modal audit and UI consistency implementation remain pending; no production release was performed.

## 2026-11-20 header menu and system theme

- Worktree: `C:\Users\toshi\.codex\worktrees\participant-empty-copy\circle-kikaku-tools`, implementation branch `codex/header-menu-system-theme`, base SHA `42ee5d536454e434b5a51a910b7bd1550817467e`. Published baseline SHA `1a797b22f06c782473616cf745d29c61a44c75ac` is an ancestor of the base; the only intervening change was the docs-only PR #155.
- Local preview: `http://127.0.0.1:4311/?room=DEBUG-HEADER-20261120&view=participants`; synthetic room data is stored only by this preview origin. The final implementation build at `9dad59d109a93c815d6710bc1994c5bc25669236` passed `build:preview` and `check:preview` against the published baseline with all 8 bundled assets matching. No ordinary production project was written.
- Responsive review: project menu and project list were inspected in the side browser. An ad hoc local Playwright run at 390×400 (not a committed test) measured the menu at 320×282 inside the viewport; all eight items, including the final external action, were reachable by keyboard and pointer. The document remained at `scrollX=0`, `scrollY=0`, and 390px width. The project list showed create/history actions without a project share action.
- Verification: React unit tests 229/229; shell and system-theme browser specs 44/44 across Chromium/WebKit desktop/mobile; the earlier broader selected matrix was 58 passed, 2 skipped, 0 failed. Full CI run #44682270903 passed on PR head `9dad59d1`, and main `Release / Readiness` passed in run #44682932901.
- PR #156 merged as main SHA `80372bea39646723a0a85260c022eedcbcd2e27e`. `React Production Release` run #44683824832 succeeded. Production manifest now reports source SHA `80372bea39646723a0a85260c022eedcbcd2e` and asset digest `1be32a3f4b6191abe9da7de1d7c3064141067a0b185bf8c00395dc7eb21572d6`. The workflow used its guarded, run-scoped smoke room `SMOKE-RELEASE-44683824832-1`; compatibility/root smoke and both cleanup checks passed. It does not use the historical fixed ID `P9A93LMQ`. Physical devices and screen readers were not tested.

## 2026-11-20 settlement payment list and disclosure

- Worktree: `C:\Users\toshi\.codex\worktrees\settlement-payment-list\circle-kikaku-tools`, branch `codex/settlement-payment-list-layout`, base `d4be33ac72e77e4009cbe42b6ec9283e6ef2f52` (latest `origin/main` when started).
- Public manifest refreshed 2026-11-20: source SHA `80372bea39646723a0a85260c022eedcbcd2e27e`, asset digest `1be32a3f4b6191abe9da7de1d7c3064141067a0b185bf8c00395dc7eb21572d6`.
- Local-only preview: `http://127.0.0.1:4323/?debugSample=all-tools&view=seisan` (preview generated its own synthetic room ID). `build:preview` and `check:preview` passed against the public source SHA; index and all 8 assets match the worktree build. Preview sync mode is local, and sample data is isolated to preview-origin local storage.
- Browser acceptance: the plan-targeted Playwright matrix passed 316/316 across Chromium and WebKit desktop/mobile, covering responsive geometry at 320–1280px, 390px two-source alignment, 320px long-amount wrapping, light/dark computed text roles, keyboard accordion operation, expense controls, and first-save focus return.
- Side-browser inspection: approximately 496 × 656, dark theme. Confirmed the synthetic settlement list, always-visible source amounts, expanded detail and expense list dialog; Enter and Space toggled the Carbon disclosure. Automated geometry covers 390px and desktop since the side browser viewport is fixed.
- No production room, Firebase, or publication was used. Physical-device behavior, screen reader, and browser zoom were not manually exercised.

### Expanded detail width review follow-up

- A review reproduced intrinsic-width shrinkage of `.settlement-cost-list` at 390px and desktop. `.settlement-car-details` now stretches its list across the available content width; `.settlement-car-edit-action` is explicitly left/content-width.
- Final filtered Playwright run: 12/12 across Chromium and WebKit desktop/mobile. Two-source and single-source breakdowns were checked at 390px and 1280px; right edges for detail items and adjustments match, long names and amounts fit, edit button stays content-width, and the page does not scroll horizontally.
- Refreshed the public manifest on 2026-11-20; source SHA remains `80372bea39646723a0a85260c022eedcbcd2e27e`, asset digest `1be32a3f4b6191abe9da7de1d7c3064141067a0b185bf8c00395dc7eb21572d6`. Rebuilt preview at port 4323 and `check:preview` passed with index and all 8 assets matching. The refreshed side-browser view confirms the expanded list width and left/content-width edit action.
- No release operation performed.
