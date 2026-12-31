# React UI typography and spacing contract

### 山歩会の参加者発表文

| 状態 | 確認 |
| --- | --- |
| 抽選・確定後に発表文を開く | `sanpokai-funding-flow.spec.js`。Chromium/WebKit、1280×900と390×844。Enterで開き、本文に初期フォーカス。確定名簿・実際の車出しを表示し、集合情報は入力欄を示す。 |
| 本文を編集・コピーして閉じる | 集合時間・場所・補足を編集し、Enterでクリップボードへコピー。その後Escapeで閉じ、起点にフォーカスが戻る。コピーはテスト用クリップボードで確認。実端末・拡大・読み上げは未検証。 |
| 名簿を再確定した後に同じ下書きを開く | 登山・スキー・お出かけでコピーを停止し、最新名簿で作り直すと再開。編集した以前の下書きは同じ画面で確認できる。 |


### 2026-12-16 response spreadsheet registration

| Modal and state | Viewport / theme | Interaction and evidence |
| --- | --- | --- |
| Open from a typed project home with no linked form | Browser coverage in `registration.spec.js` | Enter on the home action opens the existing registration dialog in paste mode. The response table receives initial focus. |
| Name header and populated preview | Browser coverage in `registration.spec.js` | A header and two fictitious name rows can be previewed, registered and read in the participant roster. |
| Manual registration and ambiguous spreadsheet input | Existing `registration.spec.js` and `registration-input.test.mjs` coverage | The ordinary launch uses the manual method. Duplicate names still require explicit resolution before save. |

### 2026-12-10 sample projects modal

The sample-project modal presents two prepared ordinary rooms, one form-linked and one manually registered. It explains that names and costs are fictional, the links open in new tabs, and edits are shared. The Carbon `heading-compact-01` title rendered at 14px/600/approximately 18px; body copy rendered at 14px/400/20px with 0.16px letter spacing. Chromium and WebKit tests covered 390×667 and 1280×900 in light/dark themes, initial link focus, link activation, Escape and focus return, modal scrolling, and no horizontal overflow. Test evidence: `sample-projects.spec.js`, 4/4 passed. In the WebKit test profile, sequential Tab skipped anchors; both links were individually focused and activated with Enter. Tab/Shift+Tab between links was verified in Chromium. Physical devices, manual zoom, screen-reader output, and actual Safari keyboard-navigation preferences were not tested.

| Screen / modal | States / keyboard | Evidence / limits |
|---|---|---|
| Sample projects, form-linked and manual, long modal scroll | 390×667 and 1280×900, light/dark, link activation, Escape/focus return, 4 browser projects | `sample-projects.spec.js`; no horizontal overflow; physical device, zoom, and screen reader untested |

### 2026-12-09 participant lottery and permanent editor tab

Identity-checked preview: baseline `3312015b03c4def3d5ed6c186fb33fd794207af6`, local-only `http://127.0.0.1:4299/`. Synthetic settings, result and confirmation were captured at 390×900/1280×900 in light/dark outside the repository (`lottery-{width}-{theme}-{settings,result,confirm}.png`). Legend typography computed to 14px/600/~18px with 0.16px letter spacing; no page overflow or runtime errors. Carbon MCP verified Tabs/Modal/fields and reviewed the composition. Browser plugin was unavailable; repository Playwright used.

| State | Keyboard / boundaries | Evidence / limits |
|---|---|---|
| Lottery settings, invalid/missing capacity and count | Fixed drivers disabled; invalid inputs block drawing; changing conditions clears results | participant-lottery.spec.js, Chromium/WebKit desktop/mobile |
| Lottery results and confirmation, cancel and save | Cancel returns to confirm launcher; driver selection retained; only explicit confirm saves; zero-person state distinct | participant-lottery.spec.js; saved/reloaded synthetic room; light/dark captures |
| Named removal / unused car / explicit re-add | Confirmation lists removed people, named groups and affected-member counts, retained vehicle expense records and non-restoration of deleted participant history | Unit/store and source review; large production rosters, physical devices, assistive technology and manual zoom untested |
| Permanent editor tab and adjacent roster/shell | All-hidden state retains editor; arrows and Enter select project tab; header menu editor removed; noninteractive header tooltip does not intercept tab clicks | participant-lottery.spec.js, project-workspace.spec.js, shell.spec.js, visual-consistency.spec.js |


### 2026-12-09 project list open action

Carbon MCP verified ContainedList and Button usage. Original titles use body-compact-01; metadata uses label-01. The row has one tertiary open link and no alias modal. Local-only identity-checked preview at `http://127.0.0.1:4299/` was reviewed at 390×900 and 1280×900, light/dark, against published baseline `0a7e4b5adee6d873106e006140753ab70cba85bd`. Screenshots saved outside the repository as `project-list-{width}-{theme}.png`. Browser plugin was not available; repository Playwright was used. Rendered title 14px/400/~18px, nonempty letter spacing, wrapped long names and separated actions are checked by `site-audit-boundaries.spec.js`; no application console errors in the four preview states. Adjacent creation/theme/navigation behavior is covered by `project-workspace.spec.js`. Physical devices, manual zoom and screen reader output were not tested. Historical alias-modal evidence below refers to the removed UI.


### 2026-11-28 changed modal review

| Modal / state | Width × height / theme | Keyboard and failure behavior | Evidence / limits |
|---|---|---|---|
| Participant registration, manual entry and duplicate spreadsheet names | Automated Chromium/WebKit at 390×844 and 1280×900; light/dark duplicate-name boundary; in-app 390×844 dark | Escape returns to the add-participant launcher; unresolved duplicate names block registration; distinct display names retain row attributes; footer stays inside viewport | `registration.spec.js`, `site-audit-boundaries.spec.js`; 16px/24px mobile display-name inputs observed; physical IME, assistive technology, and zoom untested |
| Project alias, empty/populated, save/cancel, storage error | Automated Chromium/WebKit at 390×844 and 1280×900; light saved-alias and dark error/cancel cases; in-app 390×844 light | Initial input focus; Escape/cancel restores launcher focus; successful save survives reload; storage error keeps entered text | `site-audit-fixes.spec.js`, `site-audit-boundaries.spec.js`; Carbon field typography ≥14px and no page overflow; screen reader, physical device, manual zoom, and physical IME untested |

This contract records the shared visual roles for the React app and the review steps that prevent typography and spacing regressions. It is based on the Carbon productive type scale, with role assignments chosen for this app's participant, allocation, and settlement workflows.

