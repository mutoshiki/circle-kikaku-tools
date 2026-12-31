# Integrated project screen and state matrix

### 山歩会の企画ホーム

企画名・企画種別・日付の直下に「今やること」を置き、現在の状況とその時点の主操作を一つにまとめる。ホームと各作業画面の共通ナビから、必要な機能をいつでも直接開ける。続けて4段階の進捗を表示する。

| 企画の状態 | ホームが案内する操作 |
| --- | --- |
| 募集前・発行直後 | フォーム作成または回答表からの取り込み。フォーム発行後は応募リンクをコピー |
| 応募あり・締切日経過 | 応募件数と参加者の確定状況を分けて表示。締切後はフォームの受付状況と最終回答を確認してから選考へ |
| 参加者確定・発表文 | 確定名簿から発表文を作成できる。発表文のコピーや投稿の有無にかかわらず準備へ進める。名簿や企画情報が変わった下書きは作り直せる |
| 当日準備 | 車割。登山では班割・登山計画書・学務の引き継ぎも同時に開ける |
| 当日・後日精算 | 費用入力、費用確認、集金、部費、運転手への受け渡し。必要な部費の受領が終わるまで精算完了に進まない |

レイアウトはCarbon Gridを使い、主操作は各画面に一つ配置する。車割や書類作成などは並行できるため、進捗は手順を制限しない一覧として表示する。登山の書類は車割・班割を終えた後もホームから開ける。

`project-home-scenarios.spec.js` で3種類×11段階、作成直後のリセットと種類間の分離を確認した。`sanpokai-first-use-flow.spec.js` では募集、抽選・発表文コピー、車割、費用入力、集金、後日の部費受領、支払い完了まで案内に沿って操作した。Chromium・WebKitの390pxと1280pxで確認。実際のフォーム送信と初参加の利用者による観察はこの検証の範囲外。

### 企画内の移動と精算の各作業

| 場所 | 操作と状態 | 検証 |
| --- | --- | --- |
| ホーム・各作業画面 | 共通ナビの同じ項目と順序で移動。登山では班割・登山計画書・学務の引き継ぎを表示。発表文は条件が揃ったときに開ける | `project-flexible-workflow.spec.js`。ホームから班割、精算、ブラウザーの戻る操作。スキー・お出かけの入口も確認 |
| 精算・集金 | 精算内で車の費用、金額の確認、集金・返金、部費、運転手への支払いを開く。集金の入口は未精算者がいればその一覧を直接開く | 同上と `sanpokai-first-use-flow.spec.js`。スマホ幅での操作。費用の変更後も、受け渡した額と履歴が保存される |
| 精算・部費と支払い | 部費の未受領と運転手への支払いを個別表示。実際の支払いを記録し、後日の部費受領まで残件を表示 | `project-flexible-workflow.spec.js`。未受領のまま全台に支払って開き直し、部費の受取額を記録して完了 |

### 2026-12-16 山歩会の部費と後日精算

| 状態 | 表示と次の操作 | 検証 |
| --- | --- | --- |
| 車の費用を入力中・確認前 | 未入力の車を開く。現在の金額を確認してから集金へ進む | `sanpokai-funding-flow.spec.js`。車割から距離・燃費・ガソリン単価・部費負担額を入力 |
| 当日受領・後日連絡・一部受領 | 受取額入力とLINE用コピーを別にする。連絡済みでも受け取り待ちが残る | 同上。ChromiumとWebKitのモバイル幅で、架空データとテスト用のクリップボードを使用 |
| 受け取り待ち・完了 | 費用確認・集金・部費・運転手への受け渡しを照合し、ホームと一覧に表示 | `project-progress.test.mjs` とブラウザーでの通し確認 |
| 編集中に別端末で更新 | 開いたときの文面と入力を表示し、最新の金額で開き直せる案内を出す | `browser-emulator/settlement-funding.spec.js`。ChromiumとWebKitで別ブラウザーの更新と保存制御を確認 |

### 2026-12-16 山歩会の企画ホームと作業画面

山歩会の新規企画では、横並びのタブを表示せず、企画ホームの作業から開く。初回は応募フォーム作成と既存回答の取り込みを入口にする。作業中は上部の「企画ホームへ」で戻れる。共有URLの各作業と旧形式のタブ経路も検証対象。

| 作業 | 初期状態で見せる操作 | 検証 |
| --- | --- | --- |
| 募集・参加者 | フォームを作る、既存回答を貼り付ける、発行済みリンクをコピーする | `project-workspace.spec.js`、`first-use.spec.js`、`registration.spec.js`。3企画種別、明暗テーマ、キーボードで遷移と貼り付け欄の初期フォーカスを確認 |
| 初回の作業ラベル | 参加者の登録・選考・確認を区別し、車割と班割は名簿作成前・設定中・割り当て済みでラベルを変える | `project-workspace.spec.js`、`sanpokai-first-use-flow.spec.js`。架空の応募結果で精算完了まで通し、外部フォーム側の実送信は対象外 |
| 車割・班割 | 名簿が空なら参加者へ。登録済みなら最初の車・班の追加から始める | `project-workspace.spec.js`。スマホ幅で架空の回答を取り込んだ後、最初の車を登録 |
| 登山計画書・学務 | 計画書の入力を開始。学務の引き継ぎに必要なデータが不足しているときは先に行う作業を表示 | `project-workspace.spec.js`。ローカルの架空企画で確認。配布済みEXEの実行は検証範囲外 |
| 精算 | 名簿・車がそろうまでは準備画面へ案内。費用未入力のときは車を選んで費用を開く | `project-workspace.spec.js`。車登録から費用ダイアログまで操作。既存の端末間共有と精算計算自体は別テストで扱う |

| Screen and state | Owner and behavior | Verification |
| --- | --- | --- |
| Create and recent projects | `ProjectEntry.jsx` requires a project type for new projects and recruitment quick start. The list presents new creation and recent projects. Shared project URLs open the corresponding room directly. Browser-local recent entries show the saved type and most recently observed next-task status. Participant and count-only quick starts keep their direct destinations. | `project-workspace.spec.js`, `first-use.spec.js` cover required selection, three project types, interrupted creation, and existing shortcuts. |
| New, loaded and unavailable project home | `ProjectHome.jsx` gives typed projects two starts, creating a form or pasting names after external recruitment. Later steps remain visible and their work links open under 作業一覧. Loaded projects with progress show one next action and the remaining work. Loading and initial read failure use `InitialEmptyState.jsx`. | `project-progress.test.mjs` covers new and loaded rooms by type, manual rosters, and unavailability. |
| Recruitment, roster and settlement in progress | `project-progress.js` prioritizes sharing the issued application link before there are responses. A positive response count leads to roster review. Posting and handoff status remain independent. Settlement flags legacy records and unverified club funding. | `project-progress.test.mjs` covers generated URL, zero and positive response counts, pending roster save and unresolved settlement records. |

