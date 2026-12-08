import React from 'react';
import { ShieldOff } from 'lucide-react';
import { FeatureWorkspacePlaceholder } from '@/src/components/common/FeatureWorkspacePlaceholder';

export const RedactPdfPage: React.FC = () => {
  return (
    <FeatureWorkspacePlaceholder
      title="Redact PDF"
      description="Permanently remove confidential text, vector graphics, and embedded regions so redacted data cannot be recovered."
      icon={ShieldOff}
      dropzoneLabel="Drop a PDF here for secure redaction"
      dropzoneHint="Select a local PDF file to mark sensitive regions for irreversible removal."
      allowMultiple={false}
      plannedCapabilities={[
        'True content stream scrubbing rather than superficial black overlay boxes.',
        'Pattern-based search and mark (emails, IDs, account numbers, custom regex).',
        'Optional automatic metadata stripping paired with redaction exports.',
        '100% offline local execution ensuring zero external exposure of sensitive files.',
      ]}
    />
  );
};
