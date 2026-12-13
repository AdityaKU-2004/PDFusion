import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  MetadataEditDraft,
  MetadataExportResult,
  MetadataOperationKind,
  MetadataProgressEvent,
  MetadataRemovalMode,
  MetadataRemovalOptions,
  MetadataRemovalPreview,
  MetadataWorkspaceDocument,
  MetadataWorkspaceTab,
  PdfDocumentRecord,
  PdfMetadataInspection,
  SecurityInspectionReport,
} from '@/src/types';

export const DEFAULT_REMOVAL_STANDARD_KEYS = [
  'Title',
  'Author',
  'Subject',
  'Keywords',
  'Creator',
  'Producer',
  'CreationDate',
  'ModDate',
  'Trapped',
];

export function buildRemovalOptionsForMode(
  mode: MetadataRemovalMode,
  attachmentIds: string[] = []
): MetadataRemovalOptions {
  if (mode === 'standard') {
    return {
      mode: 'standard',
      selectedStandardKeys: [...DEFAULT_REMOVAL_STANDARD_KEYS],
      removeCustomInfoFields: true,
      removeXmpMetadata: false,
      removeObjectMetadataStreams: false,
      removeEmbeddedAttachments: false,
      selectedAttachmentIds: [],
      removeAnnotations: false,
      removeFormFields: false,
      removeOutlines: false,
      removeDocumentIds: false,
      removePieceInfo: false,
      confirmSignedModification: false,
    };
  }
  if (mode === 'deep') {
    return {
      mode: 'deep',
      selectedStandardKeys: [...DEFAULT_REMOVAL_STANDARD_KEYS],
      removeCustomInfoFields: true,
      removeXmpMetadata: true,
      removeObjectMetadataStreams: true,
      removeEmbeddedAttachments: true,
      selectedAttachmentIds: [...attachmentIds],
      removeAnnotations: false,
      removeFormFields: false,
      removeOutlines: false,
      removeDocumentIds: true,
      removePieceInfo: true,
      confirmSignedModification: false,
    };
  }
  return {
    mode: 'custom',
    selectedStandardKeys: [...DEFAULT_REMOVAL_STANDARD_KEYS],
    removeCustomInfoFields: true,
    removeXmpMetadata: true,
    removeObjectMetadataStreams: true,
    removeEmbeddedAttachments: false,
    selectedAttachmentIds: [],
    removeAnnotations: false,
    removeFormFields: false,
    removeOutlines: false,
    removeDocumentIds: true,
    removePieceInfo: true,
    confirmSignedModification: false,
  };
}

export function buildEmptyEditDraft(): MetadataEditDraft {
  return {
    title: '',
    author: '',
    subject: '',
    keywords: '',
    creator: '',
    producer: '',
    creationDate: '',
    modDate: '',
    customProperties: [],
    clearEmptyFields: true,
    syncXmpPacket: true,
  };
}

export function buildEditDraftFromInspection(
  inspection: PdfMetadataInspection | null
): MetadataEditDraft {
  if (!inspection) return buildEmptyEditDraft();

  const findVal = (key: string): string => {
    const found = inspection.standardFields.find((f) => f.key === key);
    return found?.displayValue ?? '';
  };

  return {
    title: findVal('Title'),
    author: findVal('Author'),
    subject: findVal('Subject'),
    keywords: findVal('Keywords'),
    creator: findVal('Creator'),
    producer: findVal('Producer'),
    creationDate: findVal('CreationDate'),
    modDate: findVal('ModDate'),
    customProperties: inspection.customFields.map((c) => ({
      key: c.key,
      value: c.displayValue ?? '',
    })),
    clearEmptyFields: true,
    syncXmpPacket: true,
  };
}

export function buildDefaultMetadataOutputName(
  originalFileName: string,
  operation: MetadataOperationKind
): string {
  const base = originalFileName.replace(/\.pdf$/i, '') || 'Document';
  if (operation === 'edit_metadata') {
    return `${base}_Metadata_Edited.pdf`;
  }
  if (operation === 'remove_metadata') {
    return `${base}_Metadata_Removed.pdf`;
  }
  return `${base}_Sanitized.pdf`;
}

