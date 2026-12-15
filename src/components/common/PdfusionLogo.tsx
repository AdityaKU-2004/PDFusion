import React from 'react';

interface PdfusionLogoProps {
  size?: number;
  className?: string;
}

/**
 * Geometric PDFusion emblem combining two interlocking document sheets
 * converging into a single fused page silhouette.
 */
export const PdfusionLogo: React.FC<PdfusionLogoProps> = ({
  size = 32,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="36"
        height="36"
        rx="9"
        fill="#0D121B"
        stroke="var(--accent-primary)"
        strokeOpacity="0.45"
        strokeWidth="1.1"
      />
      {/* Back document sheet */}
      <path
        d="M9.5 11.5C9.5 10.1 10.6 9 12 9H21L26.5 14.5V29.5C26.5 30.9 25.4 32 24 32H12C10.6 32 9.5 30.9 9.5 29.5V11.5Z"
        fill="var(--accent-primary)"
      />
      {/* Front fused document sheet */}
      <path
        d="M13.5 9.5C13.5 8.4 14.4 7.5 15.5 7.5H23.5L30 14V28C30 29.1 29.1 30 28 30H15.5C14.4 30 13.5 29.1 13.5 28V9.5Z"
        fill="#FFFFFF"
      />
      {/* Folded corner */}
      <path
        d="M23.5 7.5V12.5C23.5 13.3 24.2 14 25 14H30L23.5 7.5Z"
        fill="var(--accent-highlight)"
      />
      {/* Geometric fusion bars */}
      <rect x="16.8" y="16.6" width="9.8" height="1.8" rx="0.9" fill="var(--accent-primary)" />
      <rect x="16.8" y="20.1" width="7.6" height="1.8" rx="0.9" fill="var(--accent-secondary)" />
      <rect x="16.8" y="23.6" width="5.2" height="1.8" rx="0.9" fill="#090B10" />
      <circle cx="24.7" cy="24.5" r="1.2" fill="var(--accent-primary)" />
    </svg>
  );
};
