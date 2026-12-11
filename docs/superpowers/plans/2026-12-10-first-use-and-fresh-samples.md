# 初めて使う幹事の導線改善と、開くたびに初期状態で始まる見本企画の実装計画

> **実行担当はLuna。** 実装を指示された時点で `superpowers:executing-plans` に従い、作業を上から進める。この文書の作成依頼は計画のみ。**Lunaの完了後、GPT-6.2-solが別のセッションで独立検証する。** チェック欄は証拠がある項目だけ記入する。

**目的:** 初めての幹事が、募集・名簿・精算の目的から始め、各画面の次の操作を判断できるようにする。見本を入口から開き直したときに、初期状態から確認できる。
**構成:** 既存のReact/Carbon、通常の企画データと編集操作を再利用する。見本は既存カタログとoffline synthetic fixture、preview/browser testsで動作確認する。専用の発行サーバーや期限管理は今回追加しない。
**対象:** 公開版の応募フォーム入口（room IDは共有計画に記載しない）および初回利用監査の指摘1〜21。仕様は本文「判断済みの仕様」「見本データ一覧」に集約し、今回の簡素化範囲だけを記録する。
**基点:** 2026-12-10確認時のmainは `2d654f42d81ebcc20b09c61485d5e097b0d9a54d`。実行開始時にmain、公開manifest、Portalの実際のvendored版を更新確認する。

## 判断済みの仕様

- 初回の主な選択は「応募フォームで募集する」「参加者を登録する」。名簿なしの精算も選べる。すでに編集した企画・タブを指定したURLは直接開ける。空企画の直接リンクに対しても、各画面にその場で進める選択肢を置く。
- 全員がたどる必須ウィザードは設けない。現在の状態でいちばん有用な操作を目立たせ、任意操作は必要なときに開く。「タブを編集」はタブ列の末尾に置く。
- 応募締切の扱いは現行workerの実装と公開設定を確認する。期限の掲載だけなら「応募ページに表示する締切日」とし、受付終了はGoogleフォーム側で行う旨を表示する。今回は自動締切を追加しない。
- preview入口を開き直すと初期状態に戻り、同じpreview内では編集を再読み込み後も確認できる。
- 見本カタログの現行リンクを維持する。offline synthetic fixtureとpreview/browser testsで、入口から開き直した場合の初期状態と同じpreview内の編集保持を確認する。
- 固定見本へのリンクを通常の企画一覧やタブから誤って開かないようにする。見本の安全redirectは、今回のfixture検証候補とは別のレビュー単位にする。
- 初期値はバージョン管理された架空fixtureから作る。実際の本番企画や以前の固定見本をfixtureの原本として参照しない。既存の通常room URLはそのまま開き、自動リセットしない。
- 今回はsample専用発行、期限管理、共有やcleanupを追加しない。通常企画のフォーム受付経路は維持する。
- 通常企画/ライブroomへの書き込みは禁止。秘密鍵、フォーム編集ID、登録メール、個人の回答、ローカル読戻しや生成物をPRに含めない。
- 初回導線と見本fixtureは同じ目的の変更だが別コミットで管理する。Lunaは候補実装と証拠をまとめ、6.2-solの独立検証は同じ候補SHAに対して行う。今回のスコープでは公開しない。

## 所有ファイルと担当