export interface MetadataState {
  selectedDocument: MetadataWorkspaceDocument | null;
  activeTab: MetadataWorkspaceTab;
  isInspecting: boolean;
  inspectionError: string | null;
  metadataInspection: PdfMetadataInspection | null;
  securityReport: SecurityInspectionReport | null;
  removalPreview: MetadataRemovalPreview | null;
  editDraft: MetadataEditDraft;
  originalDraftSnapshot: MetadataEditDraft;
  removalOptions: MetadataRemovalOptions;
  customOutputName: string;
  isProcessing: boolean;
  activeJobId: string | null;
  activeOperation: MetadataOperationKind | null;
  progress: MetadataProgressEvent | null;
  lastResult: MetadataExportResult | null;
  operationError: string | null;

  selectDocument: (
    doc: PdfDocumentRecord,
    sessionPassword?: string
  ) => void;
  clearDocument: () => void;
  setSessionPassword: (password: string) => void;
  markUnlocked: (unlocked: boolean) => void;
  setActiveTab: (tab: MetadataWorkspaceTab) => void;
  setInspecting: (inspecting: boolean) => void;
  setInspectionError: (error: string | null) => void;
  setMetadataInspection: (inspection: PdfMetadataInspection | null) => void;
  setSecurityReport: (report: SecurityInspectionReport | null) => void;
  setRemovalPreview: (preview: MetadataRemovalPreview | null) => void;

  updateEditDraft: (patch: Partial<MetadataEditDraft>) => void;
  resetEditDraft: () => void;
  addCustomPropertyDraft: () => void;
  updateCustomPropertyDraft: (
    index: number,
    patch: Partial<{ key: string; value: string }>
  ) => void;
  removeCustomPropertyDraft: (index: number) => void;

  setRemovalMode: (mode: MetadataRemovalMode) => void;
  updateRemovalOptions: (patch: Partial<MetadataRemovalOptions>) => void;
  toggleStandardKeyRemoval: (key: string) => void;
  toggleAttachmentRemoval: (attachmentId: string) => void;
  setCustomOutputName: (name: string) => void;

  startProcessing: (jobId: string, operation: MetadataOperationKind) => void;
  updateProgress: (progress: MetadataProgressEvent) => void;
  completeProcessing: (result: MetadataExportResult) => void;
  failProcessing: (errorMessage: string) => void;
  cancelProcessing: () => void;
  clearLastResult: () => void;
  clearSensitivePasswords: () => void;
  resetWorkspace: () => void;
}