## Typography roles

Use `@include carbon-type.type-style('<name>')` from `@carbon/type` in `apps/react/src/styles.scss` for app-owned text. The mixin applies size, weight, line height, and letter spacing together.

| App role | Carbon type style | Use |
| --- | --- | --- |
| Project title and major settlement section heading | `heading-03` | Project identity; major settlement section titles |
| Main page heading, empty-state heading, confirmation heading | `heading-02` | Participant page title and empty/confirmation states |
| Vehicle/team title | `heading-compact-02` | Allocation group name, vehicle name |
| Vehicle payable amount | `heading-03` | Adjusted total payable per vehicle; keep the amount prominent by size and alignment, not extra bold weight |
| Per-person collection amount | `heading-03` + `carbon-type.font-weight('semibold')` | Collection amount is a primary decision value; pair it with the secondary label `1人あたりの集金額` and show the full amount |
| Payment adjustment amount | `body-compact-01` | Rounding and collection-offset amounts within the vehicle payment breakdown; use the same 14px/400/18px role as its label |
| Secondary group or task heading | `heading-compact-01` | Cost categories, route results, modal subheadings |
| Main body and cost description | `body-compact-01` | Names, descriptions, expense rows, supporting content |
| Form values on narrow screens | `body-02` | Text, textarea, number, select, and search input values |
| Metadata, status, and secondary count | `label-01` | Sync status, grades, helper text, allocation run count |

Always show the adjusted total payable amount beside the vehicle name inside its Carbon Accordion toggle, followed by the always-visible source amounts directly below that button. The total equals the sum of the existing adjusted source amounts; do not derive it from display strings. When the club contribution is zero, show the total once with `全額集金から` and omit a duplicate zero-value source row. When either source is nonzero, keep both source rows visible, including a source that nets to zero, so users can tell which parties fund the total. Use regular weight and `text-primary` for vehicle totals; reserve semibold emphasis for the per-person collection amount. Use `heading-03` for the total and `body-compact-01` for source labels and amounts. Keep each source label and amount together: show them on one row when the value fits, then wrap the pair to two rows when space is narrow or a value is long. Never shrink currency text to fit. Keep participant and allocation row heights driven by their content; do not compress multi-line rows to match one-line rows.

Do not use guessed `--cds-*-font-size`, `--cds-*-font-weight`, or `--cds-*-line-height` custom properties. Carbon's published CSS variables for component internals are not a substitute for the typography mixins. Avoid setting only one typography property when a Carbon type style expresses the intended role.

## Spacing and alignment

- Use `@carbon/layout` spacing values for app-owned layout gaps, padding, and margins. Keep 1px borders and 1px list separators when they create a visual divider; for vehicle payment cards, use the Carbon Accordion divider without a second article border.
- In vehicle payment details, use one Carbon Accordion for the vehicle list and one disclosure row per vehicle. Let the Accordion own the divider; do not add a parallel article border or a nested disclosure. Keep 24px between the collection card, vehicle-payment card, and memo card. Keep the vehicle name/total toggle 8px from the source block, source labels 4px from their amounts, expense rows 4px apart, split and club groups 16px apart, and adjustment rows in a 4px-spaced block with an 8px top gap after the expense rows. Keep the 16px vehicle-to-detail indentation. When a payment amount does not fit beside its label, wrap the complete label/value pair without shrinking or overlapping it.
  - In expanded vehicle payment details, label non-empty categories `集金分の内訳（¥金額）` and `部費分の内訳（¥金額）`. Use the same adjusted totals shown in the vehicle summary so rounding and collection offsets remain consistent.
- Put the vehicle name and adjusted total in the Carbon Accordion toggle; the entire header button opens or closes the expense panel. Its accessible name includes the vehicle, total, and open/closed state. Describe the source rows and any attention status with `aria-describedby` without repeating the total. Keep the source block visible while the detail panel is closed. Place `費用を入力` outside the toggle and panel when no vehicle expenses have been saved, so it works while closed. Place `費用を編集` at the end of the expanded detail panel when expenses are saved. Keep driver-name menus outside the toggle and available while it is closed. If the club payment is zero, show the total once with `全額集金から` and omit a duplicate zero-value club row.
- Align the vehicle name, total, and source block to the section heading's content rail. Use an 8px gap between the toggle heading and source block, and 4px between each source label and amount. Keep a rental label beside the vehicle name when it fits, wrapping only when needed.
- Label the per-person amount `1人あたりの集金額` so its purpose is clear without relying on the neighboring section title.
- The settlement summary groups the per-person amount, `集金状況を見る`, and settlement settings. For an incomplete collection show `未集金 N人 / 対象 M人`, with each phrase remaining together when the row wraps. `N` is the number unpaid and `M` is the actual payer count; both exclude people who do not need to pay. Keep the completed message `集金完了 M / M人`, the empty-target behavior, and `精算メモを追加` for an empty memo.
- When all payers are marked paid, show `集金完了 n / n人`; otherwise show `集金済み n / total人`. For zero payers, show no completion count. In the unpaid filter, show `未集金の人はいません` for an empty list and omit the copy action. If the final unpaid checkbox is marked, move focus to the selected `未集金` filter.
- Format negative currency with the Unicode minus before the yen symbol (for example `−¥100`); a negative value that rounds to zero displays as `¥0`. Keep adjustment signs (`+` or `−`) to one leading sign.
- Align headings and their actions on a shared row where the viewport allows it. Allow wrapping without changing action order or clipping labels.
- Allocation groups use a subtle layer surface and their heading, rather than a repeated blue left rail, to establish grouping. A capacity overflow uses both the `定員超過` label and Carbon warning icon. The overflow-menu centers for a group and its member rows share the same right alignment; variable names and tags may wrap without reducing the 44px action target.
- For allocation, keep the next unassigned participant and its one-step destination action together when exactly one person remains and a destination has space. With multiple unassigned participants, the count action opens the list and focus moves to its heading. If there are unassigned people but no groups, show group creation; only show the full-capacity state when groups exist and all are full.
- Scrollable project tabs stop at the actual first/last content boundary. Overflow arrows are hidden when there is no tab content in that direction, and selecting a tab keeps its complete label inside the space between visible arrows.
- Preserve indentation that communicates nesting, checkbox/action columns, and disclosure hierarchy. Do not force every text edge to the same coordinate.
- Keep the mobile empty state compact enough to align with surrounding page content; keep enough inset to distinguish it as a contained state.
- Keep forms grouped by task and retain visible input labels. On narrow screens, enlarge editable values consistently without scaling labels and radio copy along with them.
- Keep modal headers and footers visible while the body scrolls. Avoid horizontal scrolling at supported viewport widths.

