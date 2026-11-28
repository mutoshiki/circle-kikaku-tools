# 参加者名簿・精算・企画一覧の修正計画

> 実装時は superpowers:executing-plans を使い、各項目の再現、修正、検証を順に進める。

**目的**　幹事が「誰を確定したか」「どの車に支払ったか」を画面から正しく判断でき、スマホで意図した項目を操作できるようにする。

**構成**　名簿の確定だけを共有状態として扱う。支払いには既存の精算データと判定を使い、残る3件は React コンポーネントとスタイルの変更に収める。

**使用技術**　React、Carbon、既存の room store と Firebase 同期、Node.js のテスト、Playwright。

**対象**　PR #159 の `eaff859c` に対する11月28日の実画面レビュー5件。作業は既存の `codex/site-audit-fixes` で続ける。

## 共通条件とレビュー観点

- 通常の企画データには書き込まない。ローカルと Emulator の架空データで再現する。公開時は AGENTS.md と既存リリース経路に従う。
- 確定履歴のない旧企画、費用未入力で支払済みの旧記録、長い氏名、学籍番号のない同姓同名、長い企画名を各担当項目の回帰ケースに含める。
- 各項目で先に現在の不具合をテストまたは画面上で再現し、同じ入力と操作で修正後を確認する。項目単位でコミットする。

## 1. 参加者の確定を明示的に記録する

**対象**　`apps/react/src/store/room-store.js`、`apps/react/src/components/Participants.jsx`、legacy 側の `assets/js/features/form-applicant-sync-v2.js` とその保存経路。テストは `apps/react/tests/applicants.test.mjs`、`apps/react/tests/browser/site-audit-fixes.spec.js`、`apps/react/tests/emulator/room-sync.test.mjs`、`tests/form-applicant-sync-v2-contract.mjs`。

- [ ] 手入力の幹事1人・フォーム応募者2人で開始し、確定前は3人を選択画面で確認できるテストを追加する。「確定済み」は表示されず、幹事の既存チェックは残ることを確認する。
- [ ] フォーム連携時の `applySelection` 成功で、選択結果と同じ書き込みに `meta/participantSelectionConfirmed` の真偽値を含める。参加者の増減がゼロでも初回確定を保存する。書き込み元は React と legacy の確定操作に限定する。回答更新のたびに置き換わる `applicationSync` の外に持ち、企画リセット・別フォームへの切り替えで以前の確定状態を引き継がないことを確認する。
- [ ] 記録がない旧企画は、参加者と割り当てを保持したまま全応募者を見せる。氏名一致や回答キーと参加者IDの対応だけで「確定済み」と推定しない。既存の名簿を初期選択に使い、開いただけでは保存しない。既存の発表文・CSVを使う人が再確定を要求されないよう、名簿の有無と各機能の既存利用条件を個別に扱う。
- [ ] 1人を選んで確定 → 再読み込みと別端末で同じ名簿 →「参加者を選び直す」で全応募者に戻る、を検証する。キャンセル、手動追加、フォーム回答の追加では確定操作を発生させない。0人での明示確定も区別し、「絞り込み条件に一致する人はいません」と誤表示しない。legacy からの保存、同期再試行、古い端末の無関係な更新で記録が消えないことも確認する。

## 2. 費用未入力の車への支払い記録を防ぐ

**対象**　`apps/react/src/components/Settlement.jsx`、`apps/react/src/components/settlement/SettlementPaymentRow.jsx`、`apps/react/tests/browser/settlement.spec.js` と `site-audit-fixes.spec.js`。

- [ ] 「費用未入力」の車でチェックすると、再読み込み後も「支払済み」になる現象を再現する。
- [ ] 既存の `showUnentered` に基づき、未入力・未払いなら「費用を入力」を表示し、支払いを記録する操作を出さない。明示的な0円や、運転手への謝礼だけで支払額が出る場合は、既存の金額表示と判定を維持する。
- [ ] 未入力なのに既に支払済みの車は記録を保持し、「支払済み（費用未入力）」と「支払い記録を取り消す」を表示する。取消後は費用入力に進める。通常の支払い・取消・再読込、別の車と集金記録への影響も検証する。