export const useMetadataStore = create<MetadataState>()(
  persist(
    (set, get) => ({
      selectedDocument: null,
      activeTab: 'metadata',
      isInspecting: false,
      inspectionError: null,
      metadataInspection: null,
      securityReport: null,
      removalPreview: null,
      editDraft: buildEmptyEditDraft(),
      originalDraftSnapshot: buildEmptyEditDraft(),
      removalOptions: buildRemovalOptionsForMode('standard'),
      customOutputName: '',
      isProcessing: false,
      activeJobId: null,
      activeOperation: null,
      progress: null,
      lastResult: null,
      operationError: null,

      selectDocument: (doc, sessionPassword) =>
        set((state) => {
          const isSame =
            state.selectedDocument?.documentId === doc.id &&
            state.selectedDocument?.filePath === doc.filePath;
          const nextDoc: MetadataWorkspaceDocument = {
            documentId: doc.id,
            fileName: doc.name,
            filePath: doc.filePath,
            sizeBytes: doc.sizeBytes,
            pageCount: doc.pageCount,
            thumbnailDataUrl: doc.thumbnailDataUrl,
            sourceKind: doc.sourceKind,
            encrypted: doc.validationStatus === 'password-required',
            unlocked:
              doc.validationStatus !== 'password-required' ||
              Boolean(sessionPassword),
            sessionPassword:
              sessionPassword ??
              (isSame ? state.selectedDocument?.sessionPassword : undefined),
          };
          return {
            selectedDocument: nextDoc,
            inspectionError: null,
            operationError: null,
            lastResult: isSame ? state.lastResult : null,
            customOutputName: buildDefaultMetadataOutputName(
              doc.name,
              state.activeTab === 'edit'
                ? 'edit_metadata'
                : state.activeTab === 'remove'
                  ? 'remove_metadata'
                  : 'sanitize_pdf'
            ),
          };
        }),

      clearDocument: () =>
        set((state) => ({
          selectedDocument: null,
          isInspecting: false,
          inspectionError: null,
          metadataInspection: null,
          securityReport: null,
          removalPreview: null,
          editDraft: buildEmptyEditDraft(),
          originalDraftSnapshot: buildEmptyEditDraft(),
          removalOptions: buildRemovalOptionsForMode(state.removalOptions.mode),
          customOutputName: '',
          lastResult: null,
          operationError: null,
          progress: null,
        })),

      setSessionPassword: (password) =>
        set((state) => ({
          selectedDocument: state.selectedDocument
            ? {
                ...state.selectedDocument,
                sessionPassword: password,
                unlocked: true,
              }
            : null,
          inspectionError: null,
        })),

      markUnlocked: (unlocked) =>
        set((state) => ({
          selectedDocument: state.selectedDocument
            ? { ...state.selectedDocument, unlocked }
            : null,
        })),

      setActiveTab: (activeTab) =>
        set((state) => ({
          activeTab,
          customOutputName: state.selectedDocument
            ? buildDefaultMetadataOutputName(
                state.selectedDocument.fileName,
                activeTab === 'edit'
                  ? 'edit_metadata'
                  : activeTab === 'remove'
                    ? 'remove_metadata'
                    : 'sanitize_pdf'
              )
            : state.customOutputName,
        })),

      setInspecting: (isInspecting) => set({ isInspecting }),

      setInspectionError: (inspectionError) => set({ inspectionError }),

      setMetadataInspection: (inspection) =>
        set((state) => {
          const draft = buildEditDraftFromInspection(inspection);
          return {
            metadataInspection: inspection,
            editDraft: draft,
            originalDraftSnapshot: {
              ...draft,
              customProperties: draft.customProperties.map((p) => ({ ...p })),
            },
            selectedDocument:
              state.selectedDocument && inspection
                ? {
                    ...state.selectedDocument,
                    pageCount: inspection.pageCount || state.selectedDocument.pageCount,
                    sizeBytes:
                      inspection.fileSizeBytes || state.selectedDocument.sizeBytes,
                    encrypted: inspection.encrypted,
                    unlocked: inspection.unlocked,
                  }
                : state.selectedDocument,
          };
        }),

      setSecurityReport: (report) =>
        set((state) => {
          const attachmentIds =
            report?.attachments.attachments.map((a) => a.id) ?? [];
          const nextRemovalOptions =
            state.removalOptions.mode === 'deep'
              ? {
                  ...state.removalOptions,
                  selectedAttachmentIds: attachmentIds,
                }
              : state.removalOptions;
          return {
            securityReport: report,
            removalOptions: nextRemovalOptions,
          };
        }),

      setRemovalPreview: (removalPreview) => set({ removalPreview }),

      updateEditDraft: (patch) =>
        set((state) => ({
          editDraft: { ...state.editDraft, ...patch },
        })),

      resetEditDraft: () =>
        set((state) => ({
          editDraft: {
            ...state.originalDraftSnapshot,
            customProperties: state.originalDraftSnapshot.customProperties.map(
              (p) => ({ ...p })
            ),
          },
        })),

      addCustomPropertyDraft: () =>
        set((state) => ({
          editDraft: {
            ...state.editDraft,
            customProperties: [
              ...state.editDraft.customProperties,
              { key: '', value: '' },
            ],
          },
        })),

      updateCustomPropertyDraft: (index, patch) =>
        set((state) => ({
          editDraft: {
            ...state.editDraft,
            customProperties: state.editDraft.customProperties.map((entry, idx) =>
              idx === index ? { ...entry, ...patch } : entry
            ),
          },
        })),

      removeCustomPropertyDraft: (index) =>
        set((state) => ({
          editDraft: {
            ...state.editDraft,
            customProperties: state.editDraft.customProperties.filter(
              (_, idx) => idx !== index
            ),
          },
        })),

      setRemovalMode: (mode) =>
        set((state) => {
          const attachmentIds =
            state.securityReport?.attachments.attachments.map((a) => a.id) ?? [];
          return {
            removalOptions: {
              ...buildRemovalOptionsForMode(mode, attachmentIds),
              confirmSignedModification:
                state.removalOptions.confirmSignedModification,
            },
          };
        }),

      updateRemovalOptions: (patch) =>
        set((state) => ({
          removalOptions: {
            ...state.removalOptions,
            ...patch,
          },
        })),

      toggleStandardKeyRemoval: (key) =>
        set((state) => {
          const exists = state.removalOptions.selectedStandardKeys.includes(key);
          const nextKeys = exists
            ? state.removalOptions.selectedStandardKeys.filter((k) => k !== key)
            : [...state.removalOptions.selectedStandardKeys, key];
          return {
            removalOptions: {
              ...state.removalOptions,
              mode: 'custom',
              selectedStandardKeys: nextKeys,
            },
          };
        }),

      toggleAttachmentRemoval: (attachmentId) =>
        set((state) => {
          const exists =
            state.removalOptions.selectedAttachmentIds.includes(attachmentId);
          const nextIds = exists
            ? state.removalOptions.selectedAttachmentIds.filter(
                (id) => id !== attachmentId
              )
            : [...state.removalOptions.selectedAttachmentIds, attachmentId];
          return {
            removalOptions: {
              ...state.removalOptions,
              mode: 'custom',
              removeEmbeddedAttachments: nextIds.length > 0,
              selectedAttachmentIds: nextIds,
            },
          };
        }),

      setCustomOutputName: (customOutputName) => set({ customOutputName }),

      startProcessing: (jobId, operation) =>
        set({
          isProcessing: true,
          activeJobId: jobId,
          activeOperation: operation,
          progress: null,
          operationError: null,
        }),

      updateProgress: (progress) => set({ progress }),

      completeProcessing: (result) =>
        set({
          isProcessing: false,
          activeJobId: null,
          activeOperation: null,
          progress: null,
          lastResult: result,
          operationError:
            result.status === 'failed'
              ? result.errorMessage ?? 'Operation failed.'
              : result.status === 'cancelled'
                ? 'Operation cancelled by user.'
                : null,
        }),

      failProcessing: (errorMessage) =>
        set({
          isProcessing: false,
          activeJobId: null,
          activeOperation: null,
          progress: null,
          operationError: errorMessage,
        }),

      cancelProcessing: () =>
        set({
          isProcessing: false,
          activeJobId: null,
          activeOperation: null,
          progress: null,
          operationError: 'Operation cancelled by user.',
        }),

      clearLastResult: () => set({ lastResult: null, operationError: null }),

      clearSensitivePasswords: () =>
        set((state) => {
          if (!state.selectedDocument?.sessionPassword) return state;
          const { sessionPassword: _dropped, ...rest } = state.selectedDocument;
          return { selectedDocument: rest };
        }),

      resetWorkspace: () => {
        const mode = get().removalOptions.mode;
        set({
          selectedDocument: null,
          activeTab: 'metadata',
          isInspecting: false,
          inspectionError: null,
          metadataInspection: null,
          securityReport: null,
          removalPreview: null,
          editDraft: buildEmptyEditDraft(),
          originalDraftSnapshot: buildEmptyEditDraft(),
          removalOptions: buildRemovalOptionsForMode(mode),
          customOutputName: '',
          isProcessing: false,
          activeJobId: null,
          activeOperation: null,
          progress: null,
          lastResult: null,
          operationError: null,
        });
      },
    }),
    {
      name: 'pdfusion-metadata-prefs-v1',
      // Security: Persist ONLY preferred removal mode and UI tab preference.
      // Never persist document paths, passwords, extracted metadata values, or security findings.
      partialize: (state) => ({
        removalOptions: {
          mode: state.removalOptions.mode,
        },
      }),
      merge: (persisted, current) => {
        const persistedObj = persisted as
          | { removalOptions?: { mode?: MetadataRemovalMode } }
          | undefined;
        const mode = persistedObj?.removalOptions?.mode ?? 'standard';
        return {
          ...current,
          removalOptions: buildRemovalOptionsForMode(mode),
        };
      },
    }
  )
);
