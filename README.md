# ChronoTask — Cross-Platform Desktop Task & Timer Manager

> **Rename note:** *"ChronoTask"* is the current working name. Pick your favorite name (e.g., **DayPulse**, **TempoDay**, **CueDay**, **DayChime**, **TickFlow**) and regenerate icons with `cargo tauri icon <your-icon.png> -o src-tauri/icons`.

A fast, offline-first desktop task, whole-day to-do, and timer manager built with **Tauri v2**, **React 19 + TypeScript**, **Tailwind CSS v4**, and **bundled local SQLite**. Runs natively on **Linux**, **Windows**, and **macOS**.

---

## Key Features

- **Whole-Day To-Do Planner (`Daily To-Do`)**
  - Plan your whole day with **From / To start & end times**, auto-calculated duration, categories, priority, and notes.
  - Chronological timeline with **Happening Now**, **Past Slot**, and **Overlap** conflict warnings.
  - Preview and check off your schedule right from the Home (**Tasks & Days**) page, or launch a live countdown timer from any to-do block.
- **Task Creation with Hours & Minutes Timing**
  - Set duration with Hours (`0–72`) & Minutes (`0–59`), quick preset chips (`15m`–`3h`), and live finish / pre-warning time previews.
  - Optional **auto-start timer on create**.
- **10-Minute Pre-Completion Warning & Completion Alarm**
  - Dedicated background Rust timer engine ticks every second even when minimized to the system tray.
  - Triggers a warning alert **10 minutes before completion** (configurable per task) and a completion alarm at `00:00:00` with **Mark as Completed**, **Snooze +5m**, **Extend +10m**, and **Silence & Dismiss**.
- **Rings Even If System Notifications Are Off**
  - Dual-layer audio: native OS audio via `rodio` (ALSA / WASAPI / CoreAudio) + in-app Web Audio synthesizer (5 ringtones, volume control, optional repeat-until-dismissed).
- **Live Running Timer Everywhere**
  - System tray hover tooltip lists all running tasks and remaining time.
  - Menu bar title displays live countdown on macOS and supported Linux trays.
  - Tray right-click menu supports **Pause Active Timer**, **Mark Active Completed**, and **Silence Alarm**.
  - Window/taskbar title shows `HH:MM:SS · <Task Name> — ChronoTask`.
  - Compact floating mini-pill reveals task name & quick controls on hover across secondary tabs.
- **Day-Wise Local SQLite Storage**
  - Bundled SQLite (`WAL` mode) with day-wise indexes and materialized `daily_stats` rollups for fast **Daily, Weekly, and Monthly** Recharts reports and CSV/JSON export.

---

## Prerequisites & Dependencies

### Common Requirements (All Platforms)
| Tool | Minimum Version | Install |
| --- | --- | --- |
| **Node.js** | 20+ (LTS recommended) | https://nodejs.org or `nvm` |
| **pnpm** | 9+ (or `npm`) | `npm install -g pnpm` |
| **Rust & Cargo** | Stable (`rustup`) | https://rustup.rs |
| **Tauri CLI** | v2 | `cargo install tauri-cli --locked` (or use `pnpm tauri`) |

### Linux System Dependencies

**Ubuntu / Debian / Linux Mint / Pop!_OS:**
```bash
sudo apt update && sudo apt install -y \
  build-essential \
  curl \
  wget \
  file \
  pkg-config \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  libsoup-3.0-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libssl-dev \
  libasound2-dev \
  libxdo-dev \
  libsqlite3-dev
```

> **Note:** `libasound2-dev` is required for native alarm audio (`rodio`), and `libayatana-appindicator3-dev` is required for the system tray icon. On GNOME/Ubuntu, install the **AppIndicator and KStatusNotifierItem Support** extension if the tray icon is hidden.

**Fedora:**
```bash
sudo dnf install -y \
  @development-tools \
  curl \
  wget \
  file \
  pkgconf-pkg-config \
  webkit2gtk4.1-devel \
  gtk3-devel \
  libsoup3-devel \
  libappindicator-gtk3-devel \
  librsvg2-devel \
  openssl-devel \
  alsa-lib-devel \
  libxdo-devel
```

**Arch Linux / Manjaro:**
```bash
sudo pacman -S --needed \
  base-devel \
  curl \
  wget \
  file \
  pkgconf \
  webkit2gtk-4.1 \
  gtk3 \
  libsoup3 \
  libappindicator-gtk3 \
  librsvg \
  openssl \
  alsa-lib \
  xdotool
```

### Windows Dependencies (Windows 10 / 11)
1. **Microsoft C++ Build Tools** (Visual Studio Build Tools with *"Desktop development with C++"* workload): https://visualstudio.microsoft.com/visual-cpp-build-tools/
2. **WebView2 Runtime** (pre-installed on Windows 11 & most Windows 10 systems): https://developer.microsoft.com/en-us/microsoft-edge/webview2/
3. **Rust (`x86_64-pc-windows-msvc`)** via `rustup-init.exe`
4. **Node.js LTS** & **pnpm**

### macOS Dependencies (macOS 12+)
```bash
# Install Xcode Command Line Tools
xcode-select --install

# Install Rust
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh

# Install Node.js & pnpm (via Homebrew)
brew install node pnpm
```

---

## Development Setup