## 3. 氏名と編集メニューのタップ領域を分ける

**対象**　`apps/react/src/components/Participants.jsx`、`apps/react/src/styles.scss`、`apps/react/tests/browser/site-audit-boundaries.spec.js`。

- [ ] 幅390pxで氏名の最初の文字をタップし、「編集」「削除」が開く現在の動作を再現する。
- [ ] 行を、選択中だけ現れる左端のチェック欄、伸縮する氏名・学年、右端の操作ボタンに分ける。長い氏名は中央で折り返す。メニューには既存の「○○の操作」というアクセシブル名を残す。
- [ ] 氏名タップではメニューが開かず、右端で該当者のメニューだけが開くことを実操作で確認する。選び直し中のチェック、キーボード操作、Escape 後のフォーカス、幅390px・1280pxでの非重複も確認する。

## 4. 同姓同名の案内を一度にまとめ、人物を識別できるようにする

**対象**　`apps/react/src/components/registration-input.js`、`RegistrationModal.jsx`、`apps/react/tests/registration-input.test.mjs`、`apps/react/tests/browser/registration.spec.js`。

- [ ] 同じ氏名・異なる学年の2行を貼り付ける。指示が2回表示されることと、各入力欄から学年が読み取れないことを再現する。
- [ ] 案内を重複する回答の直前に1回だけ置く。「別の人は表示名を変えてください。同じ人の回答は1行だけ残してください。」とし、対象欄に行番号・元の氏名・表にある学年や学籍番号を表示する。不明な属性は省く。異なる重複グループを混同せず、途中に空行があっても案内の行番号が貼り付けた表と一致するようにする。
- [ ] 未解決で登録を押すと最初の該当欄にフォーカスし、区別できる名前にすると2人分の学年・車出しを保持して登録できることを確認する。通常の貼り付けエラー、日本語変換中の Enter、修正後のエラー解除も確認する。

## 5. スマホの企画一覧で企画名を先に読めるようにする

**対象**　`apps/react/src/components/ProjectEntry.jsx`、`apps/react/src/styles.scss`、`apps/react/tests/browser/site-audit-fixes.spec.js` と `site-audit-boundaries.spec.js`。

- [ ] 幅390pxで「山歩き合宿（下見）」を表示し、現状の折り返しとリンク・別名編集ボタンの領域を記録する。
- [ ] 企画名のリンクに行の残り幅を渡す。別タブで開くことはリンク横のアイコンと読み上げ名で伝える。「別名を編集」は行末の編集アイコンにまとめ、対象企画が分かる名前とフォーカス表示を残す。元の企画名・実施日・企画ID・閲覧日時は下段に置く。
- [ ] 上記の短い企画名は390pxで1行、長い名前は自然に折り返すことを確認する。同名2件で、タイトルは正しい企画を別タブで開き、編集は対象の別名ダイアログだけを開く。保存・取消・空欄による復元・フォーカス復帰を検証する。

## 統合検証と公開の完了条件

1. リポジトリの offline 用テスト環境で React build と unit を実行。対象ブラウザテストは `npm --prefix apps/react run test:browser -- site-audit-fixes.spec.js site-audit-boundaries.spec.js registration.spec.js settlement.spec.js`。Chromium・WebKit のデスクトップ／モバイルで結果を確認する。名簿の共有変更には Emulator・shared・legacy 互換検証を加える。
2. 390px と1280pxで、確定前後の名簿、費用未入力、同姓同名、企画一覧を同じデータで撮影する。横スクロール、文字の重なり、重複文言、タップ先、ライト／ダークでの読め方を差分で確認する。
3. PR #159 の変更を検証してマージ後、対象の main SHA の `Release / Readiness` 成功を確認する。既存の `React Production Release` で互換確認と root 公開を行い、両ブラウザの production smoke および専用ルーム `P9A93LMQ` の cleanup 成功までを実装の完了とする。
