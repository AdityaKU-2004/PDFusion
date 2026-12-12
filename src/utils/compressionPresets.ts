import type {
  CompressionPresetDefinition,
  CompressionPresetId,
  CompressionSettings,
} from '@/src/types';

export const COMPRESSION_PRESETS: CompressionPresetDefinition[] = [
  {
    id: 'lossless',
    name: 'Lossless Optimization',
    tagline: 'Structural & stream optimization only',
    description:
      'Optimizes PDF streams, object streams where supported, and safe duplicate/unused object cleanup without image downsampling or lossy JPEG recompression.',
    settings: {
      presetId: 'lossless',
      colorDpi: 300,
      grayDpi: 300,
      monoDpi: 600,
      downsampleColor: false,
      downsampleGray: false,
      downsampleMono: false,
      colorCompression: 'flate',
      grayCompression: 'flate',
      monoCompression: 'flate',
      jpegQuality: 100,
      enableObjectStreams: true,
      compressStreams: true,
      detectDuplicateImages: true,
      compatibilityLevel: '1.5',
      preserveColorProfiles: true,
      preserveAnnotations: true,
      preserveBookmarksAndLinks: true,
      compatibilityMode: false,
    },
  },
  {
    id: 'low',
    name: 'Low Compression',
    tagline: 'Print & archive fidelity (300 DPI)',
    description:
      'Light size reduction while preserving sharp graphics and high photographic detail (JPEG quality 92).',
    settings: {
      presetId: 'low',
      colorDpi: 300,
      grayDpi: 300,
      monoDpi: 600,
      downsampleColor: true,
      downsampleGray: true,
      downsampleMono: true,
      colorCompression: 'jpeg',
      grayCompression: 'jpeg',
      monoCompression: 'ccitt4',
      jpegQuality: 92,
      enableObjectStreams: true,
      compressStreams: true,
      detectDuplicateImages: true,
      compatibilityLevel: '1.5',
      preserveColorProfiles: true,
      preserveAnnotations: true,
      preserveBookmarksAndLinks: true,
      compatibilityMode: false,
    },
  },
  {
    id: 'balanced',
    name: 'Balanced Compression',
    tagline: 'Recommended everyday ratio (200 DPI)',
    description:
      'Well-balanced trade-off between file size savings and clean visual legibility for sharing and archiving (JPEG quality 82).',
    settings: {
      presetId: 'balanced',
      colorDpi: 200,
      grayDpi: 200,
      monoDpi: 300,
      downsampleColor: true,
      downsampleGray: true,
      downsampleMono: true,
      colorCompression: 'jpeg',
      grayCompression: 'jpeg',
      monoCompression: 'ccitt4',
      jpegQuality: 82,
      enableObjectStreams: true,
      compressStreams: true,
      detectDuplicateImages: true,
      compatibilityLevel: '1.5',
      preserveColorProfiles: true,
      preserveAnnotations: true,
      preserveBookmarksAndLinks: true,
      compatibilityMode: false,
    },
  },
  {
    id: 'high',
    name: 'High Compression',
    tagline: 'Compact web & email delivery (150 DPI)',
    description:
      'Substantially shrinks image-heavy PDFs for faster upload and email sharing (JPEG quality 70).',
    settings: {
      presetId: 'high',
      colorDpi: 150,
      grayDpi: 150,
      monoDpi: 200,
      downsampleColor: true,
      downsampleGray: true,
      downsampleMono: true,
      colorCompression: 'jpeg',
      grayCompression: 'jpeg',
      monoCompression: 'ccitt4',
      jpegQuality: 70,
      enableObjectStreams: true,
      compressStreams: true,
      detectDuplicateImages: true,
      compatibilityLevel: '1.5',
      preserveColorProfiles: false,
      preserveAnnotations: true,
      preserveBookmarksAndLinks: true,
      compatibilityMode: false,
    },
  },
  {
    id: 'maximum',
    name: 'Maximum Compression',
    tagline: 'Smallest footprint (96 DPI)',
    description:
      'Aggressive downsampling and JPEG recompression prioritizing minimum file size over visual detail (JPEG quality 52).',
    warning:
      'Maximum compression can noticeably reduce photo sharpness and fine graphics quality.',
    settings: {
      presetId: 'maximum',
      colorDpi: 96,
      grayDpi: 96,
      monoDpi: 150,
      downsampleColor: true,
      downsampleGray: true,
      downsampleMono: true,
      colorCompression: 'jpeg',
      grayCompression: 'jpeg',
      monoCompression: 'ccitt4',
      jpegQuality: 52,
      enableObjectStreams: true,
      compressStreams: true,
      detectDuplicateImages: true,
      compatibilityLevel: '1.5',
      preserveColorProfiles: false,
      preserveAnnotations: true,
      preserveBookmarksAndLinks: true,
      compatibilityMode: false,
    },
  },
];