`project-workspace.spec.js` checks keyboard navigation from the home action to the application form, typed project links and browser history on Chromium and WebKit at 390×844 and 1280×900 in light and dark. The project heading renders at 28px and metadata at 14px. The rendered app stays within the viewport width. The Auth/RTDB Emulator case `project-event-type.spec.js` verifies a second client opening the typed home after an authenticated tabs write in the old workspace schema.
| Spreadsheet registration from a typed project | `ProjectHome.jsx` offers a secondary action when no linked form exists. `Participants.jsx` opens `RegistrationModal.jsx` in paste mode and focuses the response-table field. Existing registration still opens in manual mode. | `registration.spec.js` covers the three project types and the linked-form boundary. `registration-input.test.mjs` covers duplicate-name handling. |

### 2026-12-13 site review follow-up

| Screen and state | Owner and behavior | Verification |
| --- | --- | --- |
| Initial and returning project list | `ProjectEntry.jsx` places recent rooms before the purpose links once history exists. The shared URL input opens on demand. | `first-use.spec.js`: both list states, same-site URL and invalid URL. |
| Project creation with a purpose or custom layout | `ProjectEntry.jsx` carries the purpose to the next task. General creation keeps an optional tab picker; submitting an empty custom layout focuses its choices and reports the error. | `first-use.spec.js` and `project-workspace.spec.js`: three entry points, custom validation, and tab selection. |
| Roster with unresolved applicant identities | `Participants.jsx` shows response and roster details in a focused review section before the lottery. `ParticipantLottery.jsx` continues to validate the draft against current data. | `participant-lottery.spec.js`: same name across sources, repeated identity, old data without a marker, normal 4/5-car rooms. |
| Completed car/team assignment | `Allocation.jsx` places the current groups before the secondary reshuffle action. | Existing confirmation and cancellation in `allocation.spec.js` plus local preview interaction. |
| Vehicle payment before and after recording | `SettlementPaymentRow.jsx` gives recording and cancellation separate button labels and shows the current status alongside them. | `settlement.spec.js`, `site-audit-fixes.spec.js`: cancel, reload and missing-cost cases. |
| Tab visibility and ordering | `ProjectToolsWorkspace.jsx` opens move buttons only when the user selects ordering mode. The active ordering list follows the saved tab order. | `mobile-controls.spec.js` plus keyboard interaction in the local preview. |

### 2026-12-10 ordinary sample projects

The sample entry now contains only two prepared ordinary rooms: a form-linked example and a manually registered example. Each opens in a separate tab; the current project remains unchanged. The entry identifies names/costs as fictional, says edits are shared, and explains the new-tab behavior. It no longer injects local sample data into the current room.

Evidence: `sample-projects.spec.js` passed 4/4 in Chromium/WebKit desktop/mobile. It verifies the two destinations, `_blank`/`noopener`/`noreferrer`, unchanged source room URL and local snapshot, Escape/focus return, keyboard activation, and no horizontal overflow. The sample dialog was checked at 390×667 and 1280×900, light/dark; Carbon heading/body computed styles matched 14px/600/~18px and 14px/400/20px respectively. Physical devices, manual zoom, and screen-reader behavior were not tested.

The form-linked production room `E2D46028` contains 25 real form answers and 20 confirmed people across 4 full cars. The manual room `FBC8FADC` contains 25 people across 5 full cars. The `sample-projects.spec.js` interception returns title-only HTML: it checks link destinations, separate tabs, and that the source room remains unchanged. It does not test either room's load or shared saves; those are verified separately in the Emulator and final production side-browser check. No production writes occur in the automated test suite.

Final production side-browser check: both links opened their real rooms in new tabs while the source room stayed unchanged. All nine cars showed fuel, cooperation, toll, and parking costs. Collection counts were restored after a one-person toggle was verified in another tab and after reload: 8/16 for the form-linked room and 10/20 for the manual room. Vehicle payment records remained 1/4 and 2/5. Expense edits were canceled without changing saved values. At 390×667 the dialog had no horizontal overflow and its links and close action were keyboard reachable; Tab/Shift+Tab/Enter/Escape and focus return passed. The IAB default viewport and both deliverable tabs were restored. The IAB had no theme-switch capability, so its live view was light; automated Chromium/WebKit coverage exercised both light and dark.

### 2026-12-10 organizer answers and role

Owners: Portal package `OrganizerAnswerFields.jsx` / `FormMakerWorkspace.jsx`, Circle `Participants.jsx` / `ParticipantLottery.jsx`. Form creation adds one optional checkbox; normal participant answers and vehicle fields appear only when requested. A normal Google Form response is stored before first sync. Organizer tags accompany names, alongside the driver tag when applicable. Organizers remain mandatory independently of selected vehicles. Partial/unknown organizer registration is named in the current-form panel; uncertain submissions are not replayed. Existing count/roster/vehicle impact dialogs are retained; no new modal.

Evidence: `organizer-flow.spec.js` covers ordinary4-car20/5-car25 rooms, optional collapsed/expanded input, room-scoped reload, normal submission and partial-result guidance, Chromium/WebKit desktop/mobile and light/dark field styles. Unit245, Emulator room-sync9, admission Rules4 and legacy static36 passed. The current merged Apps Script source retains prior fast-callback and empty-meta behavior; actual-source organizer/room-meta12 checks include both checkpoint outcomes. Physical devices, manual zoom and assistive-technology output are untested.

### 2026-12-09 participant lottery and permanent tab editor

Owner: `ParticipantLottery.jsx`, `Participants.jsx`, `App.jsx`, `AppHeader.jsx`. Form-linked rosters use one lottery entry, editable passenger capacities, fixed drivers/people, draw/manual-result adjustment and reviewed confirmation. Manual rosters retain add/edit/delete only. The editor is a permanent final tab, also while editing; header editor action is removed. Existing direct-link, history, hidden-feature and return behavior remains covered in `project-workspace.spec.js`. New `participant-lottery.spec.js` covers seats, missing capacities, cancellation/focus, result invalidation and all-hidden tabs. Historical selection-mode/header-editor entries below describe superseded UI.


### 2026-12-09 project list

