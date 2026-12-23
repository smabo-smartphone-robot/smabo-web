# smabo-web

*English / [日本語](./README.md)*

<p align="center">
  <img src="docs/images/overview_en.webp" alt="The Face, Drive and Sensors tabs side by side" width="880"><br>
  <b>Drive smabo, change its face and watch its sensors from a browser</b>
</p>

> **smabo** is a palm-sized smartphone robot: your phone becomes its face and sensors, and it snaps together like blocks without tools.
> This repository is the browser app for control and visualization (React). How to use it: [build guide](https://smabo-smartphone-robot.github.io/en/guides/smabo-web/). Other repositories: [smabo-smartphone-robot](https://github.com/smabo-smartphone-robot).

The web front end for driving and visualizing the smabo robot.

It connects as a WebSocket client to the server that runs inside the phone app **smabo-app**,
and handles driving, servo control, sensor views and image processing settings.
Settings for smabo-mcu and the phone are sent through the server to each device's REST API.

**smabo-web is bundled in smabo-app and served from the phone.** To use it, you need neither this repository nor a
server on a PC ([Opening it](#opening-it)). Running it yourself is optional, for changing smabo-web for example
([Running it yourself](#running-it-yourself-optional)).

## What it looks like

| **Drive** | **Servo** |
|---|---|
| ![Drive](docs/images/drive.gif)<br/>Drive with the joystick | ![Servo](docs/images/servo.gif)<br/>Move the arm with sliders |
| **Face** | **LLM** |
| ![Face](docs/images/face.gif)<br/>Pick an expression, make it speak | ![LLM](docs/images/llm_en.gif)<br/>Ask in text; the robot moves and answers |

On the right is [smabo-sim](https://github.com/smabo-smartphone-robot/smabo-sim). The screens in the first three are in Japanese. The LLM's answers were prepared for the recording.

## Where it fits

```mermaid
flowchart LR
  web["🖥️ smabo-web<br/>this repository"]
  app["📱 smabo-app<br/>server :9090"]
  esp["🔌 smabo-mcu<br/>REST :80"]
  ext["🧩 outside programs<br/>(smabo-ros, for one)"]
  web <-->|"WebSocket (drive, servos, face, sensors, vision)"| app
  web -->|"settings /devices/smabo-mcu/… (through the server)"| app
  app -->|"REST /config /mode"| esp
  esp <-->|WebSocket| app
  app -.->|"camera (WebRTC)"| web
  ext <-->|"WebSocket"| app
  classDef here fill:#fde7c8,stroke:#d9822b,stroke-width:3px,color:#222
  class web here
```

**Stack:** React 18 / TypeScript / Vite 6

## Opening it

1. Start smabo-app on the phone
2. In a browser on a PC or phone on the same Wi-Fi, open `http://smabo-app.local:9090/`

If the name does not open, use the phone's IP address: `http://<phone>:9090/`.
What you get is the version of smabo-web bundled in smabo-app (named in smabo-app's `web.lock`).

## Connecting

On the page opened from the phone, the phone's address is already filled in. On a page you run yourself, enter where to connect in the header.

| Field | Connects to | Protocol |
|-------|-------------|----------|
| smabo-app host:port | smabo-app's server (or smabo_server run on a PC) | `ws://<host>/` |
| smabo-mcu host (REST) | smabo-mcu | `http://<host>/config`, `/mode` |

- Fill in **smabo-app** and press "Connect" (or Enter) → WebSocket connection
- Fill in **smabo-mcu** and press "Get Config" (or Enter) → reads the settings with `GET /config`

smabo-web connects to the server's address (`ws://<phone>:9090`) and subscribes to the topics it uses. It says it is a screen people drive from; of those, one drives at a time.

smabo-web is the screen for setting up and operating the smabo body (smabo-app and smabo-mcu), and connects only to smabo-app's server.
What is connected to smabo-app (smabo-mcu, smabo-ros on a PC and so on) shows under "Everyone connected" in the
connection check (the header's connection button): the server's list (name, version, address, when it connected, topics).
Outside programs' own screens are not smabo-web's business: smabo-ros serves its control screen (navigation and motion planning)
itself, opened in a browser at `http://<smabo-ros PC's address>:9091/` (see smabo-ros's README).

## Screen

The screen works like browser tabs with split panes (`src/workspace/`).

- All the tabs are listed above each panel (wrapping when narrow). The tab you press is shown in that panel
- The split buttons at the top right of each panel open a new panel to the right (a new column) or below (the same column), up to 4 panels in all. × closes the panel
- Drag the grip (dots) at the top right of a panel onto another panel to swap the two
- Drag the gap between panels to change their width and height
- The open panels, tabs and sizes are saved in localStorage, so the layout is the same next time
- When the screen is narrower than 768 px (a phone), the panels stack in one column
- The connection check and "Devices" open from "Connection" in the header
- The header shows the stop button (`/emergency_stop`; while stopped, "Emergency stop on" and a release button) and the batteries (by `/battery_state` location)

| Tab | What it does |
|-----|--------------|
| Face | Sends the expression name (`/robot_face/expression`), gaze (`/robot_face/look_at`) and speech (`/speech/say`). Shows speech recognition results (`/speech_to_text`) |
| Sensors | Shows the IMU, GPS, LiDAR and distance sensors, any sensor values (`/sensor_values`, the latest by sender and value name; a value that has not come for 10 seconds turns pale), and previews the camera (WebRTC) |
| Drive | Sends `/cmd_vel` from a virtual joystick. With a speed limit slider, odometry display and Trail Map. For a base that cannot turn on the spot (`min_turning_radius`), sends no turning while standing still |
| Servo | Sends `/joint_trajectory` from servo sliders built from `joints` in smabo-mcu config. The Home button returns all servos to init_angle. A joint moved by its speed (a 360° servo) turns with `/joint_command` while pressed |
| Vision | Image processing settings (`/vision/config`: detection method, color, ArUco, speech, behaviors), detection results, camera preview |
| LLM | Turns the LLM on and off, talks in text (`/llm/chat`) and shows the conversation (`/llm/response`) |
| Config | Shows and edits smabo-mcu config. Modes, Servo, Drive (DC), Encoder, Lidar and Advanced (pins/Wi-Fi) in a GUI. Advanced stages changes and POSTs them at once. Checks the REST / WebSocket connections |
| Log | Lists and filters messages received from the server; send JSON by hand. Also shows problems with parts (`/diagnostics`) |

The Sensors, Drive, Servo and Config panels can be reordered by dragging (the order is saved in localStorage).

## Connection and device settings

The server has no pairing or password: any browser on the same Wi-Fi can connect.

smabo-mcu and phone settings go through the server's `/devices/smabo-mcu/…` and `/devices/smabo-app/…` (`setGateway` in `src/ws/mcu.ts`).

The LLM's settings (kind, API key, conversation) are in the Config tab too. What the LLM and the apps that use the MCP server may do is chosen just above them, under "What the LLM and MCP may do" (the server's `/tools/config`). Where speech is recognized is chosen in the phone's settings, under "Voice" (the server's `/speech/config`).

![The LLM settings in the Config tab](docs/images/config_llm_en.webp)

## Control (only one tab drives)

While connected to the server, only one tab can drive (the Drive tab) and move the servos (the Servo tab). The first tab to move takes control; the other tabs show "○○ is driving" with **Take over**, and their joystick and sliders stop. STOP works from any tab. The driving tab can let go with **Release** (closing it also lets go). The rules live in the server (smabo-app's `packages/smabo_server/lib/src/control.dart`); the display is `src/components/ControlBar.tsx`.

## Setting smabo-mcu's Wi-Fi over Bluetooth

When smabo-mcu cannot join Wi-Fi, you can send the SSID and password over Bluetooth (Improv Wi-Fi, `src/ble/improv.ts`) from the settings panel (when smabo-mcu's settings cannot be read) or from "smabo-mcu Wi-Fi setup over Bluetooth" under "Connection" in the header. Web Bluetooth works only in Chrome / Edge, and only when the page is opened over `https://` or `http://localhost`. On a page opened by LAN address (`http://192.168.x.x:5173`) the button is disabled, so [run it yourself](#running-it-yourself-optional) on a PC near smabo-mcu and open `localhost`. The same goes for the page opened from the phone (`http://smabo-app.local:9090/`).

## Running it yourself (optional)

Not needed for normal use. It is for changing smabo-web, or for setting smabo-mcu's Wi-Fi over Bluetooth.

```bash
npm ci
npm run dev
```

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development server with hot reload (default http://localhost:5173) |
| `npm run build` | Production build → `dist/` |
| `npm run preview` | Check the build locally |
| `npm run lint` | Lint with ESLint (rules in `eslint.config.js`) |

This serves only the screen. To talk to the robot you still need smabo-app's server (or smabo_server run on a PC).

The `dist/` folder made by `npm run build` can also go on any static host.

> **Serve it over HTTP.** smabo-web connects directly to the server (`ws://`). On an HTTPS page the browser
> blocks this connection, so it does not work (this includes HTTPS hosts such as GitHub Pages).

## Tests

Vitest checks how messages from the server are handled (`src/store/serverHandlers.ts`) and the conversion and settings merging (`src/store/convert.ts`).

```bash
npm test
```

## Versions and compatibility

Combine smabo repositories that speak the same protocol number; their version numbers need not match. The rule is in
[smabo-protocol's README](https://github.com/smabo-smartphone-robot/smabo-protocol/blob/main/README_en.md#versions-and-compatibility).
