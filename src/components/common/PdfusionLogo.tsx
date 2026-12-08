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
        rx="10"
        fill="var(--accent-primary)"
      />
      {/* Back document sheet */}
      <path
        d="M11 12.5C11 11.3954 11.8954 10.5 13 10.5H21.5L26.5 15.5V27.5C26.5 28.6046 25.6046 29.5 24.5 29.5H13C11.8954 29.5 11 28.6046 11 27.5V12.5Z"
        fill="white"
        fillOpacity="0.28"
      />
      {/* Front fused document sheet */}
      <path
        d="M15 10.5C15 9.67157 15.6716 9 16.5 9H23.5L29 14.5V28.5C29 29.3284 28.3284 30 27.5 30H16.5C15.6716 30 15 29.3284 15 28.5V10.5Z"
        fill="white"
      />
      {/* Folded corner */}
      <path
        d="M23.5 9V13.5C23.5 14.0523 23.9477 14.5 24.5 14.5H29L23.5 9Z"
        fill="var(--accent-highlight)"
      />
      {/* Geometric fusion seam lines */}
      <path
        d="M18.5 18.5H25.5M18.5 22H23.5M18.5 25.5H21.5"
        stroke="var(--accent-primary)"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
};