`ProjectEntry.jsx` replaces the alias dialog and clickable title with one Carbon tertiary `開く` link button. Original names with duplicates receive list-only `（1）` / `（2）` suffixes ordered by room ID. `site-audit-fixes.spec.js` covers correct new-tab destination, old alias exclusion, unmodified stored names, reload, and order changes; `site-audit-boundaries.spec.js` covers long names and computed Carbon text styles in light/dark at mobile/desktop widths. Historical alias-modal entries below describe the removed UI.


### 2026-11-28 roster, registration, payments, and project aliases

| Screen / workflow | Owner and content | Verified boundaries | Remaining limits |
|---|---|---|---|
| Populated participant roster | `Participants.jsx`; add another person, show confirmed participants, reopen all applicants for selection | `site-audit-fixes.spec.js`, `site-audit-boundaries.spec.js`; populated manual and form-linked rooms, mobile/desktop, light/dark reflow, registration cancel focus | Physical-device and screen-reader behavior untested |
| 山歩会の参加者 | 応募リンクをコピーし、連携済みのGoogleフォームで回答を開く。受信済みの回答にはLINE表示名を表示する | `Participants.jsx`、`project-workspace.spec.js`。回答なし・あり、Chromium/WebKitのデスクトップ・390px幅、明暗テーマ、リンクのフォーカスと横はみ出しを確認 | Googleフォームの閲覧権限と実フォームへの遷移は未検証 |
| Spreadsheet registration | `RegistrationModal.jsx`, `registration-input.js`; row-specific display names for duplicate names, original grades/driving answers retained | `registration.spec.js`, `registration-input.test.mjs`; unresolved, resolved, invalid, separate saved participants, modal scroll/footer, cancel, Chromium/WebKit mobile/desktop | Repeated rows for one person require removal from the pasted table |
| Vehicle payment tracking | `Settlement.jsx`, `SettlementPaymentRow.jsx`; existing payment state shown and toggled outside the expense disclosure | `site-audit-fixes.spec.js`, `settlement.spec.js`; existing paid state, record/unrecord/reload, independent collection state, keyboard access, collapsed/expanded costs | Live multi-client Firebase synchronization untested in this change |
| Project alias dialog | `ProjectEntry.jsx`, `portal-history.js`; browser-local alias, original name, project ID, available event date | `site-audit-fixes.spec.js`, `site-audit-boundaries.spec.js`, `portal-history.test.mjs`; empty/populated alias, cancel/focus return, saved alias/reload, storage failure/input retained, light/dark mobile/desktop | Manual zoom, screen reader, and physical devices untested |

Updated: 2026-11-28. “Automated” refers to repository tests. It does not claim manual, screen-reader, or production verification.

## 2026-11-20 header menu and system theme

- Project shell header: replaced the related-app Switcher with one Carbon overflow menu. Project actions appear first (project list, rename, tab editor), then guide/report/sample actions, then the two external tools. Project list stays in the current tab; external tools open separately. Shell tests cover exact destinations, removed Switcher, ARIA state, keyboard navigation, outside click, Escape/focus return, rename focus, and sample share suppression.
- Theme behavior: the project shell, project list, and creation screens now follow `prefers-color-scheme` immediately and when the device setting changes. Browser tests cover light/dark, live changes, and legacy saved `light`/`dark` values being ignored.
- Responsive evidence: final header fix keeps `scrollX=0` at narrow widths. An ad hoc local Playwright run (not a committed test) at 390×400 measured the menu at 320×282 and kept it within the viewport; all eight items, including the last external tool, were keyboard- and pointer-reachable without scrolling the document. The project list preview showed create/history actions without a project share action.
- Latest browser verification: shell and system-theme specs passed 44/44 across Chromium/WebKit desktop/mobile; the earlier broader selected matrix passed 58 with 2 existing skips. React unit suite: 229/229. Full main CI and `Release / Readiness` passed for `80372bea`; production compatibility/root smoke and cleanup passed in release run #44683824832. Physical devices and screen readers were not tested.
- Preview identity: final implementation `build:preview` / `check:preview` used published baseline source SHA `1a797b22f06c782473616cf745d29c61a44c75ac` and commit `9dad59d109a93c815d6710bc1994c5bc25669236`; local-only synthetic room `DEBUG-HEADER-20261120`. Production release is recorded in [the current workspace report](../development/current-workspace.md). No ordinary production project data was written.

## Screen inventory

| Screen / workflow | Main content and actions | Covered states and evidence | Remaining limits |
|---|---|---|---|
| Project list | Browser-local history, open project, create project | Final 528-case browser run: `project-navigation.spec.js`, `project-workspace.spec.js`, Chromium + WebKit desktop/mobile | Cross-device account sync is not implemented by design; screen-reader review not performed |
| Template and project creation | Template choice, selected tool setup, project title | Final run: create intent and selected initial view; shared `SectionHeading` retains H1 semantics | Assistive-technology review not performed |
| Project shell / tabs | Project name, shared link, pinned tools; tab editing opens from the project menu and remains addressable through `?view=tools` | `project-workspace.spec.js`, `shell.spec.js`, and `mobile-controls.spec.js` passed on Chromium desktop/mobile; side preview verified menu entry, editor view, and return to the prior tab | Manual keyboard traversal through a very long tablist not performed |
| Participants | Register manually or from application answers; edit, include/exclude, delete; linked forms offer a public-link copy action when the verified URL is available | `participants.spec.js` and scoped form-link browser cases passed on Chromium desktop/mobile; linked no-response copy and empty-state transitions are covered | All-tools sample uses synthetic application answers; screen reader not tested |
| Car / team allocation | Group membership, capacities, roles, fixed member, random assignment | Final run: `allocation.spec.js`, `randomization-count.spec.js`: empty/full, moves, capacity, menus, fixed state, count/reload/reset, long names and zoom | Physical pointer and screen-reader review not performed |
| Settlement | Collection, split/club payments, expenses, disclosure, memo | Final run: `settlement.spec.js`, `settlement-entry-mode.spec.js`, `settlement-negative-validation.e2e.spec.js`: normal/count-only, modal states, details, validation, toast, responsive layout and themes; latest side preview opens populated settlement | Production money-entry verification remains isolated to synthetic fixture |
| Tab editor | One checkbox controls whether each feature appears as a tab; shown items can move up/down; editor opens from the project menu and deep links remain supported | `project-workspace.spec.js`, `shell.spec.js`, `visual-consistency.spec.js`, mobile controls | Failure/conflict recovery and every legacy preference combination are covered by code/unit behavior, not all manually exercised |
| Form Maker inline | Current-project respondent link is prominent; copy is primary; edit/sheet owner links require a same-form result; creation and job recovery remain explicit | Package and root unit tests passed; Chromium desktop/mobile cases cover the public-link card, copy action, cross-project history suppression, legacy linked state, and compact editor fields; side preview verified form labels and prefilled dates | No real Google Form creation or response submission; production account/job lifecycle not manually exercised |
| Mountain Plan inline | Steps, image/route editing, draft save/restore, PDF | Final run: inline navigation and draft tests; source PR #22 unit/E2E/build/deployed Pages smoke passed | Real OCR/API and physical print review not performed |
| Academic documents | Local CSV preview from synthetic participants; production link remains an explicit external download | Final run: project workspace all-tools fixture renders populated CSV preview | Windows application is maintained separately; not embedded or launched by the debug fixture |