| 対象 | 主な作業ファイル |
|---|---|
| 企画一覧・作成・空企画 | `apps/react/src/components/ProjectEntry.jsx`、`App.jsx`、`services/project-entry.js`、`services/project-workspace.js`、共通の `InitialEmptyState` |
| ヘッダー・タブ・共有 | `components/AppHeader.jsx`、`components/ProjectToolsWorkspace.jsx`、`services/application-form-link.js`、`styles.scss` |
| フォーム | Portalの `packages/form-maker/src/FormMakerWorkspace.jsx`、`OrganizerAnswerFields.jsx` と関連スタイル。Circleの `services/form-maker-workspace.js`、`ProjectToolsWorkspace.jsx`、vendored tarballとlockfile。workerの期限処理は現物を確認する |
| 名簿・抽選・車割・班割・精算 | `components/Participants.jsx`、`RegistrationModal.jsx`、`ParticipantLottery.jsx`、`Allocation.jsx`、`Settlement.jsx`、`SettlementSettingsModal.jsx` |
| 見本fixtureとpreview | `services/sample-projects.js`、`components/SampleProjectsModal.jsx`、`tests/sample-projects.test.mjs`、`tests/browser/sample-projects.spec.js` |
| 検証 | `apps/react/tests/browser/{shell,project-workspace,registration,participant-lottery,organizer-flow,allocation,settlement-entry-mode,sample-projects}.spec.js`、`tests/helpers/normal-lottery-room.mjs`、`tests/emulator/room-sync.test.mjs`、`tests/sample-projects.test.mjs`、Portalのフォーム契約テスト |

表中の省略パスは `apps/react/src` からの相対。現行mainで移動している場合は実所有者を特定して読み替える。

## 指摘1〜21と合格条件の対応

| 監査番号 | 作業 | 合格条件 |
|---|---|---|
| 1 | A | 空企画から募集・名簿・名簿なし精算に進める。既存タブの直接URLも使える |
| 2 | B | 同じ企画で幹事用リンクと応募者用リンクを明示的に区別。コピー結果にも送り先が出る |
| 3 | B | 締切の掲載範囲と受付を止める方法が分かる。日付の前後矛盾は該当欄で直せる |
| 4 | B | 作成前にGoogleフォームで募集する画面だと分かり、作成結果を予測できる |
| 5 | B | 回答0件はリンク共有、回答ありは応募者を確認する操作を主に表示。受付・回答・確定を混同しない |
| 6 | C | 車割と班割の空画面に、それぞれの前提と次の操作が出る。募集済みなら回答確認に進める |
| 7 | D | 名簿なし計算と名簿を使った集金管理を、選択前に区別できる |
| 8 | D | 名簿なしの入口から人数入力へ進む。端数・協力代・集金方法を変更せず既定値で進める |
| 9 | A・B | 入力済み企画名をフォームに引き継ぐ。未設定は入力へ進める。変更の反映先を表示 |
| 10 | B | フォームを編集する幹事のGoogleアカウントのメールだと分かる |
| 11 | B | 企画者として登録され、応募者側の抽選では必ず参加になると分かる |
| 12 | A | テンプレートごとに開始方法と表示タブが選択前に分かる。カスタムは補助に置く |
| 13 | C | 応募数・確定人数・抽選枠・定員の関係が分かる。確定済み企画の初期表示は名簿が主 |
| 14 | C | 参加者選定と配置の組み直しを操作名で区別。確定・保存前に影響範囲を表示 |
| 15 | C | 名前の一括入力と回答表の貼り付けを見分けられ、既存の取り込み方式が動く |
| 16 | B | 短いスマホ画面でも必須欄と作成ボタンが見つかる。任意欄を開いた際にも押せる |
| 17 | B・D・E | 日付の順序とラベルの対応が明確。日付と数値操作のアクセシブル名を日本語化 |
| 18 | E | タブ編集は末尾。設定と作業の区別、横に続くタブ、選択中タブ、キーボード操作を確認 |
| 19 | C | 定員・空席・未割り当てと次の操作を先に表示。初回割り当てと組み直しを区別 |
| 20 | A・F | 最近開いた企画、共有リンク、見本の入口を区別。同名番号は一覧表示だけに使う。見本入口を開き直すと初期状態を確認できる |
| 21 | B・E・F | 入力・作成・保存でエラー後の回復操作が分かる。二重作成と未保存なのに成功と見える状態を防ぐ |

## 実装順（Luna）

### 0. 基準と検証環境をそろえる

