# smabo-web

*English / [日本語](./README.md)*

> **smabo** is a palm-sized smartphone robot: your phone becomes its face and sensors, and it snaps together like blocks without tools.
> This repository is the browser app for control and visualization (React). How to use it: [build guide](https://smabo-smartphone-robot.github.io/en/guides/smabo-web/). Other repositories: [smabo-smartphone-robot](https://github.com/smabo-smartphone-robot).

The web front end for driving and visualizing the smabo robot.

It connects as a WebSocket client to the hub server **smabo-brain** (or its ROS 2 version, **smabo-brain-ros**),
and handles driving, servo control, sensor views, image processing settings, navigation and motion planning.
Settings for the ESP32 and the phone are sent through the brain to each device's REST API (with smabo-brain-ros, straight to the device).

```
smabo-app ──►  smabo-brain  ◄── smabo-web (this repository)
                   ▲
                   └──  smabo-esp32
                              ▲
                              └── smabo-web (REST: /config, /mode)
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

> **Serve it over HTTP.** smabo-web connects directly to the brain (`ws://`) and to the settings APIs of
> the ESP32 and the phone (`http://`). On an HTTPS page the browser blocks these connections, so it does not work
> (this includes HTTPS hosts such as GitHub Pages). Once the brain becomes the only entry point, the plan is
> to serve smabo-web from the brain so that it can use HTTPS.

```bash
# to check it locally
npm run preview
# or
python -m http.server --directory dist
```

## Connecting

Enter two addresses in the header.

| Field | Connects to | Protocol |
|-------|-------------|----------|
| Brain host:port | smabo-brain / smabo-brain-ros | `ws://<host>/` (same for both brains) |
| ESP32 host (REST) | smabo-esp32 | `http://<host>/config`, `/mode` |

- Fill in **Brain** and press "Connect" (or Enter) → WebSocket connection
- Fill in **ESP32** and press "Get Config" (or Enter) → reads the settings with `GET /config`

Every topic it sends gets the `/web` prefix automatically (the brain strips it and re-broadcasts).

The Navigation and Motion Plan tabs make a separate roslib connection (`ws://<host>`) to rosbridge_suite (smabo-brain-ros) on the same host as the Brain field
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
| Log | Lists and filters messages received from the brain; send JSON by hand |

The Sensors, Drive, Servo and Config panels can be reordered by dragging (the order is saved in localStorage).

## Pairing with the brain

smabo-brain only accepts paired browsers. The first time you connect, you see "Pair this browser with the brain". Enter one of these codes:

- **First browser**: the code in the brain's log (the line for the first browser's pairing code, e.g. `ABCD-EFGH`)
- **Later browsers**: the code shown by "Devices" → "Add Browser" in a browser that is already paired

The token is saved in the browser's localStorage per brain address and shown to the brain in the first frame of every connection (`src/ws/auth.ts`, `src/ws/brain.ts`). If the brain refuses it, the app goes back to the pairing screen instead of reconnecting over and over.

The "Devices" panel (`src/components/DevicesCard.tsx`, opened from "Connection" in the header) lists the paired browsers, phones and ESP32s, and lets you rename, remove and invite devices. A phone enters the code in smabo-app's settings; an ESP32 receives it automatically during Wi-Fi setup over Bluetooth. A device that is on the network but not yet paired can be sent the code directly by entering its address in the invite box.

With smabo-brain, the ESP32 and phone settings always go through the brain's `/devices/esp32/…` and `/devices/app/…`, whether or not pairing is on (`setGateway` in `src/ws/esp32.ts`; `relay: true` in `/brain/info` marks this). A brain started with `--pairing` also gets the token. Paired devices refuse requests from anything other than the brain. With smabo-brain-ros, the app still connects to the devices directly.

## Control (only one tab drives)

While connected to smabo-brain, only one tab can drive (the Drive joystick) and move the arm (Arm). The first tab to move takes control; the other tabs show "○○ is driving" with **Take over**, and their joystick and sliders stop. STOP works from any tab. The driving tab can let go with **Release** (closing it also lets go). The rules live in the brain (smabo-brain's `brain/control.py`); the display is `src/components/ControlBar.tsx`. With smabo-brain-ros or older brains, every tab can still drive.

## Setting the ESP32's Wi-Fi over Bluetooth

When the ESP32 cannot join Wi-Fi, you can send the SSID and password over Bluetooth (Improv Wi-Fi, `src/ble/improv.ts`) from the settings panel (when the ESP32's settings cannot be read) or from "ESP32 Wi-Fi setup over Bluetooth" under "Connection" in the header. Web Bluetooth works only in Chrome / Edge, and only when the page is opened over `https://` or `http://localhost`. On a page opened by LAN address (`http://192.168.x.x:5173`) the button is disabled, so open `localhost` on a PC near the ESP32.

## Tests

Vitest checks how messages from the brain are handled (`src/store/brainHandlers.ts`) and the conversion and settings merging (`src/store/convert.ts`).

```bash
npm test
```

## Versions and compatibility

Combine smabo repositories with the same minor number (`0.2.x`, etc.). The table is in
[smabo-brain's README](https://github.com/smabo-smartphone-robot/smabo-brain/blob/main/README_en.md#versions-and-compatibility).