## UI review checklist

For any React UI change involving these roles, review the affected path and at least one adjacent screen:

- [ ] Project title, page/section headings, group headings, body text, metadata, and currency values match the role table.
- [ ] Computed `font-size`, `font-weight`, `line-height`, and `letter-spacing` are non-empty and match the selected Carbon type style on rendered elements.
- [ ] Vehicle payment amounts remain 20px/400/28px; per-person collection alone uses 20px/600/28px. Adjustment rows use `body-compact-01` (14px/400/18px); a nonzero club contribution is separate, while a zero contribution uses the single-total display.
- [ ] Headings and actions align at desktop and mobile widths; wrapping, indentation, list rows, and amount columns remain intentional.
- [ ] Editable text, number, select, and search values follow the same narrow-screen size policy; labels and radio copy remain at their own Carbon roles.
- [ ] No horizontal page overflow or clipped dialog footer at approximately 390px and 1280px widths.
- [ ] Check both light and dark themes; retain semantic Carbon foreground, layer, border, and focus tokens.
- [ ] Repeated visible headings are reduced only when the fieldset/section still has a clear accessible name.
- [ ] Exercise the real empty, populated, expanded, and validation states affected by the change, using synthetic data when data entry is needed.

Record any intentionally different role or untested viewport/theme/state in the change summary. This checklist supplements the repository's release and browser-verification gates; it does not replace them.

## 企画内の移動と精算のショートカット

| 画面 | 状態 | 幅とテーマ | 操作と結果 |
| --- | --- | --- | --- |
| 精算 / 集金 | 共通ナビから精算へ移動し、集金・返金を開く | Chromiumの390pxダークと1280pxライト | Enterで開き、Escapeで閉じ、呼び出しボタンにフォーカスが戻った。共通ナビの文字14px、行高18px、操作領域48px。横スクロールなし |
| 精算 / 集金 | 費用の変更で差額が出た状態 | Chromium・WebKitの390px | 未精算タブから開き、すべてに切り替えて受け渡し済み額と履歴を確認。費用確認前の新規記録の制限も確認 |

実機、拡大表示、スクリーンリーダーの読み上げは未確認。

## Modal inventory and review evidence

When a UI change touches a modal, keep a review record that identifies the rendered state and test evidence. A checkbox alone is not evidence that the state was exercised. List app-owned modals that can be opened through the current UI; for a modal that cannot be reached with safe synthetic data, record why it was not reached and do not mark it passed.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Example: Settlement / collection | Unpaid filter, one row checked | 393 × 852 | Dark | Tab, Space | Pass / Fail / Not run | Test name, screenshot, or computed values | State, browser, or device constraint |
| Settlement / collection | Opens with `すべて` selected; close restores focus to `集金を記録` | 1280 × 900 | Light | Pointer open/close; focus return observed | Pass | In-app side-browser DOM snapshot; `visual-consistency.spec.js` covers filter and close. Screenshot appeared inline in the work conversation and was not saved as a local file. | Modal keyboard traversal and screen reader were not exercised. |

### 2026-10-31 sitewide consistency implementation review

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Form Maker inline | Synthetic filled inputs, edit-ready, local-only save action | 1280 × 720 | Light | Pointer inspection; no form submit | Pass | Final local preview Side browser; `project-workspace.spec.js` all-tools case | Save action was not triggered manually; unit/browser tests cover local save/restore |
| Form Maker inline | Filled inputs, narrow layout, no page overflow | 390 × 844 | Dark | Menu theme switch; no form submit | Pass | Side-browser screenshot and `documentElement.scrollWidth` | Physical phone and screen reader not tested |
| Settlement | Three vehicle totals, `割勘から` summary, disclosure affordances | 1280 × 900 | Dark | Pointer review | Pass | Final local preview Side browser; settlement browser specs | This is a synthetic project, not real money data |
| Settlement / vehicle expense | Open editor for first synthetic vehicle; cancel returns to workspace | 521px panel | Dark | Pointer open/cancel | Pass | Side-browser interaction; `settlement.spec.js` editor and focus cases | Not repeated manually in light theme |
| Settlement / settings | Settings wizard open and usable | 521px panel | Dark | Pointer inspection | Pass | Side-browser interaction; `settlement-entry-mode.spec.js` and `settlement.spec.js` | Validation/save branches rely on automated tests |
| Settlement / collection | `すべて` selected by default; rows and excluded-driver state visible | 521px panel | Dark | Pointer open/close | Pass | Side-browser interaction; `settlement.spec.js` filter, focus, toast cases | No actual collection recorded in the manually inspected sample |
| All tool tabs | All eight tabs and always-available Tools tab present with synthetic sample | 1280 × 900 | Dark | Tab selection by pointer; automation checks keyboard paths | Pass | Side-browser all-tools sample; final 524-case matrix (one allocation case passed on isolated rerun) | Not every tool state was manually opened after final build |

Final matrix: 528 cases across Chromium/WebKit desktop/mobile; 526 passed, 2 skipped, 0 failed. The skipped cases are the explicit WebKit viewport-resize geometry skip in `modal-layout.spec.js`; the geometry assertion runs in Chromium. Modal accessibility, focus return, scroll, validation, and keyboard flows are otherwise covered by existing specs. Screen readers, physical devices, all modal states in both themes by manual interaction, external Form Maker create/submit, OCR/API, and printed PDF remain unverified.

Include at minimum the following inventory when the change surface includes modals. Add repeated rows for materially different states or viewport/theme conditions; do not imply that one row covers every state.

| Screen / modal | States to consider |
| --- | --- |
| Guide and sample data | Short guide, regular sample, reset confirmation |
| Participant registration and editing | Form input, validation error, save/cancel |
| Participant exclusion and deletion | Confirmation, cancel and confirm actions |
| Car/team add and capacity editing | Empty values, validation, save/cancel |
| Allocation move and random confirmation | Available/full destinations, confirm/cancel |
| Settlement settings | All three steps, back/next/save, validation |
| Vehicle expense | Expense list, individual expense, movement, route tool |
| Collection and collector prompt | All/unpaid filter, excluded person, checked row, count-only collector name |
| Standalone driver name | Blank and populated name |
| Project tools | Overview, history, guidance, export, bug report |