- [ ] `AGENTS.md`、`apps/react/AGENTS.md`、`docs/development/verification-and-release.md` を読む。main SHA、公開manifestのsourceSha・digest、PortalソースとCircleのvendor版、既存未コミット差分を記録。
- [ ] 新規ブランチは `codex/first-use-and-fresh-samples`。同じチェックアウトの無関係な差分は保持する。必要な場合は既存のworktree手順で隔離する。
- [ ] 既存公開版の空企画、フォームあり、手動、名簿なし精算を操作し、初期画面・現在のボタン・保存境界を記録。公開版では表示を調べ、書き込みを伴う再現は専用環境で行う。
- [ ] `tests/helpers/normal-lottery-room.mjs` のデータ生成を確認。下のデータ一覧から、まず空企画・4台・5台の3件を通常のスキーマで作れる共通fixtureにする。残りは各担当タスクで追加。
- [ ] Carbon Builder/MCPは実装で触る空状態、Tabs、Button、Form、DatePicker、Notification等の既存バージョン・利用指針・実際のDOMを調べるために使う。プロジェクト固有の導線判断は画面記録に分けて書く。

### A. 初回の入口、企画作成、企画名（1・9・12・20）

- [ ] `first-use.spec.js` に「募集を始める」「名簿を登録」「名簿なしで精算」「既存の企画を再開」の4ケースを追加。募集を選んだら作成フォーム、名簿なら登録、精算なら人数入力に進み、無関係な項目を要求されないことを確認する。
- [ ] `ProjectEntry.jsx` で企画の作成と最近の履歴を区別し、「共有された企画リンクを開く」方法と「見本を見る」を用意。共有リンクを入力できる形なら、このサイトの企画URLだけを受け付け、同名番号は表示上の区別として維持する。
- [ ] 企画作成時は用途が分かる説明と推奨タブを表示。空企画の最初の画面は目的選択へ。フォームの直接URLを開いた場合は作成画面と「フォームを使わず参加者を登録」を表示する。既存企画や、その画面で既に作業を始めた人に初回画面を毎回重ねない。
- [ ] 企画名の入力・引き継ぎ・後からの変更範囲をテスト。未設定時に必須になるのは何の作業か説明し、他画面に戻って二重入力しなくて済むことを確認。
- [ ] 対象browser specを通し、企画一覧・既存リンク・タブからの再開を別テストで維持。

### B. 応募フォーム・共有・作成結果（2–5・9–11・16–17・21）

- [ ] Portal側で作成前、作成中、結果不明、失敗、作成済み0件、回答あり、企画者回答のみ失敗を再現。返信なしや二重クリックでも同じ依頼に戻れ、新しいフォームの二重作成を誘発しないことをテスト。
- [ ] 見出し「Googleフォームで参加者を募集する」、短い作成結果の説明、幹事の編集用Googleアカウントの案内を配置。実施日・応募締切日・説明を「応募者に伝える情報」にまとめる。未入力時の必須エラーは該当欄へ。日付順序・締切の扱い・公開先の説明を入力欄に対応付ける。
- [ ] 「企画者として参加者に加える」は任意。選択時に追加欄を表示し、企画者になることと必ず参加になることをその場で説明。参加者欄の役割表示と一致させる。
- [ ] 幹事用「企画リンクをコピー」と応募者用「応募リンクをコピー」を見た目・文言・確認通知で区別。作成済み0件では共有、回答が届いたら「応募者を見る」。リンク先と、実際にどのURLをコピーしたかをテスト。状態が分からない場合は不確かな表示にして、受付中・受付終了と断定しない。
- [ ] 日付は年・月・日が分かる表示とアクセシブル名にする。ブラウザー既定表示が端末の言語とずれる場合を確認し、スマホの入力とカレンダー操作の両方を保持。
- [ ] Circleが使用するPortalパッケージを元ソースから正規の手順で更新し、同じバージョンのtarball・依存・lockfileを検証。Portal本体と組み込み表示の両方で対象テストを通す。

### C. 参加者から車割・班割へ進む（6・13–15・19）

