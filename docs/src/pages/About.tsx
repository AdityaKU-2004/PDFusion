import { Callout } from '@/components/Callout';
import { CodeBlock } from '@/components/CodeBlock';
import { DocLayout } from '@/components/DocLayout';
import { APP_IDENTIFIER, APP_VERSION, ISSUES_URL, REPO_URL } from '@/data/navigation';

export function About() {
  return (
    <DocLayout>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Project overview</h2>
        <p>
          <strong>PDFusion</strong> (<code>{APP_IDENTIFIER}</code>, <code>v{APP_VERSION}</code>) is an open-source, offline-first Linux desktop PDF toolkit built with React 19, TypeScript, Vite 8, Tailwind CSS 4, Zustand 5, PDF.js, Tauri 2, and Rust (<code>lopdf</code> 0.34).
        </p>
        <p>
          Source code, issue tracking, and releases live on{' '}
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[var(--docs-accent)] underline"
          >
            GitHub ({REPO_URL.replace('https://github.com/', '')})
          </a>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Local development setup</h2>
        <p>For browser-only frontend UI development:</p>
        <CodeBlock
          code={`git clone ${REPO_URL}.git
cd PDFusion
npm install
npm run dev`}
        />

        <p>For full native Tauri 2 desktop development and Debian packaging on Ubuntu/Debian (<code>x86_64</code>), install the system dependencies used in CI:</p>
        <CodeBlock
          code={`sudo apt-get update
sudo apt-get install -y \\
  libwebkit2gtk-4.1-dev \\
  libgtk-3-dev \\
  pkg-config \\
  build-essential \\
  curl wget file \\
  libxdo-dev \\
  libssl-dev \\
  libayatana-appindicator3-dev \\
  librsvg2-dev \\
  patchelf dpkg

# Install Rust (stable) if not already present
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
source "$HOME/.cargo/env"

# Run native Tauri dev window
npm run tauri:dev

# Verification & Linux .deb packaging
npm run typecheck
npm run test
cargo check --manifest-path src-tauri/Cargo.toml
npm run test:rust
npm run build:deb`}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Contributing, bug reports &amp; feature requests</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Bug reports &amp; feature requests</strong> — Open an issue at <a href={ISSUES_URL} target="_blank" rel="noreferrer" className="text-[var(--docs-accent)] underline">GitHub Issues</a> with clear reproduction steps and environment details (Ubuntu/Debian version, Ghostscript version). Do not share confidential documents or passwords.</li>
          <li><strong>Pull requests</strong> — Keep changes focused, preserve offline-only behavior and source-file safety, and run both frontend and Rust checks before submitting.</li>
        </ul>
      </section>

      <Callout variant="info" title="License note">
        The repository currently declares <code>SPDX-License-Identifier: Apache-2.0</code> in <code>src/App.tsx</code>, though a standalone root <code>LICENSE</code> file is not yet present in the repository. Check the repository for any license updates before redistributing forks.
      </Callout>
    </DocLayout>
  );
}
