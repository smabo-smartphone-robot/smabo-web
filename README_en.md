# smabo-web

*English / [日本語](./README.md)*

> **smabo** is a palm-sized smartphone robot: your phone becomes its face and sensors, and it snaps together like blocks without tools.
> This repository is the browser app for control and visualization (React). How to use it: [build guide](https://smabo-smartphone-robot.github.io/en/guides/smabo-web/). Other repositories: [smabo-smartphone-robot](https://github.com/smabo-smartphone-robot).

The web front end for driving and visualizing the smabo robot.

It connects as a WebSocket client to the server that runs inside the phone app **smabo-app**,
and handles driving, servo control, sensor views, image processing settings, navigation and motion planning.
Settings for the ESP32 and the phone are sent through the server to each device's REST API.
smabo-web is bundled in smabo-app and opens from the phone (`http://smabo-app.local:9090/`).

```
smabo-web (this repository) ──►  smabo-app (server :9090)  ◄── smabo-esp32
                                          ▲
                                          └── programs outside the phone (ROS 2 on a PC, etc.; e.g. smabo-ros)
```

**Stack:** React 18 / TypeScript / Vite 6

## Setup

```bash
npm install
```

## Running

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development server with hot reload (default http://localhost:5173) |
| `npm run build` | Production build → `dist/` |
| `npm run preview` | Check the build locally |

### Deploying

Put the `dist/` folder made by `npm run build` on any static host.

> **Serve it over HTTP.** smabo-web connects directly to the server (`ws://`). On an HTTPS page the browser
> blocks this connection, so it does not work (this includes HTTPS hosts such as GitHub Pages).
> Normally, use the page smabo-app serves (`http://<phone>:9090/`).

```bash
# to check it locally
npm run preview
# or
python -m http.server --directory dist
```

## Connecting

Enter where to connect in the header. On the page smabo-app serves, the phone's address is already filled in.

| Field | Connects to | Protocol |
|-------|-------------|----------|
| smabo-app host:port | smabo-app's server (or smabo_hub run on a PC) | `ws://<host>/` |
| ESP32 host (REST) | smabo-esp32 | `http://<host>/config`, `/mode` |

- Fill in **smabo-app** and press "Connect" (or Enter) → WebSocket connection
- Fill in **ESP32** and press "Get Config" (or Enter) → reads the settings with `GET /config`

Every topic it sends gets the `/web` prefix automatically (the server strips it and re-broadcasts).

The Navigation and Motion Plan tabs make a separate roslib connection (`ws://<host>`) to rosbridge_suite on a PC (smabo-ros's Docker, for one).
Where is set by the "ROS host" field on those tabs; empty means the same host as the smabo-app field in the header
(it connects automatically when you press "Start SLAM", "Start Navigation" or "Start Motion Plan").

## Screen

The screen works like browser tabs with split panes (`src/workspace/`).

- All the tabs are listed above each panel (wrapping when narrow). The tab you press is shown in that panel
- The split buttons at the top right of each panel open a new panel to the right (a new column) or below (the same column), up to 4 panels in all. × closes the panel
- Drag the grip (dots) at the top right of a panel onto another panel to swap the two
- Drag the gap between panels to change their width and height
- The open panels, tabs and sizes are saved in localStorage, so the layout is the same next time
- When the screen is narrower than 768 px (a phone), the panels stack in one column
- The connection check and "Devices" open from "Connection" in the header

| Tab | What it does |
|-----|--------------|
| Face | Sends the expression name (`/expression`), gaze (`/look_at`) and speech (`/speech/say`). Shows speech recognition results (`/speech/recognized`) |
| Sensors | Shows the IMU and GPS, and previews the camera (WebRTC) |
| Drive | Sends `/cmd_vel` from a virtual joystick. With a speed limit slider, odometry display and Trail Map |
| Servo | Sends `/servo/command` from servo sliders built from `joints` in the ESP32 config. The Home button returns all servos to init_angle |
| Vision | Image processing settings (`/vision/config`: detection method, color, ArUco, speech, behaviors), detection results, camera preview |
| Navigation | rosbridge connection, starting and stopping the mode (Start Navigation), the mapping flow (Start SLAM → name it and Save → pick a saved map and Use it for AMCL navigation; `/nav/command`, `/nav/state`), dragging in the 3D view to send `/initialpose` (2D Pose Estimate) and `navigate_to_pose` goals (Nav2 Goal), RViz-like display (map, costmaps, path, `/scan`, particles, robot; toggle them in Displays; 3D/2D switch) |
| Motion Plan | Like MoveIt's MotionPlanning panel. rosbridge connection, starting and stopping the mode (Start Motion Plan), choosing the planning group (`arm` / `gripper`), the goal pose (joint sliders, poses registered in the SRDF, IK by dragging the tip in 3D), planning parameters, Plan (`/plan_kinematic_path`) → animated trajectory → Execute (`/execute_trajectory`), sending `/servo/command` directly. The robot is drawn with three.js from the URDF and meshes fetched over rosbridge |
| Config | Shows and edits the ESP32 config. Modes, Servo, Drive (DC), Encoder, Lidar and Advanced (pins/Wi-Fi) in a GUI. Advanced stages changes and POSTs them at once. Checks the REST / WebSocket connections |
| Log | Lists and filters messages received from the server; send JSON by hand |

The Sensors, Drive, Servo and Config panels can be reordered by dragging (the order is saved in localStorage).

## Connection and device settings

The server has no pairing or password: any browser on the same Wi-Fi can connect.

The ESP32 and phone settings go through the server's `/devices/esp32/…` and `/devices/app/…` (`setGateway` in `src/ws/esp32.ts`; `relay: true` in `/server/info` says the server does this). With a server that has no `relay` (a plain rosbridge), the web talks to the devices directly.

## Control (only one tab drives)

While connected to the server, only one tab can drive (the Drive joystick) and move the arm (Arm). The first tab to move takes control; the other tabs show "○○ is driving" with **Take over**, and their joystick and sliders stop. STOP works from any tab. The driving tab can let go with **Release** (closing it also lets go). The rules live in the server (smabo-app's `packages/smabo_hub/lib/src/control.dart`); the display is `src/components/ControlBar.tsx`. With a server that has no control (a plain rosbridge), every tab can drive.

## Setting the ESP32's Wi-Fi over Bluetooth

When the ESP32 cannot join Wi-Fi, you can send the SSID and password over Bluetooth (Improv Wi-Fi, `src/ble/improv.ts`) from the settings panel (when the ESP32's settings cannot be read) or from "ESP32 Wi-Fi setup over Bluetooth" under "Connection" in the header. Web Bluetooth works only in Chrome / Edge, and only when the page is opened over `https://` or `http://localhost`. On a page opened by LAN address (`http://192.168.x.x:5173`) the button is disabled, so open `localhost` on a PC near the ESP32.

## Tests

Vitest checks how messages from the server are handled (`src/store/serverHandlers.ts`) and the conversion and settings merging (`src/store/convert.ts`).

```bash
npm test
```

## Versions and compatibility

Combine smabo repositories with the same minor number (`0.2.x`, etc.). The table is in
[smabo-protocol's README](https://github.com/smabo-smartphone-robot/smabo-protocol/blob/main/README_en.md#versions-and-compatibility).