```bash
# 1. Enter project directory
cd desktop-task

# 2. Install frontend dependencies
pnpm install

# 3. Verify TypeScript + frontend build
npx tsc --noEmit && npx vite build

# 4. Run Rust backend unit tests
cd src-tauri && cargo test --lib && cd ..

# 5. Launch desktop app in dev mode (hot reload)
cargo tauri dev
# or: pnpm tauri dev
```

---

## Building Production Installers

Run from the project root on the **target OS** (Tauri builds native installers for the current operating system):

```bash
cargo tauri build
# or: pnpm tauri build
```

### Generated Installer Locations

| Platform | Target / Format | Output Path (inside `src-tauri/target/release/bundle/`) |
| --- | --- | --- |
| **Linux (Debian/Ubuntu)** | `.deb` | `deb/ChronoTask_1.0.0_amd64.deb` |
| **Linux (Universal)** | `.AppImage` | `appimage/ChronoTask_1.0.0_amd64.AppImage` |
| **Linux (Fedora/RHEL)** | `.rpm` | `rpm/ChronoTask-1.0.0-1.x86_64.rpm` |
| **Windows** | `.msi` | `msi/ChronoTask_1.0.0_x64_en-US.msi` |
| **Windows** | `.exe` (NSIS) | `nsis/ChronoTask_1.0.0_x64-setup.exe` |
| **macOS** | `.dmg` | `dmg/ChronoTask_1.0.0_aarch64.dmg` (or `x64`) |
| **macOS** | `.app` | `macos/ChronoTask.app` |

> **Tip:** To build only one bundle format, pass `--bundles deb`, `--bundles appimage`, `--bundles msi`, `--bundles nsis`, or `--bundles dmg` to `cargo tauri build`.

### Installing the Built App

**Linux (`.deb`):**
```bash
sudo dpkg -i src-tauri/target/release/bundle/deb/*.deb
# If any runtime dependency is missing:
sudo apt --fix-broken install -y
```

**Linux (`.AppImage`):**
```bash
chmod +x src-tauri/target/release/bundle/appimage/*.AppImage
./src-tauri/target/release/bundle/appimage/*.AppImage
```

**Linux (`.rpm`):**
```bash
sudo dnf install src-tauri/target/release/bundle/rpm/*.rpm
```

**Windows:**
- Double-click the generated `ChronoTask_1.0.0_x64-setup.exe` (NSIS) or `ChronoTask_1.0.0_x64_en-US.msi` and follow the installer wizard.

**macOS:**
- Open the `.dmg` file and drag **ChronoTask** into your **Applications** folder. (For unsigned local builds, right-click → **Open** the first time.)

### Cross-Platform Cloud Builds (Optional)
Because Tauri compiles natively per OS, use **GitHub Actions** (`tauri-apps/tauri-action`) with a matrix of `ubuntu-latest`, `windows-latest`, and `macos-latest` to generate Linux, Windows, and macOS installers automatically on every release tag.

---

## App Icons for All Platforms

All platform icons live in `src-tauri/icons/` and are pre-generated for Linux, Windows, macOS, iOS, and Android:
- **Linux / Generic:** `32x32.png`, `64x64.png`, `128x128.png`, `128x128@2x.png`, `icon.png`
- **Windows:** `icon.ico` + `Square*Logo.png` + `StoreLogo.png`
- **macOS:** `icon.icns`

To replace the icon across **every platform at once**, supply a crisp `1024×1024` (or `512×512`) PNG and run:
```bash
cargo tauri icon path/to/new-icon.png -o src-tauri/icons
```

---

## Local Database Locations

All tasks, daily to-dos, timer sessions, alerts, and reports are stored offline in one local SQLite file:

| OS | Database Path |
| --- | --- |
| **Linux** | `~/.local/share/com.chronotask.desktop/chronotask.db` |
| **Windows** | `%APPDATA%\com.chronotask.desktop\chronotask.db` |
| **macOS** | `~/Library/Application Support/com.chronotask.desktop/chronotask.db` |

You can view the exact path, optimize (`VACUUM`), or export a full JSON backup directly from **Settings → Local Day-Wise SQLite Storage**.

---

## Troubleshooting

- **Generic gray gear icon on Ubuntu/GNOME Wayland dock during `cargo tauri dev`:** Wayland ignores embedded window icons unless a matching `.desktop` file exists. Production `.deb`/`.rpm` installs create this automatically. For dev mode, copy `src-tauri/icons/icon.png` to `~/.local/share/icons/hicolor/512x512/apps/chronotask.png` and add `~/.local/share/applications/chronotask.desktop` with `Icon=chronotask` and `StartupWMClass=chronotask`.
- **Tray icon not visible on Ubuntu / GNOME:** Install `gnome-shell-extension-appindicator` and enable **AppIndicator and KStatusNotifierItem Support**, then log out/in.
- **No sound on Linux headless/minimal setups:** Ensure ALSA/PulseAudio/PipeWire is running and `libasound2` is installed. Note that the in-app Web Audio alarm also rings inside the app window even when OS notifications are muted.
- **Build fails with missing `webkit2gtk-4.1`:** Install `libwebkit2gtk-4.1-dev` (Ubuntu 24.04+/Debian 12+). Do not use `webkit2gtk-4.0`.
- **Slow first Rust compile:** The first build compiles `rusqlite` (bundled SQLite), `tauri`, and `rodio` (~1–2 min). Subsequent rebuilds are incremental (~1–3 sec).