- [ ] 未登録、フォーム連携0件、未確定25件、全員参加できる、確定済み、複数同姓同名の各画面をテスト。手入力の名前と回答表の入力先の違い、キャンセル、修正・再確認、確定後の保存を確認。
- [ ] 車割と班割の空状態の文言・次の操作を個別にする。手入力の後には、誰を運転手・班長にして何人入れるか、何から始めればよいかを出す。フォーム募集中は回答/参加者の確認へ案内する。
- [ ] 応募者数・参加人数・定員・必ず参加する人数・抽選対象/枠を計画と結果で区別。20席に25応募なら20人を初期値とし、企画者と使う車の運転手を固定。変更できる人数と範囲を示す。全員入れる場合は抽選なしで確定へ進める。既存確定企画は「参加者を確認」が中心。再抽選の確定前に名簿・車割・班割・精算への影響を示す。
- [ ] 車割・班割の画面では定員、空き枠、未割り当て、定員超過を区別。既存配置を保ったまま未割り当てだけを入れる経路と、組み直す操作を分ける。残数・配置の変更は通常の割当コマンドを使う。
- [ ] 確定0人変更、企画者が車を出さない場合、定員超過、フォーム切替、旧版読込、発表文/CSV、端末間共有を確認。#158世代のmarkerless ID mapは確定操作とread-side fallbackを区別できないため自動確定せず、現在の保存名簿を発表/CSVに使う導線と、幹事の明示確認操作を用意する。保存の前提条件や旧版互換を緩めない。

### D. 精算の入口と既定値（7–8・17）

- [ ] `settlement-entry-mode.spec.js` に名簿なし・名簿あり・途中から名簿利用への切替、取消、再読込のケースを追加。人数だけの入口で方法の再選択を要求しないことを確認。
- [ ] 最初の画面に目的の差を示す。名簿なしは人数入力から開始し、費用へ案内。既存の端数・協力代・支払元・集金ルールは現在値を確認・変更できる設定にする。既定値での結果と既存企画の計算結果を同じ入力で比較する。
- [ ] 0円と費用未入力を区別し、未入力車での新規支払い不可、既存支払い取り消し、入力済み0円の扱いを確認。人数の増減操作の読み上げ名を日本語にする。支払いを記録する操作は実送金の意味を持たない。

### E. 共通のナビゲーション、表示、エラー（17–18・21）

- [ ] タブ末尾に編集を残し、作業用タブと設定の見た目を区別。横に続くこと、今どこにいるか、表示/非表示を変更したあとにどこに戻るかを確認。
- [ ] 画面の埋まり方、主要ボタンの位置、用語、余白を同種の操作で揃える。スマホ390px・短い667px高、1280px、ライト/ダーク、キーボードのフォーカス、長い企画名、横はみ出し、マウスとタッチでの対象区別を実ブラウザーで確認する。自動検査と実機の確認結果を区別する。
- [ ] 下書き・送信中・保存済み・共有未完了・失敗・競合を区別し、必要な画面に具体的な回復操作を出す。操作開始時点で成功表示を出さない。入力を保った再試行と、失敗後のフォーカスを確認する。

### F. 見本リンクとoffline preview fixture（20–21）

- [ ] カタログの現行リンクと「フォーム連携」「手動登録」の2分類を維持し、既存見本を「準備中」に無効化しない。
- [ ] offline synthetic fixtureで、入口から開き直した見本が初期状態であること、同じpreview内で編集した値は再読み込み後も確認できることをテストする。見本確認に通常企画/ライブroomへ書き込まない。
- [ ] `3bb67837`相当の「準備中」無効化を戻し、カタログの既存URLを維持する。`7be53e84`相当の旧 `debugSample=all-tools` 安全redirectは、room付きURLで通常room runtimeを起動しないことを別レビュー単位に分け、今回のfixture候補に混ぜない。

## 見本データ一覧

公開カタログの現行「フォーム連携」「手動登録」リンクは維持する。14種類の公開patternは今回作らない。実装と確認には、変更箇所を再現する最小offline synthetic fixtureだけを使う。

