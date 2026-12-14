import assert from 'node:assert/strict';
import { useWorkspaceStore } from '../useWorkspaceStore';
import type { PdfDocumentRecord } from '../../types';
import {
  buildDefaultWorkspaceExportName,
  formatWorkspaceDimensions,
  parseWorkspacePageRanges,
  toOneBasedPageNumber,
  toZeroBasedIndex,
} from '../../utils/workspaceIndexing';

function makeDoc(id: string, name: string, pageCount: number): PdfDocumentRecord {
  return {
    id,
    name,
    fileType: 'PDF',
    filePath: `/tmp/${name}`,
    sizeBytes: 1024 * pageCount,
    pageCount,
    importDate: '2026-01-01T00:00:00.000Z',
    lastAccessedDate: '2026-01-01T00:00:00.000Z',
    metadata: {
      title: null,
      author: null,
      subject: null,
      creator: null,
      producer: null,
      creationDate: null,
      modificationDate: null,
      pdfVersion: null,
    },
    loadingStatus: 'ready',
    validationStatus: 'valid',
    thumbnailDataUrl: null,
    sourceKind: 'tauri-path',
  };
}

// 1. Indexing & range utilities
assert.equal(toZeroBasedIndex(1), 0);
assert.equal(toOneBasedPageNumber(0), 1);
assert.deepEqual(parseWorkspacePageRanges('1, 3-5, 2', 6).pageNumbers, [1, 3, 4, 5, 2]);
assert.ok(parseWorkspacePageRanges('5-2', 6).error);
assert.equal(
  buildDefaultWorkspaceExportName('Contract.pdf', 'selected'),
  'Contract_Selected_Pages.pdf'
);
assert.equal(
  buildDefaultWorkspaceExportName('Contract.pdf', 'extracted'),
  'Contract_Extracted.pdf'
);
assert.equal(
  buildDefaultWorkspaceExportName('Contract.pdf', 'organized'),
  'Contract_Organized.pdf'
);
assert.equal(formatWorkspaceDimensions(612, 792, 90).orientation, 'Landscape');

// 2. Store multi-doc & selection
const store = useWorkspaceStore.getState();
store.clearWorkspace();

const docA = store.openDocumentInWorkspace(makeDoc('doc-a', 'Alpha.pdf', 5), {
  sessionPassword: 'secret-never-persisted',
});
const docB = store.openDocumentInWorkspace(makeDoc('doc-b', 'Beta.pdf', 3));
assert.equal(useWorkspaceStore.getState().documents.length, 2);
assert.equal(useWorkspaceStore.getState().activeDocumentId, docB.id);

useWorkspaceStore.getState().setActiveDocument(docA.id);
useWorkspaceStore.getState().applySelectionPreset('odd');
assert.equal(useWorkspaceStore.getState().selectedPageIds.length, 3);

const rangeRes = useWorkspaceStore.getState().selectPageRange('2-4');
assert.equal(rangeRes.ok, true);
assert.equal(useWorkspaceStore.getState().selectedPageIds.length, 3);

// 3. Rotate, duplicate, reorder, delete & undo/redo
const selectedIds = useWorkspaceStore.getState().selectedPageIds;
useWorkspaceStore.getState().rotatePages([selectedIds[0]], 90);
assert.equal(
  useWorkspaceStore.getState().documents[0].pages[1].rotationDelta,
  90
);
assert.equal(useWorkspaceStore.getState().documents[0].modified, true);

useWorkspaceStore.getState().duplicatePages([selectedIds[0]]);
assert.equal(useWorkspaceStore.getState().documents[0].pages.length, 6);

useWorkspaceStore.getState().reorderActivePages(0, 5);
assert.equal(
  useWorkspaceStore.getState().documents[0].pages[5].sourcePageNumber,
  1
);

// Guard deleting all pages
const allAlphaIds = useWorkspaceStore
  .getState()
  .documents[0].pages.map((p) => p.id);
const blockedDelete = useWorkspaceStore.getState().deletePages(allAlphaIds);
assert.equal(blockedDelete.ok, false);

// 4. Cross-document Copy and Move
const copyTargetId = docB.id;
const firstTwoAlpha = allAlphaIds.slice(0, 2);
const copyRes = useWorkspaceStore
  .getState()
  .copyPagesToDocument(firstTwoAlpha, copyTargetId, 1);
assert.equal(copyRes.ok, true);
assert.equal(useWorkspaceStore.getState().documents[1].pages.length, 5);
assert.equal(useWorkspaceStore.getState().documents[1].modified, true);

const moveRes = useWorkspaceStore
  .getState()
  .movePagesToDocument([firstTwoAlpha[0]], copyTargetId);
assert.equal(moveRes.ok, true);
assert.equal(useWorkspaceStore.getState().documents[0].pages.length, 5);
assert.equal(useWorkspaceStore.getState().documents[1].pages.length, 6);

// 5. Undo & Redo
assert.equal(useWorkspaceStore.getState().undo(), true);
assert.equal(useWorkspaceStore.getState().documents[0].pages.length, 6);
assert.equal(useWorkspaceStore.getState().documents[1].pages.length, 5);

assert.equal(useWorkspaceStore.getState().redo(), true);
assert.equal(useWorkspaceStore.getState().documents[0].pages.length, 5);
assert.equal(useWorkspaceStore.getState().documents[1].pages.length, 6);

// 6. Discard changes
useWorkspaceStore.getState().discardDocumentChanges(docA.id);
assert.equal(useWorkspaceStore.getState().documents[0].modified, false);
assert.equal(useWorkspaceStore.getState().documents[0].pages.length, 5);

console.log('All Phase 8 workspace store & indexing tests passed.');