## Overlay and transient-state inventory

| Overlay/state | Automated coverage | Manual browser review |
|---|---|---|
| Project tools overview/history/guide | `project-workspace.spec.js`, `shell.spec.js`, `modal-layout.spec.js` | Full browser run passed; manually checked project overview and sample menu. History/help/export sub-states automated only |
| Sample menu | `debug-sample-project.test.mjs` and all-tools workspace spec | Confirmed in browser; removed the unnecessary “初期状態に戻す” option as requested. No reset confirmation exists now |
| Registration/edit/delete dialogs | `registration.spec.js`, `participants-accessibility.spec.js` | Full browser run passed; focus/keyboard assertions automated; screen reader not tested |
| Allocation add/move/capacity/random dialogs and menus | `allocation.spec.js`, `modal-layout.spec.js` | Full browser run passed across Chromium/WebKit and desktop/mobile, including 200% boundary test; manual review remains partial |
| Settlement settings, expense, collection, collector prompt | `settlement-entry-mode.spec.js`, `settlement.spec.js`, `modal-scroll.spec.js`, `modal-accessibility.spec.js` | Full browser run passed; side preview manually opened settings, expense, and collection dialogs. Other branches automated only |
| Form Maker inline loading/error/recovery | package tests and inline tool project spec | Full browser run and package CI passed; live worker request intentionally not made |
| Mountain draft conflict, auto-save/restore, save-failure export recovery | Mountain package tests and `draft-controls.spec.js` | E2E and source CI passed; IndexedDB quota/denial and Safari VoiceOver not manually exercised. Manual save/import/delete controls remain omitted |
| Toast/inline notification | Settlement success toast and shell notification tests | Full browser run passed; success toast is asserted, actual timing not separately measured |

## Viewport/theme coverage

| Viewport | Theme | Automated evidence | Manual status |
|---|---|---|---|
| 390px mobile | Light and dark in screen-specific specs | Final 4-project Playwright run; side preview checked 390px light and dark with no horizontal overflow | Manual check limited to Form Maker and shared shell; other states automated |
| 1280px desktop | Light and dark in screen-specific specs | Final 4-project Playwright run; side preview checked 1280px and computed typography | Manual check limited to representative workspace, not every tool-state combination |
| 200% browser zoom | Light theme | Final run included `allocation.spec.js` long Japanese/control-size boundary | Automated only |
| Long Japanese content | Light and dark in covered flows | Final run: `shell.spec.js`, `allocation.spec.js`, `settlement.spec.js`, modal layout specs | Physical device and assistive technology not tested |

### 2026-11-19 settlement workflow refinement

| Screen / workflow | Main content and actions | Covered states and evidence | Remaining limits |
|---|---|---|---|
| Settlement overview and vehicle rows | Collection amount/progress, vehicle adjusted totals and payment sources, expense status, memo, empty-car action | 150/150 settlement, entry-mode, and negative-validation browser tests passed on Chromium desktop/mobile and WebKit mobile. Local side browser showed the synthetic all-tools sample, ¥2,900 for the first vehicle, source text, and completed collection. | Screen readers, physical devices, and browser zoom were not exercised manually. |
| Settlement settings | Before/after per-person preview when saved collection records exist; fixed footer | Browser geometry regression passed in Chromium/WebKit desktop/mobile at 390 × 667; local side browser at 504 × 667 showed preview above visible actions. Preview result is covered by unit parity tests against saved amount after a remote state update. | Screen-reader and physical-device behavior were not exercised. |
| Vehicle expense and movement | Missing/invalid/ready status, calculation formula, signed deduction source, save/cancel boundary | Settlement browser suite passed; focused expense and movement checks include the actual Carbon radio label click and checked native input. Local side browser opened and canceled the movement editor. | External route app, physical keyboard, and screen-reader behavior were not manually exercised. |
| Collection identity | Participant row and checkbox name stay tied to the participant when another person recorded collection; all/unpaid filters, undo, and rerecord | `settlement.spec.js`: `paid participant rows stay identifiable when another person recorded the collection` passed 3/3 (Chromium desktop/mobile, WebKit mobile); count-only collection-name prompt case passed 3/3. Local preview accessibility tree showed the person's name for each row and checkbox before and after undo/rerecord; the synthetic room was restored to 10/10. | Production smoke and screen-reader devices remain unverified until the release workflow completes. |

Verification was local-only. The preview manifest matched baseline `40b6646e5bc0736d51c04bdae80b7d4f17385d5d`; `npm test` passed 227/227, and the settlement browser run passed 150/150 with no skips. No release, production write, commit, or push was performed.

## Final preview observation — 2026-10-31

- Built source preview was identity-checked against public baseline `1936ea8dc7ff260e348946c25f295d8ce6563577` with `check:preview` before the browser comparison.
- Side browser opened the local all-tools synthetic project. The Form Maker fields were populated and editable; the project tabs remained in-app. The final visible tab is the populated Settlement screen. No form creation, submission, Firebase write, or ordinary project mutation was performed.
- Manual checks: all eight tools appeared in the tablist, sample Form Maker values rendered, the menu no longer offered sample reset, settlement displayed all three vehicle amounts, and the disclosure text was `内訳を見る`. At 390px the Form Maker view showed no horizontal page overflow in either theme; at 1280px the active theme's emitted heading font values were read from computed styles.
- Historical 4-project matrix: 528 tests, 526 passed, 2 skipped, 0 failed. Final Circle matrix after the last changes: 524 tests, 521 passed, 2 existing WebKit-only skips, and one Chromium desktop allocation summary case failed once; rerunning that exact case alone passed. The skips are known WebKit viewport-resize geometry cases; Chromium covers the assertion. Full unit suite: 179/179. Form Maker source CI and production smoke passed; Mountain Plan source CI/E2E/build and Pages smoke passed.
- Manual limitations: not every dialog success/error branch was opened by pointer in the side browser; those branches are represented by automated tests. Screen readers, physical phones, OCR/API calls, real form creation, and print output were not exercised. Local preview is not itself production publication.

