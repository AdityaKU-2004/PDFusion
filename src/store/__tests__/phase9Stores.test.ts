import assert from 'node:assert/strict';

// Lightweight Node environment polyfill for Zustand persist storage
if (typeof globalThis.window === 'undefined') {
  const memoryStorage = new Map<string, string>();
  const storageShim = {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
    key: (idx: number) => Array.from(memoryStorage.keys())[idx] ?? null,
    get length() {
      return memoryStorage.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storageShim,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storageShim },
    configurable: true,
  });
}

import {
  resolveUniqueOutputFilename,
  sanitizeOutputFileName,
  useExportStore,
} from '@/src/store/exportStore';
import {
  buildHistoryCsvContent,
  filterAndSortHistoryEntries,
  legacyItemToPersistedRecord,
  useHistoryStore,
} from '@/src/store/historyStore';
import { useNotificationStore } from '@/src/store/notificationStore';
import type { PersistedOperationHistoryRecord } from '@/src/types';
import {
  classifyErrorCategory,
  parseStructuredAppError,
} from '@/src/utils/errorMessages';

async function runTests() {
  // 1. Filename sanitization & duplicate suffixing
  assert.equal(sanitizeOutputFileName('report:final*'), 'report_final_.pdf');
  assert.equal(sanitizeOutputFileName('   ', 'Fallback.pdf'), 'Fallback.pdf');
  assert.equal(
    resolveUniqueOutputFilename('Merged.pdf', ['merged.pdf', 'Merged (1).pdf']),
    'Merged (2).pdf'
  );

  // 2. Export queue validation gate & retry/cancel behavior
  useExportStore.setState({
    exportQueue: [],
    activeExportIds: [],
    completedExports: [],
    failedExports: [],
    queuePaused: false,
  });

  const verifiedJob = useExportStore.getState().enqueueExportJob({
    operation: 'merge',
    sourceNames: ['a.pdf', 'b.pdf'],
    sourcePaths: ['/tmp/a.pdf', '/tmp/b.pdf'],
    outputFileName: 'Combined.pdf',
    outputDirectory: '/tmp/out',
    outputPath: '/tmp/out/Combined.pdf',
    autoStart: false,
    executor: async () => ({
      outputPath: '/tmp/out/Combined.pdf',
      outputPaths: ['/tmp/out/Combined.pdf'],
      outputDirectory: '/tmp/out',
      totalPages: 4,
      pageCount: 4,
      totalSizeBytes: 2048,
      fileSizeBytes: 2048,
      verified: true,
      warnings: [],
    }),
  });

  await useExportStore.getState().processQueue();
  const completed = useExportStore
    .getState()
    .exportQueue.find((j) => j.id === verifiedJob.id);
  assert.equal(completed?.status, 'completed');
  assert.equal(completed?.outputInfo?.verified, true);

  // Unverified output must fail cleanly rather than being marked completed
  const unverifiedJob = useExportStore.getState().enqueueExportJob({
    operation: 'split',
    sourceNames: ['c.pdf'],
    sourcePaths: ['/tmp/c.pdf'],
    outputFileName: 'Split_Out.pdf',
    outputDirectory: '/tmp/out',
    outputPath: '/tmp/out/Split_Out.pdf',
    autoStart: false,
    executor: async () => ({
      outputPath: '/tmp/out/Split_Out.pdf',
      outputPaths: ['/tmp/out/Split_Out.pdf'],
      outputDirectory: '/tmp/out',
      totalPages: 1,
      pageCount: 1,
      totalSizeBytes: 0,
      fileSizeBytes: 0,
      verified: false,
      warnings: ['Verification failed'],
    }),
  });

  await useExportStore.getState().processQueue();
  const failed = useExportStore
    .getState()
    .exportQueue.find((j) => j.id === unverifiedJob.id);
  assert.equal(failed?.status, 'failed');

  useExportStore.getState().setQueuePaused(true);
  useExportStore.getState().retryFailedJob(unverifiedJob.id);
  const retried = useExportStore
    .getState()
    .exportQueue.find((j) => j.id === unverifiedJob.id);
  assert.equal(retried?.status, 'pending');

  useExportStore.getState().cancelExportJob(unverifiedJob.id);
  const cancelled = useExportStore
    .getState()
    .exportQueue.find((j) => j.id === unverifiedJob.id);
  assert.equal(cancelled?.status, 'cancelled');

  useExportStore.getState().clearCompletedJobs();
  assert.equal(useExportStore.getState().exportQueue.length, 0);

  // 3. History filtering, sorting, CSV escaping, and mutation
  const sampleEntries: PersistedOperationHistoryRecord[] = [
    legacyItemToPersistedRecord({
      id: 'h-1',
      operation: 'Compress PDF',
      sourceNames: ['Quarterly, "Draft".pdf'],
      outputName: 'Quarterly_Compressed.pdf',
      timestamp: '2026-05-01T10:00:00.000Z',
      sizeDeltaLabel: '1.2 MB',
      outputSizeBytes: 1_200_000,
      status: 'Completed',
    }),
    legacyItemToPersistedRecord({
      id: 'h-2',
      operation: 'Merge PDF',
      sourceNames: ['a.pdf', 'b.pdf'],
      outputName: 'Board_Packet.pdf',
      timestamp: '2026-05-03T12:00:00.000Z',
      sizeDeltaLabel: '3.5 MB',
      outputSizeBytes: 3_500_000,
      status: 'Completed',
    }),
    {
      id: 'h-3',
      operationType: 'Redact PDF',
      status: 'Failed',
      createdAt: '2026-05-02T09:00:00.000Z',
      startedAt: '2026-05-02T09:00:00.000Z',
      completedAt: '2026-05-02T09:00:02.000Z',
      durationMs: 2000,
      outputPath: null,
      outputDirectory: null,
      outputFilename: 'Redacted_Failed.pdf',
      outputPaths: [],
      outputSize: null,
      originalSize: 500_000,
      outputPageCount: null,
      validationStatus: 'Failed',
      errorMessage: 'Permission denied',
      sources: [],
      settingsJson: null,
    },
  ];

  const filteredBySearch = filterAndSortHistoryEntries(
    sampleEntries,
    'board',
    { operationType: 'all', status: 'all', dateFrom: '', dateTo: '' },
    'newest'
  );
  assert.equal(filteredBySearch.length, 1);
  assert.equal(filteredBySearch[0].id, 'h-2');

  const sortedBySize = filterAndSortHistoryEntries(
    sampleEntries,
    '',
    { operationType: 'all', status: 'Completed', dateFrom: '', dateTo: '' },
    'size'
  );
  assert.deepEqual(
    sortedBySize.map((e) => e.id),
    ['h-2', 'h-1']
  );

  const csv = buildHistoryCsvContent([sampleEntries[0]]);
  assert.ok(csv.includes('"Quarterly, ""Draft"".pdf"'));

  useHistoryStore.setState({ historyEntries: [] });
  useHistoryStore.getState().syncFromLegacyHistory([
    {
      id: 'h-legacy',
      operation: 'Split PDF',
      sourceNames: ['src.pdf'],
      outputName: 'split_1.pdf',
      timestamp: '2026-05-04T08:00:00.000Z',
      sizeDeltaLabel: '400 KB',
      status: 'Completed',
    },
  ]);
  assert.equal(useHistoryStore.getState().historyEntries.length, 1);
  await useHistoryStore.getState().deleteEntry('h-legacy');
  assert.equal(useHistoryStore.getState().historyEntries.length, 0);

  // 4. Notification deduplication & 4-tone support
  useNotificationStore.getState().clearNotifications();
  useNotificationStore.getState().notify({
    tone: 'warning',
    title: 'Large PDF',
    message: 'Document exceeds 250 pages.',
    dedupeKey: 'large:doc-1',
  });
  useNotificationStore.getState().notify({
    tone: 'warning',
    title: 'Large PDF',
    message: 'Document exceeds 250 pages.',
    dedupeKey: 'large:doc-1',
  });
  assert.equal(useNotificationStore.getState().notifications.length, 1);
  assert.equal(useNotificationStore.getState().activeToast?.tone, 'warning');
  useNotificationStore.getState().markAllRead();
  assert.equal(useNotificationStore.getState().notifications[0].read, true);
  useNotificationStore.getState().dismissToast();
  assert.equal(useNotificationStore.getState().activeToast, null);

  // 5. Error categorization & sensitive text redaction
  assert.equal(classifyErrorCategory('ENOSPC: no space left on device'), 'InsufficientStorage');
  assert.equal(classifyErrorCategory('Permission denied writing output'), 'PermissionDenied');
  const parsed = parseStructuredAppError(
    'Failed opening file with password=mySecret123 selectedText="SSN 123-45-6789"'
  );
  assert.ok(!parsed.technicalDetail.includes('mySecret123'));
  assert.ok(!parsed.technicalDetail.includes('123-45-6789'));
  assert.ok(parsed.technicalDetail.includes('password=[REDACTED]'));

  console.log('All Phase 9 frontend store & utility tests passed.');
}

void runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