For each entry state the actual viewport, color theme, keyboard actions, observed result, and evidence path or test name. Mark browser zoom, physical-device behavior, screen-reader behavior, or unavailable UI routes as unverified when they were not exercised. Keep synthetic-room and local-only-data constraints explicit.

### 2026-10-31 cross-site typography and spacing audit

The rendered audit flow was exercised in Chromium at 390×844 and 1440×1000, and the current `@carbon/react` 1.115.0 installation plus Carbon MCP documentation and code audit were reviewed. Existing screen-specific tests remain the evidence for 1280px, WebKit, dark mode, 320px, and 200% cases; this run did not manually exercise all those combinations. Detailed screen-to-owner decisions are in `ui-screen-matrix.md`.

| Finding | Current role / evidence | Implementation disposition |
|---|---|---|
| Shared section heading and action rows do not share one layout primitive. | Component structures vary across the participants page, tools manager, and settlement sections; type roles themselves are mostly intentionally distinct. | Add a small stateless SectionHeading and spacing variables in Task 2, then adopt only on semantically matching sections. Keep project-title, vehicle, amount, and tab roles distinct. |
| Participant, allocation and settlement group spacing differs in rhythm. | Screenshots and DOM inspection show whitespace varies by owner; allocation person rows are deliberately denser than monetary details. | Reuse Carbon spacing values for page/field/group/section boundaries. Preserve dense row-specific spacing unless the mobile or long-label geometry fails (Tasks 2–3). |
| Modal owner composition and scroll handling are not identical across dialogs. | Modal list spans Carbon `Modal`, `ComposedModal`, and custom step content. Carbon MCP reports some dynamic props/composition as warnings without following runtime conditions. | Verify installed prop types and rendered dialog before editing. Scope shared header/body/footer adjustments to app-owned elements; retain keyboard/focus/validation behavior (Tasks 3–6). |
| Embedded maker workspaces have separate CSS and lifecycle boundaries. | Form Maker and Mountain Plan load as package workspaces under `ProjectToolsWorkspace`; each also has a standalone route/build. | Use an embedded-root modifier and fallback shared spacing vars. Do not alter worker state, autosave, form creation, or PDF/print units (Tasks 4–5). |
| MCP spacing findings are mixed. | The batch returned arbitrary pixel/rem declarations, responsive breakpoints, `outline:none` patterns, grid usage, dynamic modal-size, Button default-size and custom Accordion composition warnings. | Treat the 120 findings as a triage list. Confirm a real contract or rendered defect before changing any declaration; no bulk token replacement (Tasks 2–3). |

Manual limits for this audit: the one-off audit flow captured key reachable states in both viewport classes but is not proof that every modal state was opened. Screen-reader, physical-device, and manual browser zoom behavior remain unverified. Task 6 must record changed modal families individually and rerun relevant Chromium/WebKit tests against the final source.

For page headings, distinguish the first-use empty state (`heading-03` when it introduces the whole workflow) from a regular no-results or empty subsection state (`heading-02`). Use the role that matches the hierarchy and scope of the rendered state rather than styling every empty heading identically.

### 2026-10-26 site copy implementation modal review

Synthetic data was loaded only in the local preview room `COPY-REVIEW-20261026` on origin `http://127.0.0.1:4284`; no production room or Firebase data was used. Screenshots were inspected through `cua_repl` in the in-app browser and were not saved as workspace files.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Sample data | Regular sample replacement | 636 × 616 | Dark | Pointer; not exercised | Pass; toast confirmed the replacement | `cua_repl` accessibility tree and screenshot; preview room localStorage only | Reset confirmation not exercised |
| Participant registration | Manual name entry state, then cancel | 393 × 852 | Dark | Escape closed dialog and focus returned to `参加者を追加` | Pass | `cua_repl` accessibility tree | Form validation and spreadsheet paste were not exercised |
| Settlement settings | Steps 1, 2, and 3; navigated with Next, then Escape | 393 × 852 | Light | Escape closed dialog; focus returned to `精算設定` | Pass | `cua_repl` accessibility tree; computed viewport/theme; screenshot | Save and validation states were not exercised |
| Settlement collection | `すべて` selected, one synthetic participant marked collected | 393 × 852 | Light | Checkbox operated by pointer; dialog closed with button | Pass; status and named confirmation toast appeared | `cua_repl` accessibility tree; toast text `武内 樹を集金済みにしました。` | Count-only payer prompt and copy action were not exercised |
| Vehicle expense | Expense list and add-expense view | 393 × 852 | Light | Escape closed dialog and focus returned to the vehicle edit button | Pass | `cua_repl` accessibility tree and screenshot | Validation and route helper states were not exercised |
| Guide, participant editor/deletion, allocation capacity/move confirmation, standalone driver name, route helper, project overview/history/export/bug report | Not exercised | — | — | — | Not run | — | Outside this focused modal sample; no result is claimed |

Viewport evidence: computed `innerWidth`/`innerHeight` were 393×852 and 1280×900; document `scrollWidth` matched each viewport. Settlement and participant screens were inspected in both light and dark themes. Screen-reader behavior, physical-device rendering, and browser zoom were not verified.

### 2026-10-28 focused settlement correction

The local-only `COPY-REVIEW-20261026` preview was rebuilt and identity-checked against published baseline `f16105eca49f32da769b126f81825b8591dcd509`. Vehicle rows were operated in the side browser at 393×852 and 1280×900 in light/dark themes: disclosure pointer/Space, collapsed-row expense editor, Escape and focus restoration. Values remained 20px/400/28px and there was no horizontal overflow. A geometry regression checks that amounts retain full width and the label and arrow stay adjacent. Screen readers and physical devices were not manually exercised.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Settlement settings | Step 1: collection rounding; selected explanatory paragraph removed | 393 × 852 | Light | Pointer navigation to next step | Pass | Side-browser accessibility tree after verified build | Zoom and screen readers not exercised |
| Settlement settings | Step 2: driver reward; helper sentence removed | 393 × 852 | Light | Escape closed the modal and restored focus to settlement settings | Pass | Side-browser accessibility tree and screenshot | No values changed or saved; validation unchanged |

### 2026-10-28 cross-screen visual consistency

