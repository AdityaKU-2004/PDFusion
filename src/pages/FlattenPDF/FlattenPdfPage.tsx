import React from 'react';
import { Stamp } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const FlattenPdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Flatten PDF"
      description="Bake interactive form fields, comments, signatures, and optional content layers permanently into static page graphics."
      icon={Stamp}
      dropzoneLabel="Drop a PDF here to flatten layers"
      dropzoneHint="Load a PDF containing fillable forms, annotations, or layers to lock its visual appearance."
      allowMultiple={false}
      plannedCapabilities={[
        'Convert AcroForm fields and XFA inputs into permanent non-editable content.',
        'Merge annotations, stamps, and highlights directly into page streams.',
        'Optional layer flattening for CAD, architectural, and print proofs.',
        'Consistent rendering guarantee across all third-party PDF viewers.',
      ]}
    />
  );
};