| fixture | 状態 | 確認内容 |
|---|---|---|
| 空の新規企画 | 企画名未設定、参加者なし、フォームなし | 初回目的選択、目的に応じた作成後の画面、手入力・人数だけで精算への導線 |
| フォーム連携名簿 | 合成応募データと参加者を含む | 未確定/確定、同名識別、車・班の空状態、名簿確定・読込の保存境界 |

previewの入口から開き直したときは初期fixtureを表示し、同じpreview内で加えた編集は再読み込み後も確認できることを受け入条件にする。通常企画/ライブroomへの書き込み、公開見本の共有・期限・清掃検証は行わない。
## 受け入れ検証（Luna）

- [x] `git diff --check`、`npm --prefix apps/react run build`、offline設定で `npm --prefix apps/react test`、対象 `test:browser`、Emulatorの `test:emulator` と互換テストを実行する。候補 `a2136971` でunit 265/265、room-sync Emulator 18/18、legacy contracts、production buildが成功。環境変数・ポート・classifierの指定は既存の検証文書を正とする。
- [ ] Chromium/WebKit×desktop/mobileの4構成、390×667と1280px、ライト/ダーク。 `tools/assert-browser-clean.mjs` を通す。件数・skip・未実施が分かる記録を残す。
- [x] preview操作で、見本入口から開き直した状態が初期状態になり、同じpreview内の編集値が再読み込み後も確認できることを実操作する。offline fixtureと前候補 `bd76660c` の独立IABで確認。sample checkにlive roomへの保存・共有を使わない。
- [x] レビュー可能な候補を作り、公開manifestの最新 `sourceSha` を基準に `build:preview` と `check:preview` で出所と配布アセットを照合。PRはこの計画では作成しない。候補SHA、PortalとCircleの対応、検証結果、fixture、未確認項目、差分から除外した作業ファイルを本節に整理する。

## 独立確認（GPT-6.2-sol）

- [x] Lunaの報告の再掲ではなく、候補差分と21項目対応表を自分で照合。候補SHA、テスト件数/skip、Portalのvendor版、見本fixtureとlocal previewの挙動を確認。独立報告は `.superpowers/sdd/2026-12-10-first-use-and-fresh-samples/final-independent-review-a2136971.md`。
- [ ] **サイドブラウザーで候補版を実操作する。** 企画一覧→目的選択→応募フォーム前半・手動登録・人数だけの精算の3経路を初回ユーザー手順で通す。タブ編集、モバイルとdesktop、直接URL、戻る、閉じる、フォーカス、入力エラーの回復を実操作。日付、権限、次の操作の言い回しを確認。
- [x] 最小fixtureを使い、同じpreview内の編集保持と入口からの再オープン時の初期状態を確認する。前候補のIABとbrowser fixtureで確認済み。実サービス連携やlive-room共有に置き換えない。
- [x] 不合格は「画面、fixture、操作、期待値、実際」の5点と修正対象をLunaへ返す。前候補での同期欠陥4件を修正し、候補 `a2136971` の変更範囲を独立再確認。
- [ ] 公開を行う場合は既存release workflowのroot smokeとmanifest確認を通す。sample fixture検証では本番roomを使わない。
- [x] 報告には候補SHA、合格範囲、見本fixtureの確認結果、独立実操作の結果、未確認項目を記載する。PR・実行IDは未作成（この計画では公開しない）。

## 最終の重点確認

1. 空企画かつ深いリンク、個人利用とフォーム連携の両方から第一操作に進める（A・B・C）。
2. 確定済みの企画で設定だけを見て戻っても、参加者・車・精算の保存値が変わらない（C・D・E）。
3. 見本入口から開き直すとfixtureが初期状態になり、同じpreview内の編集内容は確認のため保持される（F）。
4. 見本確認はoffline synthetic fixtureを使い、通常企画/ライブroomへ書き込まない（F）。
5. フォーム見本は普通の名簿と抽選・精算が動く範囲をfixtureで確認する。実フォームの権限や受付は今回の対象外（B・C・F）。

## 実装・検証結果（2026-12-11）

