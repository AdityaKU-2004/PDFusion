import React from 'react';
import { Minimize2 } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const CompressPdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Compress PDF"
      description="Shrink PDF file sizes through smart image downsampling, font subsetting, and stream re-compression."
      icon={Minimize2}
      dropzoneLabel="Drop PDF files here to compress"
      dropzoneHint="Add one or more PDF files to optimize file size using balanced, maximum, or print-ready presets."
      plannedCapabilities={[
        'Three calibrated presets: Balanced, Maximum Savings, and Print-Ready.',
        'Embedded image DPI and JPEG/WebP quality controls.',
        'Removal of duplicate object streams and unused embedded resources.',
        'Before-and-after byte comparison before overwriting or saving a copy.',
      ]}
    />
  );
};