The shared tab content inset is 16px. Participant summaries and names use body-01 (14px/400/20px); allocation summaries use body-01, while grade and run-count metadata use label-01 (12px/400/16px). Vehicle/team names use heading-compact-02 (16px/600/22px). Settlement vehicle amounts use heading-03 at 20px/400/28px, the per-person collection amount remains 20px/600/28px, and rental-car notes use label-01 at 12px/400/16px. The settlement heading row gap is 8px and label/value gap is 4px. The WebKit tests compare computed line-height to two decimal places because its returned computed values can differ by subpixel fractions (for example, `19.999979px`) from the declared 20px token; the rendered type role remains unchanged.

| Check | Viewports / themes | Interaction and result | Evidence |
| --- | --- | --- | --- |
| Cross-screen browser suite | Playwright's four configured projects; included 320, 393, 676 and desktop widths and light/dark variants | 200 unique tests passed across the original Chromium-mobile run, the other three projects, and six WebKit line-height assertions rerun with subpixel-safe comparison | `visual-consistency.spec.js`, `participants.spec.js`, `allocation.spec.js`, `randomization-count.spec.js`, `settlement.spec.js` |
| Accessibility and modal regression | Chromium and WebKit, mobile and desktop projects | 32/32 passed, including participant search/deletion focus behavior, expense dialog naming and collection keyboard behavior | `participants-accessibility.spec.js`, `modal-accessibility.spec.js` |
| Side-browser visual and interaction check | Approximately 420×594 in the in-app browser; light and dark themes | Participants, car allocation, team allocation, and settlement viewed. Synthetic empty-seat add and pin/unpin were operated. Settlement expense editor and disclosure were opened; displayed amounts/details were checked. Preview-origin local storage only. | `http://127.0.0.1:4285/?room=CONSISTENCY-LOCAL-20261028&view=seisan`; screenshot was inspected inline, not saved to the repository |

The CUA in-app browser did not expose viewport resizing, so exact 393×852 and 1280×900 side-browser measurements are not claimed. Playwright covers the target widths. No modal component or modal styling changed; modal regressions were included in the accessibility suite. Browser zoom, physical devices, and screen-reader behavior remain unverified.

### 2026-10-29 allocation fixed status and row action clearance

The grade metadata must remain separated from the row-end Carbon overflow action. Pin/unpin is now inside that menu; a gray `固定` Tag appears beside the name when locked and uses the same Carbon style as the `運転手` Tag. A geometry assertion requires at least 4px between `.person-grade` and the row's overflow action.

| Check | Viewports / themes | Result | Evidence |
| --- | --- | --- | --- |
| Allocation row geometry and pin menu | 1280px light/dark, 390px, and 320px; Chromium and WebKit desktop/mobile projects | Pass, 8/8 checks across both browser specs and all four projects. Fix/unfix through the overflow menu and 320px document width check also pass. | `allocation.spec.js` and `carbon-remediation.spec.js` |
| Side-browser visual check | In-app browser, preview room `CONSISTENCY-LOCAL-20261028`, light theme | Pass; fixed status uses the driver Tag style, and the row action area no longer competes with grade text. | `http://127.0.0.1:4285/?room=CONSISTENCY-LOCAL-20261028&view=car` |

The dedicated pin button was removed from each row. This is an interaction and density change, not a type scale change. Browser zoom, physical devices, and screen-reader behavior were not exercised.

### 2026-10-31 project list and header name

The verified local-only preview was built from this worktree against published baseline `c233cb26d81023f4249eee415173578a6a46c033` and checked at `http://127.0.0.1:4288/`. A synthetic project (`UI確認用 2026-10-31`) was created only in that preview origin's local storage. The entry list remained in its original tab; project creation opened in a new tab and submission navigated that same tab into the new project. Opening the listed project also created a separate tab. The workspace header displayed the project name; the old project identity row and its `企画一覧へ`/`変更` controls were absent.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Project name | Save a renamed synthetic project from the header overflow menu | 390 × 844 and 1280 × 900 | Light and dark | Pointer open/save; browser suite also covers focus return on cancel and Escape during/after Japanese composition | Pass | In-app side-browser DOM snapshot; `shell.spec.js` and `project-navigation.spec.js` | Browser zoom, physical devices, and screen readers were not exercised |
| Project list / project creation | Open recent project and create a project in a new tab | 390 × 844 and 1280 × 900 | Light and dark | Pointer; native link new-tab behavior | Pass | `project-navigation.spec.js`, `project-workspace.spec.js` | Browser zoom, physical devices, and screen readers were not exercised |

Targeted Playwright suite: 84/84 checks passed across Chromium and WebKit on desktop and mobile, including both Carbon themes for shell/modal states. The local project data is isolated to preview-origin local storage; no production room or Firebase write was used.

### 2026-11-02 project start and mobile usability

The verified preview was served at `http://127.0.0.1:4295/` from the local-only build based on published source SHA `e1c43ff3693d8d6a992e276b71c117b878b13e54`. Side-browser review used its available 459 × 676 viewport; the all-tools fixture and an empty room were saved only to this preview origin's localStorage.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Form Maker inline | Filled sample, dates, concise field labels | 459 × 676 | Dark and light | No field edits or form creation | Pass; `plan-name` computed 16px/400/24px, page width 444px at 459px viewport | Side-browser screenshot and DOM inspection; `project-workspace.spec.js` | iOS date picker, physical IME, and desktop side-browser viewport were not exercised |
| Participants initial state | No form, no participants; primary add action and count-only settlement link | 459 × 676 | Light and dark | Pointer theme switch only | Pass; heading computed 20px/400/28px, primary button min-height 48px; no horizontal overflow | Side-browser screenshot and DOM inspection; `initial-empty-state.spec.js` | Screen reader and physical device were not exercised |
| Hidden participants registration | Participants tab hidden; register and save from empty allocation | Chromium mobile/desktop and WebKit mobile | Automated themes | Pointer; modal save | Pass | `initial-empty-state.spec.js`: hidden participant registration regression | Physical keyboard and screen reader were not exercised |

The test run found two stale browser expectations for the new participant-first route/copy; those expectations were updated, and the six affected cases passed on rerun. The added hidden-tab registration and Form Maker name/IME synchronization cases passed in all three targeted browser projects. iOS Safari, real IME input, cross-device rename, and legacy names over 100 characters remain unverified.

### 2026-11-02 mobile surface and tool layout

