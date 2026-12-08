import React from 'react';
import { Layers } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const OrganizePdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Organize PDF"
      description="Reorder, rotate, duplicate, or remove pages inside an interactive high-DPI thumbnail grid."
      icon={Layers}
      dropzoneLabel="Drop a PDF here to organize pages"
      dropzoneHint="Load a local PDF document to inspect page thumbnails and adjust page order."
      allowMultiple={false}
      plannedCapabilities={[
        'Thumbnail-based drag-and-drop page reordering across large documents.',
        '90-degree clockwise/counter-clockwise rotation per page or multi-selection.',
        'Insert blank pages or merge pages from additional local PDF files.',
        'Undo and redo history stack before writing the updated PDF to disk.',
      ]}
    />
  );
};