Do not mark a manual state complete until the latest build has been opened and inspected in the side browser. Do not use ordinary project data for debug sample, release smoke, or integration tests.

## Full UI state audit — 2026-10-31

Task 1 inventory used `tests/browser/ui-audit-current-run.spec.js` as a temporary copy of the existing audit flow. It was run against the offline test server in Chromium desktop and mobile. The temporary runner is not a product test; the durable coverage remains in the named screen specs below. Its screenshots are stored separately under `artifacts/ui-audit-2026-10-31-run1/` and are review aids only. The capture flow reaches the project shell/header menu, guide and sample dialogs, participant empty/search/filter/edit/delete, car and team allocation, capacity/add/random/overflow states, settlement settings steps, expense entry, movement options, route search/options/result, expanded payment details, and paid state. Some post-sample captures retain a previous header notification/menu layer, so those images are not treated as visual pass evidence.

| Screen / workflow | Current comparison | Decision / owner | Evidence and status |
|---|---|---|---|
| Project list, template selection, create/open | Distinct list entry and project workspace remain clear; opening and creation use a new tab as designed. | Keep behavior. Review shared heading and action spacing in Task 3 (`ProjectEntry.jsx`). | `project-navigation.spec.js`, `project-workspace.spec.js`; automated, no browser zoom or assistive technology claim. |
| Project shell and tab strip | Narrow layout uses a horizontally scrollable Carbon tablist; all tab panels keep the selected tool. Header and tab labels are compact. | Keep navigation semantics; Task 3 aligns shell spacing and focus affordance without changing pin/tool behavior (`AppHeader.jsx`, `App.jsx`, `styles.scss`). | `shell.spec.js`, project-workspace tests; capture at 390×844 and 1440×1000. |
| Participants and registration | Summary, search/filter controls, participant rows, and toolbar actions have different spacing conventions; modal coverage is distributed across several specs. | Normalize heading/control groups and row metadata only; preserve applicant import, selection, and participant semantics (Task 3). | `registration.spec.js`, `participants.spec.js`, accessibility spec; audit screenshots 6–13. |
| Car/team allocation | Shared allocation owner already renders both, with dense person rows and separate overflow actions. | Preserve dense row pattern and capacity display. Fix only actual alignment/heading inconsistencies found at mobile boundaries (Task 3), not by expanding row height globally. | `allocation.spec.js`, `randomization-count.spec.js`; audit screenshots 14–20. |
| Settlement | Payment totals intentionally stand out; breakdowns are a separate disclosure. The summary action and vehicle-row details use distinct hierarchy. | Keep numeric hierarchy and current zero/contribution semantics. Normalize repeated vehicle header/expense/disclosure spacing and narrow wrapping (Task 3). | Settlement specs; audit screenshots 21–35. |
| Tools manager / overview / history / help / export | Overlay and workspace states are covered by separate specs; manual long-list drag review remains open. | Keep tools optional and independent. Align shared section/action groups; do not add explanatory copy (Task 3). | `project-workspace.spec.js`, `shell.spec.js`, modal specs. |
| Form Maker inline | All-tools sample has become an editable form workspace with synthetic values and local-only persistence; earlier “read-only” matrix text is obsolete. | Scope visual changes to the embedded root in the Form Maker package; keep explicit enqueue/create semantics and standalone UI (Task 4). | Task 0 browser evidence plus `ui-audit-form.spec.js`; no real form/job was submitted. |
| Mountain Plan inline | Existing draft/autosave and PDF boundary are independent of Circle screen styling. | Scope changes to app workspace styles; leave document/PDF units and print composition untouched (Task 5). | `draft-controls.spec.js`, package suite; real OCR/API and physical print remain unverified. |
| Academic CSV / handoff | Preview and download are separate states; Windows app stays external. | Keep current integration boundary; only shared modal/heading alignment if confirmed in the rendered state (Task 3). | Workspace project spec; Windows application itself is outside this repository. |

### Audit limits

- Automated audit run: Chromium desktop and mobile, one sample-driven path each; does not establish every control's manual pass or every modal's success/error path.
- Existing screen specs cover WebKit, themes, keyboard, and specialized boundary cases, but old results are regression coverage rather than fresh manual observations. Task 6 must rerun the relevant suites against the final source.
- The app's modal inventory in `react-typography-spacing.md` remains the authoritative list of known dialogs. No claim is made that all dialogs were manually opened in this audit. Use the final review to mark each reachable state pass, fail, or not run.
- Carbon MCP flagged many spacing declarations as token deviations and several custom Carbon patterns as AST-level issues. Task 2/3 must inspect ownership, rendered DOM, and installed Carbon contracts before any edit; a report alone is not a defect.

## Preview observation — 2026-10-31

- Latest Circle build opened at `http://127.0.0.1:4175/?debugSample=all-tools&view=seisan&room=DEBUG-74D88C53E24B40AF`.
- Side-browser inspection covered the dark all-tools sample, inline Mountain Plan form, allocation tab, Settlement summary, expanded payment details, and the settlement settings modal. The payment edit action remained visible beside the expanded summary; the disclosure label changed to `内訳を閉じる` and the detail rows remained aligned.
- This is a focused preview check, not a full manual pass. Project/history/registration, every overlay/menu, light theme, 390px and 1280px viewport overrides, 200% zoom, long Japanese text, and screen-reader behavior remain represented by automation or unverified as listed above.

## Preview observation — 2026-10-31 (updated integration build)

- Current dirty-tree build opened at `http://127.0.0.1:4176/?debugSample=all-tools&view=seisan&room=DEBUG-9CA506E9A5A44D8B`; preview identity check confirmed the build matches this worktree against baseline `2c3ec771c4912a3a74ba375e93e81bc36c08a0b9`.
- Side-browser checks opened the Applicants/Forms and Mountain Plan tabs without leaving the project URL. The Mountain Plan event-date field had the synthetic project's date (`2026-11-07`). No manual “apply date” button or sync explanation appeared in the inline tool. The date is used as a blank-field initial value after draft restoration; saved draft or entered value takes precedence.
- The focused project-workspace spec passed 44/44 across Chromium and WebKit desktop/mobile after adding assertions that the inline flow has no manual date-import copy or action. The earlier full browser run passed 502 with 2 skipped; this latest focused rerun covers the changed assertions.
- This remains a focused preview check, not release approval or a full manual screen pass. Production has not been updated from this worktree. Other manual states and release gates remain open as listed above.

## Tab and cross-screen consistency implementation — 2026-11-01

### Element presence and state rules