The local preview at `http://127.0.0.1:4296/` used source baseline `e1c43ff3693d8d6a992e276b71c117b878b13e54` and synthetic room `DEBUG-3AFDBB835FDB4218`. It used local storage only; no Firebase, Form, Apps Script, or live project mutation occurred.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mountain Plan inline | All-tools sample, first step, labels and native date/time fields | 1280 × 720 | Dark | Tab focus not manually exercised | Pass; heading, field labels, and date control stay within the shared content inset; no horizontal page overflow | Side-browser DOM/screenshot; `project-workspace.spec.js` geometry assertion at 390px | The side-browser viewport could not be resized to mobile; automated mobile geometry was used. Light theme, physical iOS picker, and keyboard traversal were not manually reviewed |
| Form Maker inline | Filled synthetic fields and local save action visible; no form created | 1280 × 720 | Dark | No field edit or submit | Pass; shared project name and date fields render inside project workspace | Side-browser DOM/screenshot; `project-workspace.spec.js` offline preview test | Mobile was automated, not manually shown in this side-browser session; live Google Form creation is intentionally untested |
| Participants | 13 confirmed from 15 applications; normal viewing state | 1280 × 720 | Dark | Selection was not changed | Pass; no selection checkboxes in normal view; selection action remains available | Side-browser accessibility tree; `participants.spec.js` cancel/no-write test | Selection mode itself was automated, not changed in the manual sample |
| Settlement | Synthetic multi-vehicle payment summary | Chromium mobile, 393px | Automated theme | Not manually operated | Pass; vehicle typography and label/value alignment assertions | `settlement.spec.js` | Side-browser was left on Mountain Plan for final visual review |

The first visual pass found the embedded Mountain Plan narrow Carbon Grid canceling the common inset with a negative margin. The embedded package now resets that Grid margin; a mobile regression assertion covers the heading, required-field label, and date control bounds. These changes do not affect the standalone plan builder or PDF styles. No modal was opened or changed in this task; prior modal evidence remains historical rather than new confirmation.

### 2026-11-03 settlement expense save and copy

Local preview `http://127.0.0.1:4297/` used synthetic room `DEBUG-D4AF8F5E583548CE`; changes remained in preview localStorage and were canceled. At 390 × 844 in dark theme, the expense editor showed the name and amount fields, payer radios, deduction checkbox, delete action, and fixed Cancel/Save footer without horizontal overflow. Changing the amount from ¥200 to ¥250 and canceling left the list at ¥200. Browser zoom, physical-device behavior, and screen-reader behavior were not exercised.

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Vehicle expense list | Existing gasoline and parking costs | 390 × 844 | Dark | Pointer; no keyboard operation | Pass; list and single close action fit | Side-browser tab 4, local preview | Screen reader and browser zoom not exercised |
| Vehicle expense edit | Parking ¥200, payer choice, deduction toggle, delete and fixed footer | 390 × 844 | Dark | Focus entered name field; Cancel used to discard unsaved amount change | Pass; layout fits; canceled ¥250 draft returned to ¥200 list value | Side-browser tab 4; `settlement.spec.js` Chromium mobile 37/37 | Physical mobile keyboard and screen reader not exercised |
| Vehicle expense save/cancel | Required fields and zero amount; suggested expense; item edit | Chromium 390px WebKit and Chromium desktop 1280px | Automated light/dark cases | Pointer and keyboard behavior covered by existing spec | Pass; WebKit mobile 5/5 and Chromium desktop 3/3 focused checks | `settlement.spec.js` | Real device and zoom not exercised |

Unit coverage: `settlement-edit.test.mjs` 14/14. Preview build and source-manifest check passed against baseline `bedef19f3bc1f39e4f4a617f879d3f8758105a7c`. No production room or Firebase write was used in local review.

### 2026-11-15 vehicle payment labels and heading

The local preview was built from the current published baseline `d81b6ac91966400457f0d61607fa2788cc35ea66` with synthetic `debugSample=all-tools` data. The side browser showed the vehicle payment heading, `集金から` amount, and disclosure in both light and dark themes. The expanded disclosure showed the expense detail under the matching payment category. A count-only setup was also reviewed locally; no Firebase or production data was changed.

| Screen / state | Viewport | Theme | Result | Evidence | Limits |
| --- | --- | --- | --- | --- | --- |
| Settlement, vehicle payments collapsed | Side browser ~592 × 650 | Light and dark | Pass; `車ごとの支払額` precedes the vehicle list and `集金から` is paired with the amount | Side-browser preview at `http://127.0.0.1:4297/`; screenshot and accessibility tree | Fixed side-browser size; manual 390px / 1280px viewport override not available |
| Settlement, expanded payment detail | Side browser ~592 × 650 | Light and dark | Pass; the disclosure opens and category detail is visible; no horizontal clipping observed | Side-browser interaction; `settlement.spec.js` | Screen reader not exercised |
| Settlement, count-only synthetic data | Side browser ~592 × 650 | Dark | Pass; vehicle heading and `集金から ¥600` remain aligned | Side-browser preview; `settlement.spec.js` count-only cases | Count-only theme was manually checked in dark only |
| Settlement responsive/type roles | 320–1280px (automated) | Chromium desktop/mobile, WebKit mobile | Pass; heading computes to 20px / 400 / 28px; `letter-spacing: normal`; its section gap is at least 16px; no page overflow | `settlement.spec.js` responsive case; browser report 111 passed, 0 skipped | Automated coverage, not physical-device review |

This change does not modify modal behavior, calculations, or data persistence. Physical devices and assistive technology were not tested.

### 2026-11-19 settlement workflow modal and layout evidence

| Screen / modal | State | Width × height | Theme | Keyboard | Result | Evidence | Reason if unverified |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Settlement settings | Final step; amount preview and save actions | Side browser 504 × 667; automated 390 × 667 | Light and dark automated; light side-browser | Pointer; save was not activated | Pass; preview sits above actions and both remain inside the footer and viewport | Side-browser local preview; `settlement.spec.js` short-screen case passed in Chromium/WebKit desktop/mobile | Screen reader, physical device, and browser zoom not exercised |
| Vehicle expenses | Expense list and movement editor, then cancel | Side browser 504 × 667 | Dark | Pointer; canceled without saving | Pass; formula and movement fields were visible after scrolling; ordinary settlement remained rendered | Side-browser local preview; `settlement.spec.js` | Physical keyboard and assistive technology not exercised |
| Collection | Unpaid filter with zero outstanding participants | Side browser 504 × 667 | Dark | Pointer | Pass; `未集金（0）` and `未集金の人はいません` were visible | Side-browser local preview and `settlement.spec.js` | Screen reader not exercised |

