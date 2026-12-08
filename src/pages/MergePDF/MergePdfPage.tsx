import React from 'react';
import { Combine } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const MergePdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Merge PDF"
      description="Combine multiple PDF documents into a single unified file with custom page ordering and bookmark preservation."
      icon={Combine}
      dropzoneLabel="Drop PDF files here to merge"
      dropzoneHint="Select two or more local PDF documents to preview how they will be queued for merging."
      plannedCapabilities={[
        'Drag-and-drop file queue with visual reordering before combining.',
        'Per-document page range selection (for example, pages 1-5 of Document A).',
        'Automatic outline and bookmark consolidation into the output PDF.',
        'Native Rust streaming merge without uploading documents to any server.',
      ]}
    />
  );
};