実装候補のコードSHAは `a213697173a86d1d77cafdfc538e14c7a88219d4`。同一SHAをGPT-6.2-solが独立レビューし、Critical / Important / Minor はすべて0件。2026-12-11の当初範囲はローカルまでだったが、後続のユーザー指示でPR作成・マージ・本番公開まで明示的に拡張されたため、以後はリリース標準手順を適用する。

| 領域 | 結果と証拠 | 制約・未確認 |
|---|---|---|
| A 初回の入口・企画一覧 | 空企画から募集・手動登録・人数精算へ進む導線、企画一覧のリンク、同名表示を既存のfirst-use / sample-projects browser testsと前候補の独立IABで確認。 | 最新候補IABでは既存の合成名簿画面と精算設定を中心に確認し、初回入口3経路は再操作していない。通常roomの保存先には書き込んでいない。 |
| B 応募フォーム・作成結果 | Portal契約・フォームmaker workspaceと全体browser suiteで確認。vendorはCircle同梱の `@sanpokai/form-maker-workspace 1.0.19`。フォーム前半、企画者の必ず参加、締切の掲載範囲、Googleフォーム側で受付を止める説明を前候補IABで確認。Organizerの合成ジョブテストは4/4。 | 最新候補IABではフォーム作成経路は再操作していない。実Googleフォームの送信・実サービス障害、実端末の日付ピッカーは未確認。 |
| C 名簿・抽選・配置・旧版互換 | 最新候補で通常抽選と旧#158形式の名簿確認をack後に確定する。確認待ちは確定表示・発表・CSVを遮断し、競合・永久拒否は共有状態へ戻してやり直せる。handoff v1・tokenなしの旧保存名簿は氏名のみを端末CSVへ出し、学籍番号なしを表示、handoff呼出0。sync service 30/30、RTDB Emulator 18/18、独立Chromium UI 4/4。最新IABのoffline名簿fixtureでも確認モーダルから確定操作まで表示・操作でき、ローカル成功表示と発表/CSV導線を確認。 | IABのoffline fixtureは遅延ack・拒否を再現しない。これらは独立Chromiumの合成共有先検証の証拠であり、IABでの実操作ではない。公開見本や通常企画への書込なし。 |
| D 精算 | 人数だけの精算の入力エラー・戻る・閉じるをIAB（前候補）で確認。費用未入力、既存支払い取消、明示¥0を含む全体browser suiteは前候補で842/842成功（既知WebKit skip 2）。ProgressStepの読み上げ用ラベルは最新候補のChromium / WebKitテスト4/4で日本語化を確認。最新IABでは精算設定の3段階（精算方法・車出し協力代・集金ルール）を開き、項目・案内を確認後キャンセル。 | 設定保存や金銭の送受、本番データの変更は行っていない。 |
| E ナビゲーション・失敗回復 | タブ末尾の編集、Home/End、名簿の入力エラー回復、390×667 light/darkと1280pxの横はみ出しなしを独立IAB（前候補）で確認。最新候補では保存待ち・拒否後の戻りを独立Chromium 4/4、関連browser 12/12で確認。最新IABのローカルプレビューはCodex `open_in_codex` で受付後、表示と画面操作を実確認。 | 最新IABで共有遅延・拒否後の戻りは未確認。合成同期テスト結果と区別する。 |
| F 見本リンク・offline preview | 現行カタログのリンクと「フォーム連携」「手動登録」分類を維持。offline fixtureで編集後reloadは同じDEBUG roomに保持し、入口から開き直すと新しいDEBUG IDの初期15応募・13参加に戻ることをbrowser testと独立IAB（前候補）で確認。今回も最終候補のoffline画面をIABに表示し、名簿確定を実操作。新たな外部通信0。 | 専用発行・期限・共有・cleanupはスコープ外。 |

### SHA別の検証記録

