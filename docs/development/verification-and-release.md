# 検証と公開の進め方

変更の大きさに合わせて検証し、成功済み工程を理由なく繰り返さない。

## 変更範囲の決定

1. 変更前に対象SHA、`origin/main`、未コミット変更を一度確認する。無関係な差分は保持する。
2. ローカルとCIの選択基準は `node tools/classify-release-changes.mjs <base-sha> <head-sha>` にそろえる。
3. CI分類器は実際のdiff内容と変更領域を確認する。表示文言だけのReact component変更は、component名と変更されたbrowser specから対象テストを選ぶ。静的な表示・レイアウト変更は対象specとvisual checkを選ぶ。
4. event handler、状態遷移、保存・計算、共有UI、App shell、domain、service、sync、store、Firebase、schema、依存/config変更、unknown path、diff取得不能はfull扱いにする。判定できない場合は狭めない。
5. 対象specは変更されたspec自身またはcomponentと同名のspecから動的に選ぶ。対象specが見つからないcomponent変更はfull扱いとする。固定のファイル単位許可リストは使わない。

## ローカル検証

- 文言を変えたら、push前に旧表記と新表記を `apps/react/tests` 全体で検索する。offlineとEmulatorの両方で、ボタン名・読み上げ名・期待値をまとめて確認する。同名の見出しとチェックボックスがある場合は `getByRole('checkbox', { name: '登山計画書', exact: true })` のように操作対象を指定し、該当するテストを実行する。
- UI修正は対象unitと対象browser specを実行する。例: `SANPO_TEST_FIREBASE_TARGET=offline` と `demo-circle-kikaku-tools` のloopback設定の下で `npm --prefix apps/react run test:browser -- <spec> --project chromium-desktop --project chromium-mobile --workers=2`。必要に応じ同じ対象を `webkit-mobile` でも実行する。
- React精算の移動距離はGoogleマップで確認して手入力する。Google Maps／Places／Routes APIのキーや検索通信を必要とせず、対象browser specではガイド・リンク・入力保持・既存計算を確認する。
- Firebaseや共有境界はFirebase Emulatorと該当するlegacy互換checkを追加する。通常のテストから本番Firebaseへ接続しない。
- ブラウザーレポートは `tools/assert-browser-clean.mjs` で確認する。0件、全skip、未実行project、unexpected/flakyは成功にしない。明示skipは通過件数と分けて表示する。
- offline Playwrightだけ `SANPO_PLAYWRIGHT_WORKERS=1|2` を選べる。Emulatorと本番P9は直列のままにする。

## CIとベースライン

- `Release / Readiness` を唯一のrequired checkとして維持する。対象jobがskipされたときは、分類結果で不要と判定された場合だけ許容する。
- legacyのheadテストが成功したらbase checkout・install・再実行を省く。head失敗時はbaseを実行してテストID単位で比較し、shared/source変更の失敗を隠さない。
- 同じSHAで成功したCIは再利用する。新しいSHA、失敗、未確認の影響が出たときだけ該当範囲を再検証する。PR結果をmain SHAの必須checkの代わりにしない。
- CI summaryには選択profile/specと実行reportの件数を残す。比較ではテスト範囲とrunner経過時間を分ける。

## CIと公開の待ち方

1. PR、マージ後のmain、公開の各段階で、対象SHAとworkflow名から既存のrunを特定し、run IDを控える。実行中ならそのまま待つ。公開の開始前にも同じSHAの公開状況を確認し、二重に起動しない。
2. 待機は1つのコマンドに任せる。PowerShellでは `gh run watch $runId --compact --interval 60 --exit-status > $null` で途中の一覧を省き、終了時に `gh run view $runId --json headSha,conclusion,url` で結果を確認する。待機が途切れたら同じrunの状態を確認して再開する。別途一覧やログを繰り返し取得しない。
3. 成功時は必須チェックの結果とsummaryを確認する。失敗時は該当jobの `gh run view --job $jobId --log-failed` から、最初のエラーとテスト名の前後だけを読む。原因が分からないときに限り、関連するログやtraceに範囲を広げる。

| 状況 | 次の作業 |
| --- | --- |
| 文言の不一致や複数要素への一致など、修正が必要な失敗 | 同種の箇所をまとめて直し、対象テストを通してからpushする。新しいSHAのCIに任せる。 |
| WebKitの内部エラーなど、一時的な障害の疑い | 同じブラウザーで該当テストを切り分ける。一時的と判断した根拠を記録し、同じSHAのCIで `gh run rerun $runId --failed` を一度だけ使う。再発したら連続で再実行せず原因を調べる。 |
| 本番公開中の失敗 | CI用の再実行手順は使わない。既存workflowの公開状況、rollback、P9のcleanup、公開manifestを確認してから復旧する。 |

公開時はPRとマージ後のmainそれぞれの `Release / Readiness`、Rulesの照合、分類に応じた互換性確認、両ブラウザーのroot smoke、P9のcleanup、公開manifestと対象SHA・成果物の一致確認を省かない。

## Firebaseと本番P9

- 通常のReact/legacyテストはofflineまたはEmulatorのrun固有環境を使う。P9 `P9A93LMQ` は既存release workflowのproduction smokeに限る。
- Apps Script worker/フォーム作成・回答同期は、queue/worker/同期コードを変更したときだけ追加検証する。CI短縮やブラウザー接続確認を理由にフォーム作成・回答送信・production diagnoseを実行しない。
- 手動の実フォーム検証が必要な作業では、P9限定のmanifestで今回作成したform/job/triggerだけを追跡・停止・削除し、終端jobとin-flight writer停止を確認してからcleanupを検証する。共有queue/定期triggerは止めない。
- production smokeやリリースはユーザーが公開を求めた作業だけで実施する。実行時は既存 `React Production Release` を使い、P9 cleanupと公開manifest確認を完了条件にする。

## ブラウザー操作と作業記録

- Browser/Chromeは現在のセッションで利用できるBrowser系ツールだけを使う。既知のtab/URLを選択してDOMまたはアクセシビリティ状態を一度読み、stale handleなど根拠がある場合だけ一度再接続する。
- 接続確認のためのproduction diagnose、フォーム操作、再公開をしない。接続が解消しないときはその事実を記録して、コード検証など独立した作業を続ける。
- 工程記録は「工程、SHA/run、結果、次の作業」を短く一度更新する。計画・進捗文書を各小修正ごとに書き直さない。
