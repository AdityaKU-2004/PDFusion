import { Callout } from '@/components/Callout';
import { CodeBlock } from '@/components/CodeBlock';
import { DocLayout } from '@/components/DocLayout';
import { RELEASES_URL } from '@/data/navigation';

export function Installation() {
  return (
    <DocLayout>
      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Supported systems</h2>
        <p>
          PDFusion targets 64-bit (<code>x86_64</code> / <code>amd64</code>) Debian-based Linux distributions with WebKitGTK 4.1 available:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>Ubuntu 22.04 LTS and Ubuntu 24.04 LTS</li>
          <li>Debian 12 (Bookworm) and newer</li>
          <li>Pop!_OS, Linux Mint, and other Ubuntu 22.04+/24.04+ derivatives</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">1. Download the <code>.deb</code> package</h2>
        <p>
          Download the latest Linux Debian package from the official{' '}
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[var(--docs-accent)] underline"
          >
            GitHub Releases page
          </a>
          . Optionally download the matching <code>.deb.sha256</code> file published by CI to verify file integrity before installing:
        </p>
        <CodeBlock
          title="Verify checksum (optional)"
          code={`sha256sum -c PDFusion_1.0.0_amd64.deb.sha256`}
        />
        <p className="text-sm text-[var(--docs-text-muted)]">
          Replace <code>PDFusion_1.0.0_amd64.deb</code> with the exact filename you downloaded from GitHub Releases if a newer version is available.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">2. Install PDFusion</h2>
        <h3 className="text-base font-semibold text-[var(--docs-text)]">Option A: Terminal via <code>apt</code> (recommended)</h3>
        <p>
          Installing through <code>apt</code> automatically resolves required shared libraries (such as WebKitGTK 4.1) and recognizes the optional Ghostscript recommendation:
        </p>
        <CodeBlock
          code={`sudo apt install ./PDFusion_1.0.0_amd64.deb`}
        />

        <h3 className="text-base font-semibold text-[var(--docs-text)]">Option B: Terminal via <code>dpkg</code></h3>
        <CodeBlock
          code={`sudo dpkg -i PDFusion_1.0.0_amd64.deb
sudo apt-get install -f`}
        />

        <h3 className="text-base font-semibold text-[var(--docs-text)]">Option C: Graphical package installer</h3>
        <p>
          Double-click the downloaded <code>.deb</code> file in your file manager (or right-click and choose <em>Open With Software Install</em> / <em>GDebi</em>), then click <strong>Install</strong> and enter your password when prompted.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">3. Optional: Install Ghostscript</h2>
        <p>
          PDFusion does not bundle GPL Ghostscript binaries inside the <code>.deb</code>. All core tools (Merge, Split, Organize, Redact, Metadata/Sanitize, Native Flatten, Workspace, and Viewer) work without it. To enable OCR-free PDF compression and Ghostscript print-flattening:
        </p>
        <CodeBlock
          code={`sudo apt-get update && sudo apt-get install -y ghostscript
gs --version`}
        />
        <p className="text-sm text-[var(--docs-text-muted)]">
          Ghostscript version <code>9.50</code> or newer is recommended.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">4. Launch, update &amp; uninstall</h2>
        <p>
          Launch <strong>PDFusion</strong> from your desktop application menu (under <em>Office</em> or <em>Utility</em>), or from a terminal:
        </p>
        <CodeBlock code={`pdfusion`} />
        <p>To <strong>update</strong> to a newer release, download the newer <code>.deb</code> and run <code>sudo apt install ./&lt;new-package&gt;.deb</code> directly over the existing version.</p>
        <p>To <strong>uninstall</strong> cleanly:</p>
        <CodeBlock
          code={`# Remove application binary, desktop launcher, and icons
sudo apt remove pdfusion

# Or purge package-managed configuration files as well
sudo apt purge pdfusion`}
        />
      </section>

      <Callout variant="warning" title="Missing libwebkit2gtk-4.1 on older systems">
        PDFusion requires <code>libwebkit2gtk-4.1</code>, which is not available in Ubuntu 20.04 or Debian 11 default repositories. Upgrade to Ubuntu 22.04+/24.04+ or Debian 12+. See the Troubleshooting page for more dependency checks.
      </Callout>
    </DocLayout>
  );
}
