# smabo-web

*[English](./README.md) / 日本語*

<p align="center">
  <img src="docs/images/overview_ja.webp" alt="顔・走行・センサーのタブを並べた画面" width="880"><br>
  <b>ブラウザで、smabo を走らせ、表情を変え、センサーを見る</b>
</p>

> **smabo（スマボ）** は、手のひらサイズのスマホロボット（スマートフォンロボット）です。手持ちのスマホが顔とセンサーになり、工具なしでブロックのように組み立てられます。
> このリポジトリは smabo の操作・可視化用 web アプリ（React）です。使い方は [製作ガイド](https://smabo-smartphone-robot.github.io/ja/guides/smabo-web/)、ほかのリポジトリは [smabo-smartphone-robot](https://github.com/smabo-smartphone-robot) を見てください。
>
> *smabo is a palm-sized smartphone robot: your phone becomes its face and sensors, and it snaps together without tools. This repository is the browser app for control and visualization (React). Guides: [smabo-smartphone-robot.github.io](https://smabo-smartphone-robot.github.io/ja/)*

smabo ロボットの操作・可視化用 web フロントエンド。

スマホのアプリ **smabo-app** の中で動くサーバーに WebSocket クライアントとして接続し、
走行・サーボ操作・センサ可視化・画像処理の設定を行います。
マイコンとスマホの設定変更は、サーバーを通して各機器の REST へ送ります。

**smabo-web は smabo-app に同梱されていて、スマホから配信されます。** 使うだけなら、このリポジトリのダウンロードも、
PC でのサーバーの起動も要りません（[開き方](#開き方)）。手元で起動するのは、smabo-web を変更するときなどのオプションです
（[手元で起動する](#手元で起動するオプション)）。

## 動いている様子

| **走行** | **サーボ** |
|---|---|
| ![走行](docs/images/drive.gif)<br/>ジョイスティックで走らせる | ![サーボ](docs/images/servo.gif)<br/>スライダーでアームを動かす |
| **顔** | **LLM** |
| ![顔](docs/images/face.gif)<br/>表情を選ぶ、文章を話させる | ![LLM](docs/images/llm_ja.gif)<br/>文字で頼むと、ロボットが動いて答える |

右側は [smabo-sim](https://github.com/smabo-smartphone-robot/smabo-sim) です。LLM の返事は、撮影用に決めておいたものです。

## 全体の中での位置

```mermaid
flowchart LR
  web["🖥️ smabo-web<br/>このリポジトリ"]
  app["📱 smabo-app<br/>サーバー :9090"]
  esp["🔌 smabo-mcu<br/>REST :80"]
  ext["🧩 外部のプログラム<br/>（smabo-ros など）"]
  web <-->|"WebSocket（走行・サーボ・顔・センサー・画像処理）"| app
  web -->|"設定 /devices/smabo-mcu/…（サーバー経由）"| app
  app -->|"REST /config /mode"| esp
  esp <-->|WebSocket| app
  app -.->|"カメラ映像（WebRTC）"| web
  ext <-->|"WebSocket"| app
  classDef here fill:#fde7c8,stroke:#d9822b,stroke-width:3px,color:#222
  class web here
```

**スタック:** React 18 / TypeScript / Vite 6

## 開き方

1. スマホで smabo-app を起動します
2. 同じ Wi-Fi につないだ PC やスマホのブラウザで `http://smabo-app.local:9090/` を開きます

名前で開けないときは、スマホの IP アドレスで `http://<スマホ>:9090/` を開いてください。
配信されるのは、smabo-app に同梱された版の smabo-web です（版は smabo-app の `web.lock` にあります）。

## 接続

スマホから開いた画面では、スマホのアドレスが最初から入っています。手元で起動した画面では、ヘッダーに接続先を入力します。

| 入力欄 | 接続先 | プロトコル |
|--------|--------|------------|
| smabo-app host:port | smabo-app のサーバー（PC で動かした smabo_server でも同じ） | `ws://<host>/` |
| smabo-mcu host (REST) | smabo-mcu | `http://<host>/config`, `/mode` |

- **smabo-app** 欄を入力して「Connect」（または Enter）→ WebSocket 接続
- **マイコン** 欄を入力して「Get Config」（または Enter）→ `GET /config` で設定を取得

smabo-web は、サーバーのアドレス（`ws://<スマホ>:9090`）につなぎ、使うトピックを申し込みます。ロボットを操縦する画面だと名乗り、同時に操縦できるのは 1 つの画面だけです。

smabo-web は smabo 本体（smabo-app と smabo-mcu）の設定と操作の画面で、smabo-app のサーバーにだけつなぎます。
smabo-app に何（マイコン、PC の smabo-ros など）がつながっているかは、接続の確認（ヘッダーの「接続の確認」）の
「つながっているもの」で確かめられます。サーバーが知らせる一覧（名前・バージョン・アドレス・つながった時刻・トピック）を表示します。
ほかのプログラムの画面は扱いません。smabo-ros の操作画面（ナビゲーション・動作計画）は、smabo-ros が自分で配り、
ブラウザで `http://<smabo-ros の PC のアドレス>:9091/` を開いて使います（smabo-ros の README）。

## 画面

ブラウザのタブと分割表示のような画面です（`src/workspace/`）。

- 各パネルの上に、すべてのタブが並びます（狭いときは折り返します）。押したタブがそのパネルに出ます
- 各パネルの右上の分割ボタンで、右（新しい列）か下（同じ列）に新しいパネルを開きます（全部で最大 4 枚）。× でそのパネルを閉じます
- パネル右上の点々（グリップ）を別のパネルへドラッグすると、2 つのパネルの位置が入れ替わります
- パネルの間をドラッグすると幅・高さを変えられます
- 開いているパネル・タブ・大きさは localStorage に保存され、次に開いたときも同じ配置になります
- 画面の幅が 768 px 未満（スマホ）では、パネルは縦 1 列に並びます
- 接続の確認と「Devices」は、ヘッダーの「Connection」から開きます
- ヘッダーには、停止のボタン（`/emergency_stop`。止めている間は「停止中」と解除のボタン）と、電池（`/battery_state` の場所ごと）が出ます

| タブ | 役割 |
|------|------|
| Face | 表情の名前（`/robot_face/expression`）・視線（`/robot_face/look_at`）・発話（`/speech/say`）を送信。音声認識結果（`/speech_to_text`）を表示 |
| Sensors | IMU・GPS・LiDAR・距離センサーの表示、任意のセンサーの値（`/sensor_values`。送り元と値の名前ごとに最新。10 秒来ない値は薄く出る）、カメラ映像のプレビュー（WebRTC） |
| Drive | バーチャルジョイスティックで `/cmd_vel` を送信。速度上限スライダー・オドメトリ表示・Trail Map 付き。その場で回れない台車（`min_turning_radius`）では、止まったままの回転を送らない |
| Servo | マイコン config の `joints` から生成したサーボスライダーで `/joint_trajectory` 送信。Home ボタンで init_angle へ一括復帰。速さで動かす関節（360° サーボ）は、押している間 `/joint_command` で回す |
| Vision | 画像処理設定（`/vision/config`：検出方法・色・ArUco・発話・behaviors）、検出結果の表示、カメラ映像のプレビュー |
| LLM | LLM のオン・オフ、文字での会話（`/llm/chat`）、会話の表示（`/llm/response`） |
| Config | マイコン config の表示・編集。Modes・Servo・Drive(DC)・Encoder・Lidar・Advanced（ピン/WiFi）を GUI で操作。Advanced はステージ制で一括 POST。REST / WebSocket の接続確認 |
| Log | サーバーから受信したメッセージの一覧・フィルタ・手動 JSON 送信。部品の問題（`/diagnostics`）も出す |

Sensors / Drive / Servo / Config の各パネルはドラッグで並べ替えができます（順序は localStorage に保存）。

## 接続と機器の設定

サーバーにはペアリングやパスワードはありません。同じ Wi-Fi にいるブラウザなら、どれでもつなげます。

マイコンとスマホの設定は、サーバーの `/devices/smabo-mcu/…`・`/devices/smabo-app/…` を通ります（`src/ws/mcu.ts` の `setGateway`）。

LLM の設定（種類・API キー・会話）も「設定」タブにあります。LLM と MCP サーバーを使うアプリに許可することは、その上の「LLM・MCP に許可すること」で選びます（サーバーの `/tools/config`）。音声認識をする場所は、スマホの設定の「音声」で選びます（サーバーの `/speech/config`）。

![「設定」タブの LLM の設定](docs/images/config_llm_ja.webp)

## 操作権（1 つのタブだけが動かす）

サーバーにつないでいるとき、走行（「走行」タブ）とサーボ（「サーボ」タブ）を動かせるのは 1 つのタブだけです。最初に動かしたタブが操作権を取り、ほかのタブには「○○が操作中です」と **操作を引き継ぐ** が出て、ジョイスティックとスライダーは止まります。STOP はどのタブからでも効きます。操作中のタブは **操作をやめる** で手放せます（閉じても手放します）。決まりはサーバー側（smabo-app の `packages/smabo_server/lib/src/control.dart`）にあり、表示は `src/components/ControlBar.tsx`。

## マイコンの Wi-Fi を Bluetooth で設定する

マイコンが Wi-Fi につながらないとき、設定パネル（マイコンの設定が読めないとき）とヘッダーの「Connection」の「マイコン Wi-Fi setup over Bluetooth」から、SSID とパスワードを Bluetooth で送れます（Improv Wi-Fi、`src/ble/improv.ts`）。Web Bluetooth は Chrome / Edge で、ページを `https://` か `http://localhost` で開いたときだけ使えます。LAN のアドレス（`http://192.168.x.x:5173`）で開いた画面ではボタンが押せないので、マイコンの近くの PC で[手元で起動](#手元で起動するオプション)して、`localhost` を開いてください。スマホから開いた画面（`http://smabo-app.local:9090/`）も同じです。

## 手元で起動する（オプション）

ふだんは要りません。smabo-web を変更するときや、マイコンの Wi-Fi を Bluetooth で設定するときに使います。

```bash
npm ci
npm run dev
```

| コマンド | 用途 |
|----------|------|
| `npm run dev` | 開発サーバ（ホットリロード付き、デフォルト http://localhost:5173） |
| `npm run build` | 本番ビルド → `dist/` |
| `npm run preview` | ビルド結果をローカルで確認 |
| `npm run lint` | ESLint で書き方を検査（決まりは `eslint.config.js`） |

配信するのは画面だけです。ロボットとのやり取りには、この場合も smabo-app のサーバー（または PC で動かした smabo_server）が要ります。

`npm run build` で生成された `dist/` は、任意の静的ホスティングにも置けます。

> **HTTP で配信してください。** smabo-web はサーバー（`ws://`）に直接つなぎます。HTTPS のページからは、
> ブラウザがこの接続を止めるため動きません（GitHub Pages などの HTTPS ホスティングも同じです）。

## テスト

サーバーから届くメッセージの扱い（`src/store/serverHandlers.ts`）と、変換・設定のマージ（`src/store/convert.ts`）を Vitest で確かめます。

```bash
npm test
```

## バージョンと互換性

ほかの smabo リポジトリとは、プロトコル番号が同じものどうしで組み合わせます。版の番号がそろっている必要はありません。決まりは
[smabo-protocol の README](https://github.com/smabo-smartphone-robot/smabo-protocol/blob/main/README.ja.md#バージョンと互換性) にあります。
