import React from 'react';
import { Scissors } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const SplitPdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Split PDF"
      description="Extract selected page ranges, burst every page into individual files, or split a document by bookmark sections."
      icon={Scissors}
      dropzoneLabel="Drop a PDF document here to split"
      dropzoneHint="Choose a local PDF document to configure split points and page range extractions."
      allowMultiple={false}
      plannedCapabilities={[
        'Custom page range syntax (e.g., 1-4, 8, 12-16) into distinct output files.',
        'Fixed-interval splitting (every N pages) and single-page bursting.',
        'Split automatically at top-level PDF bookmarks.',
        'Batch export naming templates to your chosen local folder.',
      ]}
    />
  );
};