export function getPresetDefinition(
  presetId: CompressionPresetId
): CompressionPresetDefinition {
  const found = COMPRESSION_PRESETS.find((p) => p.id === presetId);
  return found ?? COMPRESSION_PRESETS[2]; // balanced fallback
}

export function getDefaultSettingsForPreset(
  presetId: CompressionPresetId
): CompressionSettings {
  if (presetId === 'custom') {
    return {
      ...getPresetDefinition('balanced').settings,
      presetId: 'custom',
    };
  }
  return { ...getPresetDefinition(presetId).settings };
}

export function getPresetDisplayName(presetId: CompressionPresetId): string {
  if (presetId === 'custom') return 'Custom Settings';
  return getPresetDefinition(presetId).name;
}

export function buildDefaultCompressedFileName(originalName: string): string {
  const cleaned = originalName.trim() || 'Document.pdf';
  const base = cleaned.toLowerCase().endsWith('.pdf')
    ? cleaned.slice(0, -4)
    : cleaned;
  return `${base}_Compressed.pdf`;
}

export interface SettingsValidationOutcome {
  valid: boolean;
  errors: string[];
  sanitized: CompressionSettings;
}

export function validateCompressionSettings(
  settings: CompressionSettings
): SettingsValidationOutcome {
  const errors: string[] = [];

  const colorDpi = Math.round(settings.colorDpi);
  const grayDpi = Math.round(settings.grayDpi);
  const monoDpi = Math.round(settings.monoDpi);
  const jpegQuality = Math.round(settings.jpegQuality);

  if (!Number.isFinite(colorDpi) || colorDpi < 36 || colorDpi > 1200) {
    errors.push('Color image DPI must be between 36 and 1200.');
  }
  if (!Number.isFinite(grayDpi) || grayDpi < 36 || grayDpi > 1200) {
    errors.push('Grayscale image DPI must be between 36 and 1200.');
  }
  if (!Number.isFinite(monoDpi) || monoDpi < 72 || monoDpi > 2400) {
    errors.push('Monochrome image DPI must be between 72 and 2400.');
  }
  if (!Number.isFinite(jpegQuality) || jpegQuality < 20 || jpegQuality > 100) {
    errors.push('JPEG quality must be between 20 and 100.');
  }

  const validColorAlg = ['auto', 'jpeg', 'flate', 'none'];
  const validMonoAlg = ['ccitt4', 'flate', 'runlength', 'none'];
  const validCompat = ['1.4', '1.5', '1.6', '1.7'];

  if (!validColorAlg.includes(settings.colorCompression)) {
    errors.push('Unsupported color image compression algorithm.');
  }
  if (!validColorAlg.includes(settings.grayCompression)) {
    errors.push('Unsupported grayscale image compression algorithm.');
  }
  if (!validMonoAlg.includes(settings.monoCompression)) {
    errors.push('Unsupported monochrome image compression algorithm.');
  }
  if (!validCompat.includes(settings.compatibilityLevel)) {
    errors.push('Unsupported PDF compatibility version.');
  }

  if (
    settings.presetId === 'lossless' &&
    (settings.downsampleColor ||
      settings.downsampleGray ||
      settings.downsampleMono ||
      settings.colorCompression === 'jpeg' ||
      settings.grayCompression === 'jpeg')
  ) {
    errors.push(
      'Lossless optimization cannot combine lossy JPEG recompression or image downsampling.'
    );
  }

  const sanitized: CompressionSettings = {
    ...settings,
    colorDpi: Math.min(1200, Math.max(36, Number.isFinite(colorDpi) ? colorDpi : 200)),
    grayDpi: Math.min(1200, Math.max(36, Number.isFinite(grayDpi) ? grayDpi : 200)),
    monoDpi: Math.min(2400, Math.max(72, Number.isFinite(monoDpi) ? monoDpi : 300)),
    jpegQuality: Math.min(
      100,
      Math.max(20, Number.isFinite(jpegQuality) ? jpegQuality : 82)
    ),
  };

  return {
    valid: errors.length === 0,
    errors,
    sanitized,
  };
}

export function calculateCompressionMetrics(
  originalSizeBytes: number,
  compressedSizeBytes: number
): {
  spaceSavedBytes: number;
  compressionPercent: number;
  sizeIncreased: boolean;
} {
  const safeOriginal = Math.max(0, originalSizeBytes);
  const safeCompressed = Math.max(0, compressedSizeBytes);
  if (safeOriginal === 0) {
    return {
      spaceSavedBytes: 0,
      compressionPercent: 0,
      sizeIncreased: safeCompressed > 0,
    };
  }

  const diff = safeOriginal - safeCompressed;
  const pct = (diff / safeOriginal) * 100;
  return {
    spaceSavedBytes: diff,
    compressionPercent: Number(pct.toFixed(1)),
    sizeIncreased: safeCompressed >= safeOriginal,
  };
}