The settlement preview was built and identity-checked against public baseline `40b6646e5bc0736d51c04bdae80b7d4f17385d5d`. The configured settlement browser suite passed 150/150 across Chromium desktop/mobile and WebKit mobile; the complete React unit suite passed 227/227. No synthetic changes were saved and no production data was used. This evidence does not claim manual screen-reader, physical-device, or browser-zoom review.

### 2026-11-19 collection row identity correction

Normal participant rows and their checkbox accessible names use the participant's own name even when `paidBy` records another collector. The side-browser accessibility tree confirmed this for all already-collected sample participants; changing one to unpaid placed that same participant in the unpaid filter, and rerecording restored the checked row under the same name. The all-tools synthetic room ended at its original 10/10 state. The count-only flow still uses the recorded collector name in its optional name prompt.

| Check | Viewports / themes | Result | Evidence |
| --- | --- | --- | --- |
| Paid participant row identity, filter, undo, rerecord | Chromium desktop/mobile and WebKit mobile; local preview 504 × 667 | Pass, 3/3 new regression tests; count-only collection-name flow 3/3 | `settlement.spec.js`: `paid participant rows stay identifiable when another person recorded the collection`; `count-only settlement can record collections with blank movement costs`; side-browser AX tree |
| 200% browser zoom | Allocation screen automated boundary case only | Pass in the previously recorded four-project allocation run; settlement-specific browser zoom was not manually exercised and remains unverified | `allocation.spec.js`: `long participant content and action menus remain readable at mobile and 200 percent zoom`; `ui-screen-matrix.md` records automated-only coverage |

### 2026-11-20 settlement payment list and disclosure

Vehicle name and total are now in the Carbon Accordion button; total uses `text-primary` with Carbon `heading-03` regular weight, while source labels remain secondary. The total appears in the button's accessible name and is excluded from `aria-describedby`, which describes the always-visible funding sources and any expense status. Funding rows remain visible when collapsed. At 390px the normal two-source amounts share a row; narrow or long values wrap by label/value pair. Vehicle name, total, and source block share the left content rail. Incomplete collection progress reads `未集金 N人 / 対象 M人`.

| Check | Viewports / themes | Interaction and result | Evidence |
| --- | --- | --- | --- |
| Responsive settlement amounts | 320, 374, 375, 390, 430, 671, 672, 768, and 1280px; light and dark | Pass; 320px long values wrap without horizontal overflow; ordinary two-source amounts align on one row at 390px; heading and source left rails match | `settlement.spec.js`: responsive layout, `vehicle settlement keeps both payment amounts visible`, `payment amounts fit narrow screens in both themes` |
| Accessible disclosure and expense actions | Chromium desktop/mobile and WebKit desktop/mobile | Pass; Enter and Space open/close; saved expense edit stays at expanded detail end; unsaved entry stays available while closed; first save returns focus to the same vehicle disclosure | `settlement.spec.js`, `settlement-entry-mode.spec.js`, `visual-consistency.spec.js` |
| Theme and text roles | Light and dark computed styles; automated 320–1280px coverage | Pass; total matches the vehicle-name primary text color and differs from the secondary helper label; heading-03 20px/400/28px; helper label is 12px/400/16px | `settlement.spec.js`: `vehicle settlement keeps both payment amounts visible`, `settlement vehicle names and amounts use the shared type and spacing roles` |
| Full targeted browser matrix | Chromium/WebKit desktop/mobile | Pass, 316/316 before the later expanded-panel width correction; the correction received its own final 12/12 focused run below | `task4-browser-full.log` in `.superpowers/sdd/2026-11-20-settlement-payment-list-layout/` |
| Local-only side-browser preview | About 496 × 656, dark theme | Pass; synthetic multi-vehicle sample, always-visible funding source, expanded cost list, keyboard toggling, and expense list dialog reviewed. Preview origin uses local storage only. The final side-browser review confirms the expense list and amounts fill the panel, with the edit button left/content-width. | `http://127.0.0.1:4323/?debugSample=all-tools&view=seisan`; final build checked against published baseline `80372bea39646723a0a85260c022eedcbcd2e27e` |

`build:preview` and `check:preview` passed; index and all 8 bundled assets matched this worktree build. No Firebase/production writes or publication were performed. The in-app browser fixed width prevented manual 390px and desktop-width screenshots; those sizes are covered by automated geometry checks. Physical devices, browser zoom, and screen-reader output were not manually exercised.

### 2026-11-20 expanded vehicle detail width regression follow-up

The first review found `.settlement-car-details` grid items shrinking to intrinsic width, which narrowed the expense list while leaving the panel wide. Restored grid-item stretching for the detail list and explicitly kept the saved-expense edit button at its intrinsic width and the detail panel's left edge.

| Check | Viewports / themes | Result | Evidence |
| --- | --- | --- | --- |
| Two-funding-source panel and single-source panel | 390px and 1280px; Chromium and WebKit desktop/mobile projects | Pass, 8/8; list reaches the panel's right edge, item and adjustment amounts share that edge, edit action remains left/content-width, and page has no horizontal scroll | `settlement.spec.js`: `expanded vehicle details do not overlap the next vehicle summary`, `one payment category shows only its own details` |
| Long detail name and amount | 320, 374, 375, 390, 1280px; light and dark; Chromium and WebKit desktop/mobile projects | Pass as part of the 12/12 filtered run; names wrap, amounts remain visible, and the expanded list fills the available panel width without document overflow | `settlement.spec.js`: `payment amounts fit narrow screens in both themes` |
| Latest local preview | Vite preview `http://127.0.0.1:4323/`; published source baseline `80372bea39646723a0a85260c022eedcbcd2e27e` | `build:preview` and `check:preview` pass; index and all 8 assets match. Side browser confirms the expanded list uses the panel width and the edit button stays left/content-width. | Local-only preview; synthetic sample storage only |

### 2026-12-09 simplified lottery and realistic ordinary-room evidence

User feedback supersedes the earlier all-controls-visible layout. The default settings view now has one visible input (total people) and a primary draw action; condition controls are in a collapsed Accordion. Results show selected people only with human role tags and one confirm action; member changes/redraw are in the overflow menu. Normal first confirmation is direct; removals, unused existing cars, restorations and over-capacity retain impact review.

