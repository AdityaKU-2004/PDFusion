<div align="center">

<img src="./docs/stickers/sticker-hero.svg" alt="PDFusion — Your Documents. Your Control." width="780" />

<br />
<br />

<img src="./docs/stickers/sticker-offline.svg" alt="100% Offline" width="175" />
<img src="./docs/stickers/sticker-rust-tauri.svg" alt="Tauri 2 + Rust Core" width="175" />
<img src="./docs/stickers/sticker-debian.svg" alt="Debian .deb Ready" width="175" />
<img src="./docs/stickers/sticker-redact.svg" alt="True Redaction" width="175" />
<img src="./docs/stickers/sticker-ghostscript.svg" alt="Ghostscript Optional" width="175" />
<img src="./docs/stickers/sticker-privacy.svg" alt="Zero Telemetry" width="175" />

</div>

<br />

**PDFusion** (`com.pdfusion.desktop`, `v1.0.0`) is an offline-first Linux desktop PDF toolkit built with **Tauri 2**, **Rust (`lopdf` 0.34)**, **React 19**, **TypeScript**, **Vite 8**, **Tailwind CSS 4**, **Zustand 5**, and **PDF.js (`pdfjs-dist`)**. Every PDF inspection, merge, split, page reorder, permanent redaction, flatten, metadata edit, sanitization, and compression runs strictly locally on your machine—with zero cloud uploads, zero accounts, and zero telemetry.

---

## Table of Contents