| Area / state | Visible elements and actions | Deliberately absent | Owner and verification |
|---|---|---|---|
| Project shell, normal connected/local state | Project header, utility actions, enabled tablist, selected panel | “同期完了” row and routine “保存中” row; neither means every embedded tool finished saving | `App.jsx`; `shell.spec.js` asserts the normal status row is absent |
| Project shell, sync error | Persistent status text from the sync service, followed by the selected tool | Success toast for background reconnection | `App.jsx`, `room-sync.js`; existing sync unit and screen status consumers |
| Tab editor, ready | One checked/unchecked `表示するタブ` checkbox per feature; shown items have up/down actions | Separate “利用する” checkbox, open action, Save/Cancel buttons, success toast | `ProjectToolsWorkspace.jsx`; workspace browser test and action unit tests |
| Tab editor, loading/error/save failure/conflict | Loading indicator or persistent inline error; controls disabled until ready and while writing | Editable stale snapshot while initial remote data is unresolved; transient success row | `ProjectToolsWorkspace.jsx`, `project-workspace.js`; browser and transaction contract tests |
| Hidden-tool deep link | Tab editor with the requested feature row highlighted | Silent enable, data deletion, confirmation modal | `project-workspace-routing.js`; navigation unit test |
| Tab panel surface | Tab list and panel share one Grid/Column gutter; content keeps its own component spacing | Second panel-level horizontal gutter | `App.jsx`, `styles.scss`; visual consistency browser spec |
| Inline Form Maker | Form fields and explicit form creation / existing job recovery | App-level second header; unrelated tool-history navigation | Existing package `FormMakerWorkspace`; focused browser flow verifies it remains in-project and no request is sent by sample mode |
| Inline Mountain Plan | Existing steps, automatic local draft, recovery controls only on conflict/error, PDF generation | Manual project-date import, routine draft-management menu, app-level second header | Existing package `MountainPlanWorkspace`; all-tools sample browser flow |
| Academic CSV | Explicit CSV preview/create and external Windows tool download | Claim that the Windows document builder is embedded in the tab | `ProjectToolsWorkspace.jsx`; project workspace browser test |

### Preserved workflow differences

| Screen/state | Elements retained and why | Evidence / owner |
|---|---|---|
| Project list: empty vs populated | Empty state offers project creation and link-sharing context; populated state adds project rows with visit/update timestamps and open action. These states do not share row actions because none exist in the empty state. | `project-workspace.spec.js`, `project-navigation.spec.js`; `ProjectEntry.jsx` |
| Template creation: built-in vs custom | Built-ins show the tabs they initially expose; custom template shows one checkbox group labeled “最初に表示するタブ”. All templates can be changed later in the tab editor. | `project-workspace.spec.js`; `ProjectEntry.jsx` |
| Participants: empty, manual, applicant import, editing | Registration actions depend on the data source; required fields/errors stay beside inputs; destructive exclusion/deletion use danger confirmation. A confirmation dialog is not added to routine edits. | `registration.spec.js`, `participants.spec.js`, `participants-accessibility.spec.js`; `Participants.jsx`, `RegistrationModal.jsx`, `ParticipantEditor.jsx` |
| Allocation: unassigned, group, full group | Capacity, owner/driver/leader roles, fixed tag, and row overflow actions appear only where they have meaning. Empty/waiting list uses assignment or registration actions; a full group disables unavailable destinations. | `allocation.spec.js`, `randomization-count.spec.js`; `Allocation.jsx` |
| Settlement: collection, vehicle payments, edit flows | Collection filters and collection record actions remain separate from vehicle expense editing. Each car always exposes its payment summary and expense action; disclosure controls only cost details. | `settlement.spec.js`, `settlement-entry-mode.spec.js`, `modal-scroll.spec.js`; `Settlement.jsx`, `settlement/` |
| Modal families | Destructive actions are danger-confirmed; multi-step settlement settings have Back/Next/Save; single-action previews may have only close; nested vehicle expense tools use Back to return to their parent step. Their differing footers match different consequences and navigation. | `react-typography-spacing.md` modal inventory; corresponding browser specs under `tests/browser/` |
| Embedded Form Maker and Mountain Plan | Form creation is explicit and job errors/recovery persist in Form Maker; Mountain Plan saves a local draft and only exposes recovery when needed. These feedbacks differ because one queues an external form job and the other saves a local document draft. | `project-workspace.spec.js`, package CI and `draft-controls.spec.js`; vendor package contracts |

### Presence checklist by screen and state

`有` means the element appears, `条件付き` means only the named state shows it, and `なし` means it is intentionally absent. Shared visual consistency does not mean forcing the same actions into every workflow.

| Screen/state | Heading / intro / supporting text | Required marker / example | Count / empty state | Main / secondary actions | Save / feedback | Back / close | Content inset and reason |
|---|---|---|---|---|---|---|---|
| Project list, empty | Page heading 有; empty heading and one-line next step 有 | N/A | Count なし; empty state 有 | Create link 有; project row action なし | N/A | N/A | One shared page gutter |
| Project list, populated | Page heading 有; row name and activity label 有 | N/A | Project rows 有; empty state なし | Create link and open-project links 有 | N/A | N/A | Row actions only appear with rows |
| Template creation, built-in | Project name label and template label 有; selected template's initial tabs shown | Project name 任意; no example | Template choices 有 | Create project 有 | Creation progress only during creation | N/A | Form fields grouped together |
| Template creation, custom | Same as built-in; custom prompt says “最初に表示するタブ” | Project name 任意; no example | Chosen tabs visible as checkboxes | One checkbox group and create action | Creation progress only during creation | N/A | No duplicate “available vs shown” controls |
| Participants, empty/populated | Workflow heading and section context 有 | Registration modal markers follow validation; examples only where useful | Participant count when list exists; empty-state instructions when not | Add/import/selection actions depend on form link and current state | Explicit registration/update feedback; validation stays inline | Modal close/cancel where applicable | Same shared tab-panel gutter; list rows retain dense content inset |
| Allocation, empty/unassigned/populated | Allocation heading and unassigned summary when applicable | Dialog labels correspond to their validation | Group capacities and member counts when groups exist; empty-state prompt otherwise | Add/move/random/fix actions depend on available people and capacity | Assignment result toast; rejected capacity/conditions remain actionable | Confirmation dialogs only for consequential actions | Same shared tab-panel gutter; dense member rows preserved |
| Settlement, normal/count-only | Collection summary and a `車ごとの支払額` heading precede the vehicle list when cars exist | Amount validation appears in its settings/editor only | Collection progress reads `集金済み n / total人` or `集金完了 n / n人`; zero payers do not show progress. Each vehicle shows adjusted total and source rows (`集金から`, `部費から`) before its collapsed cost detail; zero club amount is not duplicated. Unpaid filter has a dedicated zero-item message and hides copy when empty. | Record collection, edit cost, view breakdown are separate actions | Explicit collection and committed edit may notify; routine reading has no feedback | Modal close or nested Back follows dialog workflow; marking the last unpaid person returns focus to the selected filter | Same shared tab-panel gutter; vehicle name and amount rows share a content rail; payment detail rows retain their own inset |
| Tab editor, loading/ready/error | “タブを編集”; “表示するタブ” only when ready | N/A | All seven registered non-system features | One checkbox each; reorder buttons for shown tabs only | Immediate shared save; persistent error only on failure/conflict | No save/cancel footer | Single panel gutter |
| Form Maker, configured/creating/job-error | Maker's own title and state-specific next step | Required/optional labels match form validation; email-sharing explanation stays by that field | Job history/results only for the current project's provable association; no unrelated history | Form create is explicit; result recovery appears for unknown/partial job | Queue/result/recovery states persist in maker | Maker overlay controls only; no second app header | Shared shell gutter, form retains field spacing |
| Mountain Plan, loading/edit/draft-error | Existing step heading; short draft state only when it informs action | Optional markers correspond to validation; no global “everything else required” repeated per field | Upload and route counts only when files exist | Step/PDF actions follow workflow | Autosave success can be quiet; conflict/quota failures expose recovery | Step navigation stays within document flow | Shared shell gutter; `.doc-page` and print margins excluded |
| Academic CSV, preview/blocked/ready | “学務書類” and CSV operation title | N/A | Preview rows only after explicit preview action | Preview/create/download according to mode | Error or file result is shown only in corresponding state | Dialog close button; external Windows app remains a download | Shared shell gutter; generated document layout is external |

