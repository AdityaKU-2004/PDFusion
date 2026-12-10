import type { ProcessingHistoryItem } from '@/src/types';

/**
 * Sample processing history entries for Phase 1/2 Processing History placeholder.
 * Real processing jobs will replace this list in Phase 3+.
 */
export const MOCK_PROCESSING_HISTORY: ProcessingHistoryItem[] = [
  {
    id: 'hist-1',
    operation: 'Merge PDF',
    sourceNames: ['Q4_Summary.pdf', 'Q4_Tables.pdf', 'Q4_Notes.pdf'],
    outputName: 'Q4_Consolidated_Financial_Report.pdf',
    timestamp: '2026-12-06T16:40:00Z',
    status: 'Completed',
    sizeDeltaLabel: '4.8 MB output',
    isDemoData: true,
  },
  {
    id: 'hist-2',
    operation: 'Compress PDF',
    sourceNames: ['Hardware_Thermal_Spec_Rev3_Raw.pdf'],
    outputName: 'Hardware_Thermal_Spec_Rev3.pdf',
    timestamp: '2026-12-04T09:20:00Z',
    status: 'Completed',
    sizeDeltaLabel: '-42% (21.8 MB -> 12.6 MB)',
    isDemoData: true,
  },
  {
    id: 'hist-3',
    operation: 'Remove Metadata',
    sourceNames: ['Vendor_Service_Agreement_Signed.pdf'],
    outputName: 'Vendor_Service_Agreement_Signed.pdf',
    timestamp: '2026-12-05T11:14:00Z',
    status: 'Completed',
    sizeDeltaLabel: '14 tags stripped',
    isDemoData: true,
  },
  {
    id: 'hist-4',
    operation: 'Split PDF',
    sourceNames: ['Clinical_Trial_Full_Dossier.pdf'],
    outputName: 'Clinical_Trial_Appendix_B.pdf',
    timestamp: '2026-12-02T14:50:00Z',
    status: 'Completed',
    sizeDeltaLabel: 'Pages 61-112 extracted',
    isDemoData: true,
  },
];