- `bd76660c9f488fcefcd6f310d603870edd011cc9`: browser 842成功・既知WebKit skip 2・失敗0、Browser Emulator 4/4、offline previewと初回経路のIAB操作を含む。独立レビューでは同期の遅延・拒否時3件と英語読み上げラベル1件を検出したため、これを最終合格SHAとはしない。
- `a213697173a86d1d77cafdfc538e14c7a88219d4`: React unit 265/265、room-sync Emulator 18/18、legacy contracts PASS、対象browser 12/12、production build PASS。6.2-solはsync service 30/30、変更spec 6/6、実React・実room-sync・合成共有先のChromium UI 4/4を独立実行し、追加指摘0件。`assets/js/core/sync-controller.js`を含む共有同期変更のため互換経路を確認済み。
- 2026-12-11に公開manifestを再取得。最新 `sourceSha=d907e3f8d58f105d5b85ff87a4363bb9ceede3bb`、`assetDigest=68f221681fb0f44739048c745762cf7bb7d65ff4e0193300ccb944c03b5ff148`。このSHAは取得時の `origin/main` と一致。現在のfetch済み `origin/main` は `2d654f42d81ebcc20b09c61485d5e097b0d9a54d`。local-only `build:preview` / `check:preview` は最終HEAD `9e39656de35e37d9cc978b7afd11386acab28edf` に対し、公開基準d907、indexと8 bundled assetsの一致を確認。
- Codex `open_in_codex` の右側配置で最終候補を `http://127.0.0.1:4174/?debugSample=all-tools&view=participants&room=DEBUG-48870760CBC24872` に開き、IABの表示とDOMを確認。新しいDEBUG roomには初期の応募15人・参加13人が表示された。参加者タブで旧形式の確認モーダルを開き、名簿確定してローカル成功表示・発表と端末CSVの導線を確認。精算タブの設定wizardを3段階開き、確認後にキャンセル。通常roomやFirebaseへの書込みなし。
- このoffline previewは共有ackの遅延や `PERMISSION_DENIED` を再現しない。保存待ち・拒否後のロールバックは最新実装候補の独立Chromium合成transport/UI試験4/4と関連browser 12/12を根拠とし、IABで実操作したとは扱わない。以前4288で発生したURL policy拒否は、4174を正規の `open_in_codex` で開けた今回の確認とは切り分ける。
- `origin/main...HEAD` は50追跡ファイル。Form Maker workspace 1.0.19のvendor tarball・lockfile、React source/tests、shared `assets/js/core/sync-controller.js`、本計画記録を含む。`dist-emulator-test/`、`dist-offline-test/`、旧sample設計specは未追跡のためPRへ含めない。

### PRと本番公開への範囲更新（2026-12-11）

- ユーザーの明示指示により、当初の「PRを作らない・公開しない」条件は今回のリリースに限り更新。候補ブランチをpushし、PR必須CI通過後にマージする。
- classifierは `origin/main=2d654f42d81ebcc20b09c61485d5e097b0d9a54d` と候補 `9e39656de35e37d9cc978b7afd11386acab28edf` の差分を `full` と分類。React、shared、legacy、infrastructure、Firebase、visual各checkとsource legacy確認が必要。
- `assets/js/core/sync-controller.js` の同期patch差分を含むため、head/baseのlegacy互換checkとEmulatorの合成room検証を維持する。候補 `a2136971` のunit 265/265、room-sync Emulator 18/18、legacy contracts、関連browser 12/12、独立6.2-sol確認はコードが同じため再利用し、PR CIで新baseに対するfull範囲を判定する。
- マージ後はmain対象SHAの `Release / Readiness` を待ち、標準 `React Production Release` dispatchを実行する。共有変更のcompatibility経路ではworkflowがroot・`/react/`・`/legacy/` 成果物を同一SHA/同一buildから発行し、P9だけのroot smoke、両ブラウザー確認、run固有スモークルームcleanup、公開rootと`/react/`のmanifestを照合する。
- PR番号、head/base SHA、必須check、merge SHA、readiness/release run、rootと`/react/` manifest、browser smoke、P9 cleanupを完了時に追記する。公開後に本番サイドブラウザーで初回導線・新UIを実操作し、保存/拒否は合成検証結果とP9 smoke結果を区別して記録する。