- [Core Features](#core-features)
- [Architecture & How It Works](#architecture--how-it-works)
  - [System Architecture (Static SVG)](#system-architecture-static-svg)
  - [End-to-End Processing Pipeline (Live SVG)](#end-to-end-processing-pipeline-live-svg)
  - [Permanent Redaction Flow (Live SVG)](#permanent-redaction-flow-live-svg)
- [Project Structure](#project-structure)
- [Available Scripts](#available-scripts)
- [Quick Start (Development)](#quick-start-development)
- [Step-by-Step: Creating the Ubuntu / Debian `.deb` Package](#step-by-step-creating-the-ubuntu--debian-deb-package)
  - [1. Install System Prerequisites](#1-install-system-prerequisites)
  - [2. Install Node.js & Rust Toolchains](#2-install-nodejs--rust-toolchains)
  - [3. Install Project Dependencies & Run Verification](#3-install-project-dependencies--run-verification)
  - [4. Build the Production `.deb` Package](#4-build-the-production-deb-package)
  - [5. Inspect & Checksum the Generated `.deb`](#5-inspect--checksum-the-generated-deb)
  - [6. Install, Launch, Upgrade & Uninstall](#6-install-launch-upgrade--uninstall)
  - [7. Optional Ghostscript Integration](#7-optional-ghostscript-integration)
- [Automated CI/CD `.deb` Builds (GitHub Actions)](#automated-cicd-deb-builds-github-actions)
- [Security & Offline Guarantees](#security--offline-guarantees)
- [Troubleshooting `.deb` Builds](#troubleshooting-deb-builds)

---

## Core Features

| Tool | Route | Capabilities |
| --- | --- | --- |
| **Dashboard & Recent Library** | `/` | Local PDF import (native dialog + drag-and-drop), recent file persistence, password handling, quick workflow launch |
| **Multi-Document Workspace** | `/workspace` | Open multiple PDFs side-by-side as thumbnails, drag-and-drop reorder, cross-document copy/move, zoom, crash-safe workspace recovery |
| **Document Viewer** | `/viewer` | PDF.js canvas rendering, page thumbnails, zoom controls, page navigation, metadata summary, session-only encrypted unlock |
| **Merge PDF** | `/merge` | Combine multiple PDFs, select/reorder individual pages, preview output structure, atomic export & `lopdf` validation |
| **Split & Extract PDF** | `/split` | Split by custom page ranges, every page, fixed intervals, or equal page groups with output validation |
| **Organize Pages** | `/organize` | Visual grid reorder, 90°/180°/270° rotation, page duplication, deletion, and undo/redo history |
| **Permanent Redactor** | `/redact` | Search-assisted & manual region selection, true PDF content stream removal (`lopdf` text + graphics scrubbing), clean object rebuild & verification |
| **OCR-Free Compressor** | `/compress` | Local Ghostscript integration (`Balanced`, `Maximum`, `Print-Ready`, `Lossless`, `Custom`) with live progress, cancellation, and fallback guidance |
| **Metadata & Security** | `/metadata` | Inspect/edit Info dictionary & XMP XML packets, inspect encryption/permissions/signatures/attachments, deep sanitize PDFs |
| **Flatten PDF** | `/flatten` | Bake AcroForm fields, markup annotations, and OCG layers into static page streams (native `lopdf` or Ghostscript print-flatten) |
| **Export Queue & History** | `/history` | Unified export manager, background queue, searchable/sortable local operation logs, CSV/JSON report export |
| **Settings & Diagnostics** | `/settings` | Light/Dark themes, default export directory, temp file retention/cleanup, thumbnail cache control, sanitized diagnostic export |
| **About & System Status** | `/about` | Application version, bundled engine details, and local Ghostscript runtime check |

---

## Architecture & How It Works

- **Frontend (`src/`)**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Zustand 5, React Router 7, `@dnd-kit`, Lucide React, Motion, `pdfjs-dist`.
- **Desktop Shell & PDF Engine (`src-tauri/`)**: Tauri 2, Rust (edition 2021), `lopdf` 0.34, `tauri-plugin-dialog`, `flate2`, `serde` / `serde_json`.
- **Optional System Engine**: System Ghostscript (`gs` >= 9.50) invoked directly without a shell using `-dSAFER`, `-f`, and runtime detection (`Recommends: ghostscript` in Debian control metadata).
- **Packaging**: Tauri Linux Bundler configured in `src-tauri/tauri.conf.json` (`Section: utils`, `Priority: optional`, `Category: Office`) with a custom desktop entry (`src-tauri/pdfusion.desktop.hbs`) and multi-resolution icons (`src-tauri/icons/`).

### System Architecture (Static SVG)

<div align="center">

<img src="./docs/diagrams/architecture.svg" alt="PDFusion System Architecture Diagram" width="900" />

</div>

### End-to-End Processing Pipeline (Live SVG)

Animated locally with pure CSS `@keyframes` and SVG `<animateMotion>` (zero JavaScript, works directly on GitHub and inside the offline desktop app):

<div align="center">

<img src="./docs/diagrams/workflow-live.svg" alt="PDFusion Live Processing Pipeline" width="900" />

</div>

### Permanent Redaction Flow (Live SVG)

<div align="center">

<img src="./docs/diagrams/redaction-live.svg" alt="PDFusion Permanent Redaction and Verification Flow" width="900" />

</div>

---

## Project Structure

```text
PDFusion/
├── .github/workflows/
│   └── build-linux.yml         # Automated Ubuntu 24.04 x86_64 CI & .deb release workflow
├── docs/
│   ├── diagrams/               # Static architecture SVG & live animated workflow/redaction SVGs
│   └── stickers/               # Custom die-cut SVG stickers & banners used in this README
├── public/                     # Static offline assets (theme-init.js & diagrams/)
├── src/                        # React 19 + TypeScript frontend
│   ├── components/             # Layout, shared controls, dialogs, PDF viewers
│   ├── hooks/                  # Reusable React hooks
│   ├── pages/                  # Route views (Dashboard, Workspace, Viewer, Merge, Split, Organize, Redact, Compress, Metadata, Flatten, History, Settings, About)
│   ├── routes/                 # Sidebar & navigation metadata
│   ├── services/               # Tauri IPC wrappers & frontend helpers
│   ├── store/ & stores/        # Zustand state stores + test suites
│   ├── types/                  # Shared TypeScript definitions
│   └── utils/                  # PDF coordinate, formatting, and validation helpers
├── src-tauri/                  # Tauri 2 + Rust native backend
│   ├── capabilities/
│   │   └── default.json        # Least-privilege window, event, and file dialog permissions
│   ├── icons/                  # 32x32, 64x64, 128x128, 128x128@2x, 256x256, 512x512, icon.png/svg
│   ├── src/
│   │   ├── commands/           # Tauri command handlers (app, document, file, merge, split, organize, redact, compress, metadata, flatten, workspace, phase9)
│   │   ├── models/             # Serde request/response structs
│   │   ├── services/           # Native Rust PDF, Ghostscript, sanitization, export, history & recovery services
│   │   └── utils/              # Path safety, validation, orphan-object detection & atomic file helpers
│   ├── Cargo.toml              # Rust dependencies (tauri 2, lopdf 0.34, flate2)
│   ├── pdfusion.desktop.hbs    # Custom Linux .desktop launcher template
│   └── tauri.conf.json         # App identity, strict CSP, and Linux .deb bundle config
├── package.json                # Scripts & Node dependencies
└── package-lock.json           # Reproducible npm lockfile (used with npm ci)
```

---

## Available Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `vite --port=3000 --host=0.0.0.0` | Start Vite frontend dev server (browser UI preview mode) |
| `npm run build` | `vite build` | Build production frontend into `dist/` |
| `npm run preview` | `vite preview` | Preview the built `dist/` bundle locally |
| `npm run tauri:dev` | `tauri dev` | Launch full native Tauri 2 desktop app in dev mode |
| `npm run tauri:build` | `tauri build` | Build production desktop app using configured targets (`deb`) |
| `npm run build:deb` | `tauri build --bundles deb` | Explicitly compile release binary & bundle the `.deb` package |
| `npm run typecheck` | `tsc --noEmit` | Run TypeScript type checking |
| `npm run lint` | `tsc --noEmit` | Run lint/type validation |
| `npm run test` | `tsx` test runners | Run frontend Zustand store & utility test suites |
| `npm run test:rust` | `cargo test --manifest-path src-tauri/Cargo.toml` | Run all Rust backend unit tests |
| `npm run clean` | `rm -rf dist server.js` | Remove compiled frontend artifacts |

---

## Quick Start (Development)

```bash
# 1. Clone the repository
git clone https://github.com/AdityaKU-2004/PDFusion.git
cd PDFusion

# 2. Install locked JavaScript dependencies
npm ci

# 3. Run the browser UI preview (frontend only)
npm run dev

# 4. Run the full native Tauri 2 desktop app (Linux desktop + Rust backend)
npm run tauri:dev
```

---

## Step-by-Step: Creating the Ubuntu / Debian `.deb` Package

<div align="center">

<img src="./docs/stickers/sticker-deb-banner.svg" alt="Build the Ubuntu / Debian .deb Package" width="780" />

</div>

<br />

PDFusion is pre-configured to produce **`PDFusion_1.0.0_amd64.deb`** (`x86_64` / `amd64`) for **Ubuntu 22.04 LTS**, **Ubuntu 24.04 LTS**, **Pop!\_OS**, **Linux Mint**, and **Debian 12+**.

### 1. Install System Prerequisites

Install WebKitGTK 4.1, GTK 3, `pkg-config`, SVG/icon tooling, and Debian packaging utilities:

```bash
sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  pkg-config \
  build-essential \
  curl \
  wget \
  file \
  libxdo-dev \
  libssl-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf \
  dpkg
```

> **Note:** `libwebkit2gtk-4.1-dev` requires Ubuntu 22.04+ or Debian 12+. If you are on an older distribution, build on an `ubuntu:24.04` container or use the included GitHub Actions workflow.

### 2. Install Node.js & Rust Toolchains

PDFusion builds cleanly with **Node.js 22 LTS** (v20+ supported) and **Rust `stable`**:

```bash
# Install Rust via rustup (if not already installed)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# Verify both toolchains
node -v       # v20+ / v22 LTS recommended
npm -v
rustc --version
cargo --version
```

### 3. Install Project Dependencies & Run Verification

Use `npm ci` so the installed packages match `package-lock.json` identically to CI:

```bash
npm ci

# TypeScript & lint verification
npm run typecheck
npm run lint

# Frontend Zustand store & Phase 9/10 utility tests
npm run test

# Rust backend compile check & unit tests
cargo check --manifest-path src-tauri/Cargo.toml
npm run test:rust
```

### 4. Build the Production `.deb` Package

Run the Debian packaging script from the repository root:

```bash
npm run build:deb
```

**Alternative build flags:**

```bash
# On low-RAM laptops / VMs (limits parallel rustc jobs to reduce peak memory)
CARGO_BUILD_JOBS=2 npm run build:deb

# With verbose build & bundler logs for debugging
npx tauri build --bundles deb --verbose
```

**What `npm run build:deb` performs automatically:**
1. Runs `npm run build` (`vite build`) to compile the offline React frontend into `dist/`.
2. Compiles `src-tauri` in `--release` mode to generate the native `pdfusion` binary.
3. Bundles icons from `src-tauri/icons/` (`32x32`, `64x64`, `128x128`, `128x128@2x`, `256x256`, `512x512`, `icon.png`).
4. Renders the desktop entry from `src-tauri/pdfusion.desktop.hbs` (`Categories=Office;Utility;`, `StartupWMClass=PDFusion`).
5. Writes the final Debian archive to:

```text
src-tauri/target/release/bundle/deb/PDFusion_1.0.0_amd64.deb
```

*(Note: Tauri may lowercase or keep casing depending on bundler version—always locate the generated file with `find src-tauri/target/release/bundle/deb -maxdepth 1 -name "*.deb"`.)*

### 5. Inspect & Checksum the Generated `.deb`

Verify the package control metadata (`Package: pdfusion`, `Version: 1.0.0`, `Architecture: amd64`, `Section: utils`, `Priority: optional`, `Recommends: ghostscript`), list every installed path, and generate a SHA-256 checksum:

```bash
DEB_FILE=$(find src-tauri/target/release/bundle/deb -maxdepth 1 -name "*.deb" | head -n 1)
echo "Built package: $DEB_FILE"

# Inspect Debian control fields and dependencies
dpkg-deb --info "$DEB_FILE"

# List every file that will be installed on the system
dpkg-deb --contents "$DEB_FILE"

# Generate and display a SHA-256 checksum file
sha256sum "$DEB_FILE" > "${DEB_FILE}.sha256"
cat "${DEB_FILE}.sha256"

# Optional: validate Debian packaging hygiene (if lintian is installed)
# sudo apt-get install -y lintian && lintian "$DEB_FILE"
```

Expected files inside the `.deb` archive:
- `/usr/bin/pdfusion` — Native Rust + Tauri 2 executable
- `/usr/share/applications/PDFusion.desktop` — Application menu launcher (`Office` & `Utility`)
- `/usr/share/icons/hicolor/*/apps/pdfusion.png` — Multi-resolution application icons

### 6. Install, Launch, Upgrade & Uninstall

**Install (recommended via `apt`):** resolves shared libraries and suggests optional `ghostscript` automatically:

```bash
DEB_FILE=$(find src-tauri/target/release/bundle/deb -maxdepth 1 -name "*.deb" | head -n 1)
sudo apt install "./$DEB_FILE"
```

**Alternative install via `dpkg`:**

```bash
DEB_FILE=$(find src-tauri/target/release/bundle/deb -maxdepth 1 -name "*.deb" | head -n 1)
sudo dpkg -i "$DEB_FILE"
sudo apt-get install -f
```

**Launch PDFusion:**
- Open **PDFusion** from your GNOME / KDE / XFCE application menu, **or**
- Run from a terminal:

```bash
pdfusion
```

**Upgrade to a newer `.deb`:** simply install the newer `.deb` over the existing one with `sudo apt install "./$DEB_FILE"`.

**Uninstall cleanly:**

```bash
# Remove application binary, launcher, and icons
sudo apt remove pdfusion

# Or purge package along with package-managed configuration files
sudo apt purge pdfusion
```

### 7. Optional Ghostscript Integration

PDFusion does **not** bundle GPL Ghostscript binaries inside the `.deb`. All core tools—Merge, Split, Organize, Permanent Redact, Metadata/Sanitize, Native Flatten, Viewer, and Workspace—work immediately with zero external binaries.

To enable **OCR-free PDF compression** and **Ghostscript print-flattening**:

```bash
sudo apt-get update && sudo apt-get install -y ghostscript
gs --version   # Recommended >= 9.50
```

When Ghostscript is not installed, PDFusion keeps every other workflow active and displays a clear Ubuntu install banner on the Compress screen.

---

## Automated CI/CD `.deb` Builds (GitHub Actions)

This repository includes [`.github/workflows/build-linux.yml`](./.github/workflows/build-linux.yml), which builds and verifies the `.deb` on **`ubuntu-24.04`** on every `push` to `main`, `pull_request` to `main`, manual `workflow_dispatch`, and version tag (`v*`):

1. Installs all Tauri WebKitGTK 4.1, GTK 3, `pkg-config`, and Debian build dependencies.
2. Sets up Node.js 22 LTS (with `package-lock.json` caching) and Rust `stable` (with Cargo target caching).
3. Runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, `cargo check --manifest-path src-tauri/Cargo.toml`, and `npm run test:rust`.
4. Builds the production `.deb` via `npm run build:deb`.
5. Verifies the artifact with `dpkg-deb --info`, `dpkg-deb --contents`, and writes a `.sha256` checksum.
6. Uploads **`pdfusion-linux-amd64-deb`** as a downloadable workflow artifact (containing both `.deb` and `.deb.sha256`).
7. Automatically publishes a **GitHub Release** with the `.deb` and checksum attached whenever you push a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## Security & Offline Guarantees

- **Strict Content Security Policy**: Defined in `src-tauri/tauri.conf.json` (`default-src 'self'`, `script-src 'self'`, no remote fonts, no inline scripts via `public/theme-init.js`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`).
- **Least-Privilege Capabilities**: `src-tauri/capabilities/default.json` grants only native open/save dialogs and core window/app/event IPC—no unrestricted filesystem or shell plugin access.
- **Hardened File & PDF Processing**: Null-byte rejection, canonical path distinctness checks preventing accidental source overwrites, atomic temp-file writes with post-write `lopdf` structural validation, and sanitized errors that never expose passwords or redacted text.
- **Safe Ghostscript Execution**: Executed directly with `-dSAFER` and `-f` without a shell wrapper.
- **Clean Shutdown**: Closing the window triggers active job cancellation flags and cleans up PDFusion scratch files.

---

## Troubleshooting `.deb` Builds

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Dependencies lock file is not found` in CI | Missing or untracked `package-lock.json` | Ensure `package-lock.json` is committed and synced with `package.json`, then use `npm ci` |
| `webkit2gtk-4.1` or `gtk+-3.0` not found | Building on Ubuntu < 22.04 or missing dev packages | Use Ubuntu 22.04+ / 24.04+ / Debian 12+ and re-run the full `apt-get install` block above |
| `pkg-config` / `librsvg` / `patchelf` build script error | Missing Linux native build tooling | Install `pkg-config librsvg2-dev patchelf libayatana-appindicator3-dev libxdo-dev libssl-dev` |
| Rust linker killed (`SIGKILL` / OOM) on low-RAM VM | Parallel release compilation exhausting memory | Run `CARGO_BUILD_JOBS=2 npm run build:deb` (or `CARGO_BUILD_JOBS=1`) |
| `tauri` command not found | Dependencies not installed or running outside repo root | Run `npm ci` from the repository root, then run `npm run build:deb` |
| `.deb` filename differs slightly from example | Bundler casing/version variations | Locate the output dynamically: `find src-tauri/target/release/bundle/deb -name "*.deb"` |
| Ghostscript compression disabled in app | `gs` binary absent or older than 9.50 | Install `sudo apt-get update && sudo apt-get install -y ghostscript` |
