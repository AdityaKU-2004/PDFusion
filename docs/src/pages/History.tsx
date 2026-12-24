import { DocLayout } from '@/components/DocLayout';

export function History() {
  return (
    <DocLayout>
      <p>
        The <strong>History &amp; Export Queue</strong> page tracks completed, failed, and cancelled PDF operations locally alongside the unified export queue managed by the Rust backend.
      </p>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Features</h2>
        <ul className="list-disc space-y-1.5 pl-6">
          <li><strong>Searchable operation log</strong> — Quickly locate past merge, split, organize, redact, compress, metadata, or flatten jobs by name or path.</li>
          <li><strong>Filters &amp; sorting</strong> — Filter by operation type, status (<code>Completed</code>, <code>Failed</code>, <code>Cancelled</code>), and date range, then sort by newest, oldest, operation, or output size.</li>
          <li><strong>Pagination</strong> — Navigate large operation histories cleanly without crowding the interface.</li>
          <li><strong>CSV &amp; JSON export</strong> — Export your local operation log as structured CSV or JSON reports for record-keeping.</li>
          <li><strong>Unified export queue</strong> — Monitor active export jobs and cancellation state.</li>
          <li><strong>Error handling</strong> — Failed operations display sanitized, structured error explanations without exposing passwords or redacted text.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-[var(--docs-text)]">Local storage note</h2>
        <p>
          History entries store lightweight operation metadata and file paths only—never raw PDF binary contents or document passwords. You can remove individual entries or clear history at any time.
        </p>
      </section>
    </DocLayout>
  );
}