#### Modal state coverage owner map

The app-owned modal inventory in `react-typography-spacing.md` remains authoritative. Its rows map to these owners and existing state specs: project name/guide/sample/history/overview/announcement/bug/CSV (`AppHeader.jsx`, `App.jsx`, `ProjectTools.jsx`, `shell.spec.js`, `project-workspace.spec.js`); participant registration/edit/exclusion/delete (`RegistrationModal.jsx`, `ParticipantEditor.jsx`, `Participants.jsx`, `registration.spec.js`, `participants-accessibility.spec.js`); group create/capacity/move/random (`Allocation.jsx`, `allocation.spec.js`, `modal-layout.spec.js`); settlement settings/vehicle expense/movement/route/collector/collection/standalone name (`SettlementSettingsModal.jsx`, `Settlement.jsx`, `StandaloneDriverNameModal.jsx`, settlement and modal specs). For the current implementation change, those modal owners have no shown/absent-control defect found in source or existing browser contracts, so they remain unchanged. The latest full matrix rerun records final regression status; only actually opened modal states are marked manually reviewed above.

### 2026-11-01 change-driven evidence

- `npm test` passed 182/182 with `SANPO_TEST_FIREBASE_TARGET=offline`, demo project `demo-circle-tools`, and loopback-only database URL.
- The final browser matrix has 532 cases across Chromium/WebKit desktop/mobile: 530 passed, 2 skipped, 0 failed (20.1 minutes). First run: 529 passed, 2 skipped, 1 WebKit-mobile timeout in the all-tools sample flow. The exact case passed alone in 18.9 seconds; a 60-second test limit was added because the combined run exceeded its existing 30-second budget. It passed alone again in 19.0 seconds, then the full matrix passed with the same case completing successfully.
- Browser coverage includes tab visibility and deep-link behavior, failed tab-setting save, inline maker navigation and sample workflows, normal shell status absence, and shared panel gutters. It is automated regression evidence, not a manual full-modal review.
- No Form Maker or Mountain Plan package source change was justified by this pass: their integrated workflows already keep task-specific form/draft feedback and preserve their own persistence and recovery states. Do not copy their standalone header or unrelated history into the project workspace.
- Modal inventory remains the one in `react-typography-spacing.md`. Rows without a 2026-11-01 browser interaction remain “not manually checked”; previous automated coverage is regression evidence, not fresh manual evidence.
- Side-browser preview at `http://127.0.0.1:4292/?debugSample=all-tools&view=tools&room=DEBUG-BA87E067528B4EEA` was checked with synthetic local data. Tab editor, hidden/show tool toggle, Form Maker, Mountain Plan, participant selection, allocation overflow/capacity, and settlement settings were opened. The embedded tools stayed in the project URL with no iframe. Light/dark and representative dialogs were inspected at the browser's fixed approximately 536px width; exact desktop/manual viewport overrides, physical devices, screen reader, and every modal branch were not exercised.

### 2026-11-01 continuation: local synthetic-room spot audit

- The built `origin/main` preview was served at `http://127.0.0.1:4293/?debugSample=all-tools&view=tools&room=DEBUG-7EADA777609E40AB`. It uses an isolated synthetic room and local preview origin; no production room or form submission was used.
- The visible tabs were opened in the side browser: 応募フォーム (sample-filled fields and empty creation history), 学務書類 (CSV preview entry; export not triggered), 登山計画書 (sample-filled basic step and automatic draft state), 参加者 (13 confirmed participants matched by name to 13 of 15 applicants, with two nonparticipants in selection mode), 車割 (3 vehicles with assigned occupants), 班割 (3 groups with all participants assigned), 精算 (3 vehicle totals, recorded collections, driver payments, and breakdown controls), and タブを編集 (single visibility checkbox per tool and ordering controls).
- Opened participant re-selection mode and exited without changing participant choices. Opened all three settlement-settings steps and canceled. Opened a vehicle expense editor and its gasoline calculation screen, then closed without applying changes. No collection, random assignment, CSV download, form creation, or external write was triggered.
- Also opened the participant-announcement preview (did not copy), the header guide, the sample-data replacement dialog, and the random-allocation confirmation (canceled before allocation). The sample-data dialog explicitly states that replacing participant/allocation/settlement data affects shared devices; it was not submitted.
- Viewport was 536 × 616 at the time of inspection, light theme. The previous 2026-11-01 record documents representative dark-theme review; this continuation did not independently inspect every screen/modal in dark theme. Physical devices, screen reader, every modal validation/error branch, and exact desktop/mobile viewport overrides remain unverified.
- No new defect was confirmed in the states opened. This is additional spot-audit evidence; it does not satisfy the plan's exhaustive manual all-modal checkbox.

### 2026-11-02 project-start and mobile usability

