<div align="center">

<img src="./docs/stickers/sticker-hero.svg" alt="PDFusion — Your Documents. Your Control." width="780" />

<br />
<br />

<img src="./docs/stickers/sticker-offline.svg" alt="100% Offline" width="175" />
<img src="./docs/stickers/sticker-rust-tauri.svg" alt="Tauri 2 + Rust Core" width="175" />
<img src="./docs/stickers/sticker-debian.svg" alt="Debian .deb Ready" width="175" />
<img src="./docs/stickers/sticker-redact.svg" alt="True Redaction" width="175" />
<img src="./docs/stickers/sticker-ghostscript.svg" alt="Ghostscript Optional" width="175" />

</div>

<br />

**PDFusion** (`com.pdfusion.desktop`, `v1.0.0`) is an offline-first Linux desktop PDF toolkit built with **Tauri 2**, **Rust (`lopdf`)**, **React 19**, **TypeScript**, **Tailwind CSS**, **Zustand**, and **PDF.js (`pdfjs-dist`)**. Every PDF inspection, edit, merge, split, redaction, flatten, sanitization, and compression runs strictly locally on your machine with zero cloud uploads, accounts, or telemetry.

---

## Table of Contents

- [Core Features](#core-features)
- [Architecture & Stack](#architecture--stack)
- [Quick Start (Development)](#quick-start-development)
- [Creating the Ubuntu / Debian `.deb` Package](#creating-the-ubuntu--debian-deb-package)
  - [1. Install System Prerequisites](#1-install-system-prerequisites)
  - [2. Install Project Dependencies & Run Verification](#2-install-project-dependencies--run-verification)
  - [3. Build the Production `.deb` Bundle](#3-build-the-production-deb-bundle)
  - [4. Inspect & Verify the Generated `.deb`](#4-inspect--verify-the-generated-deb)
  - [5. Install, Launch & Uninstall on Ubuntu / Debian](#5-install-launch--uninstall-on-ubuntu--debian)
  - [6. Optional Ghostscript Integration](#6-optional-ghostscript-integration)
- [Automated CI/CD `.deb` Builds (GitHub Actions)](#automated-cicd-deb-builds-github-actions)
- [Security & Offline Guarantees](#security--offline-guarantees)
- [Troubleshooting `.deb` Builds](#troubleshooting-deb-builds)

---

## Core Features

| Tool | Route | Capabilities |
| --- | --- | --- |
| **Dashboard & Recent Library** | `/` | Local PDF import (native dialog + drag-and-drop), recent file persistence, password handling, quick workflow launch |
| **Multi-Document Workspace** | `/workspace` | Open multiple PDFs side-by-side as crisp thumbnails, drag/drop reorder, cross-doc copy/move, zoom, crash-safe workspace recovery |
| **Document Viewer** | `/viewer` | PDF.js canvas rendering, page thumbnails, zoom controls, page navigation, metadata summary, session-only encrypted unlock |
| **Merge PDF** | `/merge` | Combine multiple PDFs, select/reorder individual pages, preview output structure, atomic export & verification |
| **Split & Extract PDF** | `/split` | Split by custom page ranges, every page, fixed intervals, or equal page groups with output validation |
| **Organize Pages** | `/organize` | Visual grid reorder, 90°/180°/270° rotation, page duplication, deletion, and full undo/redo history |
| **Permanent Redactor** | `/redact` | Search-assisted & manual region selection, true PDF content stream removal (`lopdf` text + graphics scrubbing), clean object rebuild |
| **OCR-Free Compressor** | `/compress` | Local Ghostscript integration (`Balanced`, `Maximum`, `Print-Ready`, `Lossless`, `Custom`) with live progress, cancellation, and fallback guidance |
| **Metadata & Security** | `/metadata` | Inspect/edit Info dictionary & XMP XML packets, inspect encryption/permissions/signatures/attachments, deep sanitize PDFs |
| **Flatten PDF** | `/flatten` | Bake AcroForm fields, markup annotations, and OCG layers into static page streams (native `lopdf` or Ghostscript print-flatten) |
| **Export Queue & History** | `/history` | Unified export manager, background queue, searchable/sortable local operation logs, CSV/JSON report export |
| **Settings & Diagnostics** | `/settings` | Light/Dark themes, default export directory, temp file retention/cleanup, thumbnail cache control, sanitized diagnostic export |

---

## Architecture & Stack

- **Frontend (`src/`)**: React 19, TypeScript, Vite 8, Tailwind CSS 4, Zustand 5, React Router 7, Lucide React, Motion, `pdfjs-dist`.
- **Desktop Shell & PDF Engine (`src-tauri/`)**: Tauri 2, Rust, `lopdf` 0.34, `tauri-plugin-dialog`, `flate2`.
- **Optional System Engine**: System Ghostscript (`gs` >= 9.50) invoked directly without a shell using `-dSAFER`, `-f`, and runtime detection (`Recommends: ghostscript` in Debian control metadata).
- **Packaging**: Tauri Linux Bundler configured in `src-tauri/tauri.conf.json` with custom `.desktop` entry (`src-tauri/pdfusion.desktop.hbs`) and multi-resolution icon set (`src-tauri/icons/`).

---

## Quick Start (Development)

```bash
# 1. Install JavaScript dependencies
npm install

# 2. Run the Vite frontend preview (browser UI preview mode)
npm run dev

# 3. Run the full native Tauri 2 desktop application in development mode
npm run tauri:dev
```

---

## Creating the Ubuntu / Debian `.deb` Package

PDFusion is configured to package cleanly as `PDFusion_1.0.0_amd64.deb` (`x86_64` / `amd64`) for Ubuntu 22.04+, Ubuntu 24.04+, Pop!\_OS, Linux Mint, and Debian-based distributions.

### 1. Install System Prerequisites

On Ubuntu or Debian (`x86_64`), install the required native WebKitGTK, GTK, SVG, and Debian packaging build libraries:

```bash
sudo apt-get update
sudo apt-get install -y \
  libwebkit2gtk-4.1-dev \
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

Ensure **Node.js (v20+ or v22 LTS)** and **Rust (`stable`)** are installed:

```bash
# Install Rust if not already present
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# Verify toolchains
node -v
npm -v
rustc --version
cargo --version
```

### 2. Install Project Dependencies & Run Verification

Before building the `.deb` archive, install npm packages and verify TypeScript types, unit tests, and Rust compilation:

```bash
npm install

# TypeScript & lint validation
npm run typecheck
npm run lint

# Frontend Zustand store & utility test suites
npm run test

# Rust backend compile & unit tests
cargo check --manifest-path src-tauri/Cargo.toml
npm run test:rust
```

### 3. Build the Production `.deb` Bundle

Run the dedicated Debian packaging script:

```bash
npm run build:deb
```

What `npm run build:deb` executes under the hood (`tauri build --bundles deb`):
1. Runs `npm run build` (`vite build`) to compile the optimized offline frontend into `dist/`.
2. Compiles `src-tauri` in `--release` mode (`pdfusion` binary).
3. Embeds `src-tauri/icons/{32x32,64x64,128x128,128x128@2x,256x256,512x512,icon}.png`.
4. Generates the launcher entry from `src-tauri/pdfusion.desktop.hbs`.
5. Produces the signed/structured Debian package under `src-tauri/target/release/bundle/deb/`.

**Expected output artifact:**

```text
src-tauri/target/release/bundle/deb/PDFusion_1.0.0_amd64.deb
```

### 4. Inspect & Verify the Generated `.deb`

Verify package metadata, Debian control fields (`Package: pdfusion`, `Version: 1.0.0`, `Architecture: amd64`, `Recommends: ghostscript`), installed file paths, and generate a SHA-256 checksum:

```bash
DEB_FILE=$(find src-tauri/target/release/bundle/deb -maxdepth 1 -name "*.deb" | head -n 1)

# Inspect package control metadata
dpkg-deb --info "$DEB_FILE"

# List all files inside the Debian archive (.desktop, binary, icons)
dpkg-deb --contents "$DEB_FILE"

# Generate SHA-256 verification checksum
sha256sum "$DEB_FILE" > "${DEB_FILE}.sha256"
cat "${DEB_FILE}.sha256"
```

Expected files inside the `.deb` archive include:
- `/usr/bin/pdfusion` — Native Rust + Tauri desktop executable
- `/usr/share/applications/PDFusion.desktop` — Application menu launcher (`Office` & `Utility`)
- `/usr/share/icons/hicolor/*/apps/pdfusion.png` — Multi-resolution application icons

### 5. Install, Launch & Uninstall on Ubuntu / Debian

Install using `apt` (recommended — resolves shared libraries and optional Ghostscript recommendations cleanly):

```bash
sudo apt install ./src-tauri/target/release/bundle/deb/PDFusion_1.0.0_amd64.deb
```

Or install directly via `dpkg`:

```bash
sudo dpkg -i src-tauri/target/release/bundle/deb/PDFusion_1.0.0_amd64.deb
sudo apt-get install -f
```

**Launch PDFusion:**
- Open **PDFusion** from your GNOME / KDE / XFCE Application Menu, **or**
- Launch from terminal:

```bash
pdfusion
```

**Uninstall cleanly:**

```bash
sudo apt remove pdfusion
# Or remove package including configuration files:
sudo apt purge pdfusion
```

### 6. Optional Ghostscript Integration

PDFusion does **not** bundle GPL Ghostscript binaries inside the `.deb`. All core PDF tools (Merge, Split, Organize, Redact, Metadata/Sanitize, Native Flatten, Viewer, Workspace) run out of the box with zero external binaries.

To enable Ghostscript compression and Ghostscript print-flattening:

```bash
sudo apt-get update && sudo apt-get install -y ghostscript
gs --version   # Recommended >= 9.50
```

If Ghostscript is missing, PDFusion displays an inline Ubuntu install instruction banner while keeping all other PDF workflows active.

---

## Automated CI/CD `.deb` Builds (GitHub Actions)

This repository includes `.github/workflows/build-linux.yml`, which automatically runs on `push` to `main`, `pull_request` to `main`, `workflow_dispatch`, and version tags (`v*`):

1. Installs Tauri WebKitGTK 4.1 + Debian build dependencies on `ubuntu-24.04`.
2. Runs `npm run typecheck`, `npm run lint`, `npm run test`, `cargo check`, and `npm run test:rust`.
3. Builds the production `.deb` via `npm run build:deb`.
4. Verifies `dpkg-deb --info`, `dpkg-deb --contents`, and generates a `.sha256` checksum.
5. Uploads `pdfusion-linux-amd64-deb` as a workflow artifact, and publishes a **GitHub Release** automatically when pushing a version tag:

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## Security & Offline Guarantees

- **Strict Content Security Policy**: Configured in `src-tauri/tauri.conf.json` (`default-src 'self'`, no remote fonts, no inline scripts via `public/theme-init.js`, `object-src 'none'`).
- **Least-Privilege Capabilities**: `src-tauri/capabilities/default.json` grants only native open/save dialogs and core window/event IPC — no unrestricted filesystem or shell plugin permissions.
- **Path & Input Hardening**: Null-byte rejection, canonical path distinctness checks preventing accidental source overwrites, atomic temp-file writes with post-write `lopdf` validation, and sanitized error messages that never log passwords or redacted text.
- **Clean Shutdown**: Window close triggers active job cancellation flags and purges stale PDFusion scratch files.

---

## Troubleshooting `.deb` Builds

| Symptom | Cause | Fix |
| --- | --- | --- |
| `webkit2gtk-4.1` not found | Building on an older Ubuntu (< 22.04) lacking WebKitGTK 4.1 | Use Ubuntu 22.04+ / 24.04+ or `.github/workflows/build-linux.yml` (`ubuntu-24.04`) |
| `failed to run custom build command for ...` / missing `librsvg` or `patchelf` | Missing Linux Tauri system library | Re-run the full `sudo apt-get install` prerequisite block above |
| Rust linker killed by OOM on low-RAM VM | Parallel release LTO/codegen exhausting memory | Run `CARGO_BUILD_JOBS=2 npm run build:deb` |
| Ghostscript compression disabled in app | `gs` binary absent or older than 9.50 | Install `sudo apt install -y ghostscript` |
