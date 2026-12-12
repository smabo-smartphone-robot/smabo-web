# smabo-web

*[English](./README_en.md) / 日本語*

> **smabo（スマボ）** は、手のひらサイズのスマホロボット（スマートフォンロボット）です。手持ちのスマホが顔とセンサーになり、工具なしでブロックのように組み立てられます。
> このリポジトリは smabo の操作・可視化用 web アプリ（React）です。使い方は [製作ガイド](https://smabo-smartphone-robot.github.io/guides/smabo-web/)、ほかのリポジトリは [smabo-smartphone-robot](https://github.com/smabo-smartphone-robot) を見てください。
>
> *smabo is a palm-sized smartphone robot: your phone becomes its face and sensors, and it snaps together without tools. This repository is the browser app for control and visualization (React). Guides: [smabo-smartphone-robot.github.io](https://smabo-smartphone-robot.github.io/)*

smabo ロボットの操作・可視化用 web フロントエンド。

スマホのアプリ **smabo-app** の中で動くサーバーに WebSocket クライアントとして接続し、
走行・サーボ操作・センサ可視化・画像処理の設定・ナビゲーション・動作計画を行います。
ESP32 とスマホの設定変更は、サーバーを通して各機器の REST へ送ります。
smabo-web は smabo-app に同梱されていて、スマホ（`http://smabo-app.local:9090/`）から開けます。

```mermaid
flowchart LR
  web["🖥️ smabo-web<br/>このリポジトリ"]
  app["📱 smabo-app<br/>サーバー :9090"]
  esp["🔌 smabo-esp32<br/>REST :80"]
  ros["🤖 smabo-ros（PC）<br/>rosbridge :9090"]
  web <-->|"WebSocket（走行・サーボ・顔・センサー・画像処理）"| app
  web -->|"設定 /devices/esp32/…（サーバー経由）"| app
  app -->|"REST /config /mode"| esp
  esp <-->|WebSocket| app
  app -.->|"カメラ映像（WebRTC）"| web
  ros <-->|"WebSocket（ext）"| app
  web <-->|"Navigation / Motion Plan タブ"| ros
  classDef here fill:#fde7c8,stroke:#d9822b,stroke-width:3px,color:#222
  class web here
```

**スタック:** React 18 / TypeScript / Vite 6

## セットアップ

```bash
npm install
```

## 起動

| コマンド | 用途 |
|----------|------|
| `npm run dev` | 開発サーバ（ホットリロード付き、デフォルト http://localhost:5173） |
| `npm run build` | 本番ビルド → `dist/` |
| `npm run preview` | ビルド結果をローカルで確認 |

### デプロイ

`npm run build` で生成された `dist/` を任意の静的ホスティングに置くだけです。

> **HTTP で配信してください。** smabo-web はサーバー（`ws://`）に直接つなぎます。HTTPS のページからは、
> ブラウザがこの接続を止めるため動きません（GitHub Pages などの HTTPS ホスティングも同じです）。
> ふだんは smabo-app が配る画面（`http://<スマホ>:9090/`）を使ってください。

```bash
# 手元で確認する場合
npm run preview
# または
python -m http.server --directory dist
```

## 接続

ヘッダーに接続先を入力します。smabo-app が配った画面では、スマホのアドレスが最初から入っています。

| 入力欄 | 接続先 | プロトコル |
|--------|--------|------------|
| smabo-app host:port | smabo-app のサーバー（PC で動かした smabo_hub でも同じ） | `ws://<host>/` |
| ESP32 host (REST) | smabo-esp32 | `http://<host>/config`, `/mode` |

- **smabo-app** 欄を入力して「Connect」（または Enter）→ WebSocket 接続
- **ESP32** 欄を入力して「Get Config」（または Enter）→ `GET /config` で設定を取得

送信トピックにはすべて `/web` prefix が自動付与されます（サーバーが剥がして再配信）。

Navigation / Motion Plan タブは、PC の rosbridge_suite（smabo-ros の Docker など）に roslib（`ws://<host>`）で別に接続します。
接続先はそのタブの「外部端末のアドレス」欄で、空のときは `smabo-ros.local:9090`（smabo-ros が mDNS で出す名前）、ポートを省くと `:9090` です。
接続の確認（ヘッダーの「接続の確認」）の「smabo-web ↔ 外部端末」でも、つながるかを確かめられます
（「Start SLAM」「Start Navigation」「Start Motion Plan」を押したときに自動で接続）。

## 画面

ブラウザのタブと分割表示のような画面です（`src/workspace/`）。

- 各パネルの上に、すべてのタブが並びます（狭いときは折り返します）。押したタブがそのパネルに出ます
- 各パネルの右上の分割ボタンで、右（新しい列）か下（同じ列）に新しいパネルを開きます（全部で最大 4 枚）。× でそのパネルを閉じます
- パネル右上の点々（グリップ）を別のパネルへドラッグすると、2 つのパネルの位置が入れ替わります
- パネルの間をドラッグすると幅・高さを変えられます
- 開いているパネル・タブ・大きさは localStorage に保存され、次に開いたときも同じ配置になります
- 画面の幅が 768 px 未満（スマホ）では、パネルは縦 1 列に並びます
- 接続の確認と「Devices」は、ヘッダーの「Connection」から開きます

| タブ | 役割 |
|------|------|
| Face | 表情の名前（`/expression`）・視線（`/look_at`）・発話（`/speech/say`）を送信。音声認識結果（`/speech/recognized`）を表示 |
| Sensors | IMU・GPS の表示、カメラ映像のプレビュー（WebRTC） |
| Drive | バーチャルジョイスティックで `/cmd_vel` を送信。速度上限スライダー・オドメトリ表示・Trail Map 付き |
| Servo | ESP32 config の `joints` から生成したサーボスライダーで `/servo/command` 送信。Home ボタンで init_angle へ一括復帰 |
| Vision | 画像処理設定（`/vision/config`：検出方法・色・ArUco・発話・behaviors）、検出結果の表示、カメラ映像のプレビュー |
| Navigation | rosbridge 接続、モードの開始・停止（Start Navigation）、地図作成の流れ（Start SLAM → 名前を付けて Save → 保存地図を選んで Use で AMCL ナビ。`/nav/command`・`/nav/state`）、3D 表示上のドラッグで `/initialpose`（2D Pose Estimate）と `navigate_to_pose` のゴール（Nav2 Goal）を送信、RViz 相当の表示（地図・コストマップ・経路・`/scan`・パーティクル・ロボット。Displays で表示を切り替え、3D/2D 切り替え） |
| Motion Plan | MoveIt の MotionPlanning パネル相当。rosbridge 接続、モードの開始・停止（Start Motion Plan）、計画グループ（`arm` / `gripper`）の選択、目標姿勢（関節スライダー・SRDF の登録姿勢・3D で先端をドラッグして IK）、計画パラメータ、Plan（`/plan_kinematic_path`）→ 軌道のアニメーション表示 → Execute（`/execute_trajectory`）、`/servo/command` への直接送信。ロボットは URDF・メッシュを rosbridge 経由で取得して three.js で描画 |
| Config | ESP32 config の表示・編集。Modes・Servo・Drive(DC)・Encoder・Lidar・Advanced（ピン/WiFi）を GUI で操作。Advanced はステージ制で一括 POST。REST / WebSocket の接続確認 |
| Log | サーバーから受信したメッセージの一覧・フィルタ・手動 JSON 送信 |

Sensors / Drive / Servo / Config の各パネルはドラッグで並べ替えができます（順序は localStorage に保存）。

## 接続と機器の設定

サーバーにはペアリングやパスワードはありません。同じ Wi-Fi にいるブラウザなら、どれでもつなげます。

ESP32 とスマホの設定は、サーバーの `/devices/esp32/…`・`/devices/app/…` を通ります（`src/ws/esp32.ts` の `setGateway`。`/server/info` の `relay: true` が目印）。`relay` のないサーバー（素の rosbridge）では、機器へ直接つなぎます。

## 操作権（1 つのタブだけが動かす）

サーバーにつないでいるとき、走行（Drive のジョイスティック）とアーム（Arm）を動かせるのは 1 つのタブだけです。最初に動かしたタブが操作権を取り、ほかのタブには「○○ is driving」と **Take over**（引き継ぐ）が出て、ジョイスティックとスライダーは止まります。STOP はどのタブからでも効きます。操作中のタブは **Release** で手放せます（閉じても手放します）。決まりはサーバー側（smabo-app の `packages/smabo_hub/lib/src/control.dart`）にあり、表示は `src/components/ControlBar.tsx`。操作権を持たないサーバー（素の rosbridge）では全タブが動かせます。

## ESP32 の Wi-Fi を Bluetooth で設定する

ESP32 が Wi-Fi につながらないとき、設定パネル（ESP32 の設定が読めないとき）とヘッダーの「Connection」の「ESP32 Wi-Fi setup over Bluetooth」から、SSID とパスワードを Bluetooth で送れます（Improv Wi-Fi、`src/ble/improv.ts`）。Web Bluetooth は Chrome / Edge で、ページを `https://` か `http://localhost` で開いたときだけ使えます。LAN のアドレス（`http://192.168.x.x:5173`）で開いた画面ではボタンが押せないので、ESP32 の近くの PC で `localhost` を開いてください。

## テスト

サーバーから届くメッセージの扱い（`src/store/serverHandlers.ts`）と、変換・設定のマージ（`src/store/convert.ts`）を Vitest で確かめます。

```bash
npm test
```

## バージョンと互換性

ほかの smabo リポジトリとは、同じ minor 番号（`0.2.x` など）どうしで組み合わせます。対応表は
[smabo-protocol の README](https://github.com/smabo-smartphone-robot/smabo-protocol#バージョンと互換性) にあります。