Verification data comes from `createNormalLotteryRoom`: ordinary room commands plus form metadata, fictitious Japanese names, 4 cars/20 full seats and 5 cars/25 full seats, without a debug-sample runtime. Browser64/64 and renamed-data lottery28/28 passed across Chromium/WebKit desktop/mobile; Emulator9/9 includes both full-capacity rooms, second-client persistence and ordinary random car allocation. Identity-checked preview baseline remains `3312015b03c4def3d5ed6c186fb33fd794207af6`. Four/five-car ×390/1280px×light/dark review measured one initial input,20/25 result rows,14px/400/~18px name text and no overflow/runtime errors. Final captures use `lottery-simple-{cars}cars-{width}-{theme}-{settings,result}.png` outside the repository. Physical devices, assistive technology and manual zoom remain untested.

### 2026-12-10 optional organizer answers and mandatory role

The creation form starts with one optional checkbox. Normal answer fields appear on request, vehicle questions only for drivers, and supplemental notes stay inside a collapsed Carbon Accordion. Existing Carbon input/checkbox/Tag patterns are reused; no new modal is introduced.

| Check | Viewports / themes | Result | Evidence |
| --- | --- | --- | --- |
| Creation input and notes |390/1280px, light/dark | Pass; checkbox aligns at the content rail, optional notes start closed, no horizontal overflow; keyboard Space enables input and Tab reaches name | `organizer-flow.spec.js` final creation8/8 across Chromium/WebKit desktop/mobile; local preview captures `organizer-{width}-{theme}-expanded.png` |
| Actual typography |390/1280px, light/dark | Mobile inputs16px/400/24px; desktop14px/400/~18px; fieldset legend14px/600/~18px and .16px letter spacing | Computed-style assertions and final local preview QA |
| Ordinary roster and lottery |4 cars20 people /5 cars25 people | Organizer and driver tags coexist; organizer remains mandatory after confirmation/reload, even without a used car; all ordinary seats allocate | Browser organizer16/16 before final notes-only change; SDK Emulator9/9 includes cross-client and legacy persistence |

Local preview on4301 was built and identity-checked against published baseline `1b31a840f6c214f2452e5b238ea0fee3c735e215`. Final screenshots were inspected at390px light input and1280px dark result; the four width/theme combinations had no runtime errors or production network requests. Preview submission is intentionally disabled; queued/partial creation behavior is covered in the isolated browser test build. Physical devices, manual zoom and screen-reader output were not exercised.

### 2026-12-11 participant organizer role editor

The participant edit modal now puts `企画者（抽選で必ず参加）` beside the existing driver-role control. The organizer role is saved as participant-ID metadata so canonical participant normalization and older client payloads do not discard it; the same role resolver drives the roster badge and required lottery candidates.

| Check | Viewports / themes | Interaction and result | Evidence |
| --- | --- | --- | --- |
| Role control and modal geometry | 390×844 and 1280×900; light/dark; Chromium/WebKit | Pass, 8/8; checkbox label and focus geometry fit, no dialog horizontal overflow | `participants.spec.js`: organizer role editor layout assertions |
| Role save and lottery requirement | Chromium/WebKit desktop/mobile | Pass; Space toggles on/off, saved roster badge and reload state match, enabled organizer is preselected and locked as required in lottery settings; disabling it removes required status | `participants.spec.js`, `participant-lottery.spec.js`, `participant-lottery.test.mjs` |
| Local side browser | 513×677; synthetic `debugSample=all-tools` only | Pass; edited a synthetic participant, saved, saw the `企画者` badge and success notification. No production room or Firebase write was used. Legacy fixture identity conflicts intentionally prevent executing a draw in this view. | `http://127.0.0.1:4175/?debugSample=all-tools&view=participants`; draw behavior verified in isolated browser fixtures |

Physical-device, screen-reader, and browser zoom behavior remain unverified.

### 2026-12-13 site review follow-up

| Modal and state | Viewport / theme | Interaction and evidence |
| --- | --- | --- |
| Count-only settlement from purpose-based creation | Chromium 390×844, light | Driver count receives focus. The mode choices are reached through 「精算方法を変更」. The local preview captures the count view in `02-people-counts.png`; `first-use.spec.js` covers the focus and disclosure. |
| General settlement settings | Desktop and mobile coverage in `modal-layout.spec.js` | The ordinary settings entry retains mode and progress labels. |

The creation heading computes to 28px at 390px and 1280px on the dark local preview. The screenshots are `layout-dark-390.png` and `layout-dark-1280.png`. Physical devices, screen readers and browser zoom were outside this check.

### 2026-12-31 発表文の案内

| 画面・状態 | 幅 × 高さ | テーマ | キーボード | 確認 |
| --- | --- | --- | --- | --- |
| 発表文の編集・コピー | 390 × 900、1280 × 900 | ライト・ダーク | コピーにフォーカスでき、Escapeでホームの発表ボタンに戻る | 入力欄の computed style はモバイル16px / 400 / 24px、PC14px / 400 / 20px。フッターは画面内。登山・スキー・お出かけの最新名簿への更新とコピーは ChromiumのPC・モバイルで確認 |
| 企画ホーム | 390 × 900、1280 × 900 | ライト・ダーク | 発表ボタンを起点に確認 | 「学務書類用CSV」に変更後、横スクロールなし。発表文を開いた状態でもページ幅は390pxと1280pxに収まり、ライト・ダークともフッターは画面内 |
| 実機、拡大、読み上げ | — | — | — | 未確認 |

### 2026-12-31 書類用の引き継ぎ

| 画面・状態 | 幅 × 高さ | テーマ | キーボード | 結果 |
| --- | --- | --- | --- | --- |
| 企画ホームから引き継ぎ画面、サンプルCSVを開く | 390 × 900、1280 × 900 | ライト・ダーク | Enterで遷移・プレビューを開く。閉じるボタンもEnterで操作 | 横スクロールなし。開いた直後のEscapeではサンプルプレビューが閉じなかった。実機・拡大・読み上げは未確認 |
| 確定後の作成、作成権限なし、手元の名簿のCSV | ChromiumのPC・モバイル | テスト既定 | ブラウザテストの作成・取得操作 | 募集から精算のホーム案内を含めた22件が合格。実際の会員情報を含むファイルは作成していない |