| Screen / workflow | Main content and actions | Covered states and evidence | Remaining limits |
|---|---|---|---|
| Project initial screen | Explicit URL, new-project template, device-local recent tool, participant/form fallback | `project-start.test.mjs`; `initial-empty-state.spec.js`; `project-workspace.spec.js` on Chromium mobile/desktop and WebKit mobile | iOS Safari and a second physical device were not used |
| Participant registration from a hidden tab | Open the existing registration modal from allocation without pinning/showing Participants | Added hidden-participant registration case on Chromium mobile/desktop and WebKit mobile; save stays in synthetic local room | Screen reader was not exercised |
| Embedded Form Maker name and inputs | Shared project name, IME composition, header rename, date fields, concise helper copy | `project-workspace.spec.js`; package tests/build; local-only preview | Physical IME, >100-character legacy names, iOS date picker, and real Google Form creation were not exercised |
| Empty states | Form-first where available, direct participant addition when not; count-only settlement remains available | `initial-empty-state.spec.js` and all-tools suite; explicit/new-project routes and action hierarchy | No production form or Firebase write was performed |

### 2026-11-15 settlement payment copy

| Screen / workflow | Main content and actions | Covered states and evidence | Remaining limits |
|---|---|---|---|
| Settlement vehicle payments | Conditional `車ごとの支払額` heading; amounts labeled `集金から` / `部費から`; detail groups named `集金分の内訳` / `部費分の内訳` | `settlement.spec.js`: 111/111 passed on Chromium desktop, Chromium mobile, and WebKit mobile; side-browser local preview reviewed normal and count-only data, collapsed/expanded details, light/dark themes | Manual browser was fixed at ~592 × 650; physical device and screen reader not tested; no production release performed |

### 2026-11-02 mobile surface and tool layout

| Screen | Empty/populated/error coverage | Shared content and action rules | Evidence / limits |
|---|---|---|---|
| Form Maker inline | Filled sample; offline preview; no remote form creation | Embedded fields follow the workspace inset; form submission remains an explicit action | `project-workspace.spec.js`; side-browser sample on dark desktop; no live create/submit |
| Mountain Plan inline | Populated sample, first step | Section headings, labels, and controls remain inside the workspace inset; optional/required markers stay on each field; standalone and PDF layouts excluded | `project-workspace.spec.js` mobile geometry; side-browser dark desktop. iOS date picker, light-theme manual review, and screen reader not tested |
| Participants | Confirmed applicants in normal view; manual select/cancel path | Checkboxes appear during selection only; cancel clears the local selection draft | `participants.spec.js` and side-browser accessibility tree; no selection was persisted in manual review |

### 2026-11-18 allocation, settlement, and tab refinement

| Screen / workflow | Main content and actions | Covered states and evidence | Remaining limits |
|---|---|---|---|
| Team allocation | One waiting participant is shown with a direct team picker; open capacity is selectable, full teams are disabled; group end shows available slots and participant picker | Local preview on the side browser: moved one synthetic participant out of A班, selected A班 from the toolbar, and confirmed “全員割り当て済み”; the parallel car flow moved a synthetic participant to A車. Chromium mobile 390/320 and desktop 1280 tabular geometry had no page overflow; active tab and overflow arrows were covered by the browser suite | Side-browser screenshot capture failed; pixel-level visual inspection, screen reader, and physical device were not performed |
| Settlement vehicle payments | Adjusted per-car total and collection/club sources appear before the collapsed expense detail; collection progress and zero-unpaid state are explicit | Local preview at 390px: verified ¥2,900 adjusted total, `集金から`, collection completion, expanded expense details, `未集金の人はいません`; browser suite asserts mixed-source ¥1,900 + ¥1,000 = ¥2,900, signs, rounding, and responsive themes | Manual side-browser fixture used a collection-only car; mixed-source arithmetic is covered by automated fixtures. Screenshot capture and physical device were unavailable |
| Project tabs | Arrow state reflects actual hidden tabs; selected tab remains fully visible; scroll stops at real content bounds | Chromium desktop/mobile and WebKit mobile browser matrix, including a 1280→320px viewport resize regression; local preview at 320/390 confirmed no document-width overflow | Side-browser viewport override does not consistently reproduce the browser `resize` event; automated browser resize test passed. Pixel-level screenshot review unavailable |

### 2026-12-09 lottery progressive disclosure follow-up

User review rejected presenting all controls at once. The initial lottery view now exposes only total participants, car capacity summary and draw action; vehicle/fixed/manual settings live in a collapsed Carbon Accordion. Results show selected names with human role tags and one confirm action; editing and redraw live in the result overflow menu. A confirmation dialog appears only when removals, unused existing cars, restored people or over-capacity require review. `normal-lottery-room.mjs` creates ordinary rooms without a debug-sample runtime; browser/Emulator tests cover 4-car20-person and 5-car25-person full-seat allocation and shared persistence.

### 2026-12-31 日本語の見直し

企画ホーム、発表文の下書き、部費の後日精算の文言は[日本語ガイド](./JAPANESE_UI_WRITING.md)を参照する。

| 画面・担当ファイル | 表示の揃え方 | 操作の確認先 |
| --- | --- | --- |
| 企画ホーム / ProjectHome.jsx | 登山企画の入口に引き継ぎデータの用途を書く | sanpokai-hike-handoff.spec.js |
| 参加者 / Participants.jsx・ProjectTools.jsx | 発表文の入力欄、コピー、外部投稿の説明を区別。名簿変更中のコピー制限を表示する | sanpokai-funding-flow.spec.js |
| 精算 / SettlementFunding.jsx | 手元の部費を記録する入口と、未受け取りのときのLINE連絡を分ける。送信、受け取り、必要額との差を別に表示する | sanpokai-funding-flow.spec.js |

| 募集・応募の状態 | 案内 | 担当 |
| --- | --- | --- |
| フォーム発行・応募リンクをコピー | らくらく連絡網の募集文に貼り付ける。コピーで募集済み扱いにはならない | project-progress.js、App.jsx、Participants.jsx |
| 締切日を過ぎた | Googleフォームの受付終了と最後の回答を確認してから、参加者の決定へ進む | project-progress.js |
| 別のフォームの回答表を貼り付け | 氏名の列を見出しごと貼り付け、応募者と参加が決まった人を選び分ける | RegistrationModal.jsx |

| 機能の休止 | 企画ホームと直接開いた画面 | 確認 |
| --- | --- | --- |
| 登山計画書メーカー、書類用の引き継ぎ | 改修中を表示し、編集画面・CSV作成に進まない。参加者画面でも引き継ぎの作成操作を表示しない | project-home-scenarios.spec.js、handoff-worker.spec.js |
