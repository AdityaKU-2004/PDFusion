import React from 'react';
import { FileCode2 } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const MetadataPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Metadata"
      description="Inspect, edit, or completely strip hidden PDF info dictionaries, XMP XML packets, and authoring software tags."
      icon={FileCode2}
      dropzoneLabel="Drop a PDF here to inspect metadata"
      dropzoneHint="Choose a local PDF to review author, producer, creation timestamps, and embedded XMP properties."
      allowMultiple={false}
      plannedCapabilities={[
        'Full inspection of standard Info Dictionary fields (Title, Author, Subject, Creator).',
        'Detection and complete removal of hidden XMP XML streams and edit history.',
        'One-click privacy sanitization before sharing documents externally.',
        'Batch metadata cleanup across multiple PDF files.',
      ]}
    />
  );
};
