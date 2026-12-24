export interface DocPageMeta {
  path: string;
  title: string;
  shortTitle?: string;
  section: string;
  description: string;
  keywords: string[];
}

export interface NavSection {
  title: string;
  items: DocPageMeta[];
}

export const REPO_URL = 'https://github.com/AdityaKU-2004/PDFusion';
export const RELEASES_URL = 'https://github.com/AdityaKU-2004/PDFusion/releases';
export const ISSUES_URL = 'https://github.com/AdityaKU-2004/PDFusion/issues';
export const APP_VERSION = '1.0.0';
export const APP_IDENTIFIER = 'com.pdfusion.desktop';

export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'Overview',
    items: [
      {
        path: '/getting-started',
        title: 'Getting Started',
        section: 'Overview',
        description:
          'Learn what PDFusion is, who it is built for, the desktop workflow, and current limitations.',
        keywords: ['intro', 'overview', 'workflow', 'offline', 'linux', 'quickstart'],
      },
      {
        path: '/installation',
        title: 'Installation',
        section: 'Overview',
        description:
          'Install, launch, update, and uninstall the PDFusion Debian (.deb) package on Ubuntu and Debian-based Linux.',
        keywords: ['deb', 'apt', 'dpkg', 'ubuntu', 'debian', 'install', 'uninstall', 'update', 'release'],
      },
      {
        path: '/features',
        title: 'Features Overview',
        section: 'Overview',
        description:
          'Complete index of verified tools in PDFusion v1.0.0 and which features require Ghostscript.',
        keywords: ['tools', 'capabilities', 'matrix', 'routes', 'ghostscript'],
      },
    ],
  },
  {
    title: 'PDF Tools',
    items: [
      {
        path: '/features/merge',
        title: 'Merge PDFs',
        section: 'PDF Tools',
        description:
          'Combine multiple PDFs, reorder documents or individual pages, repeat pages, and export validated output.',
        keywords: ['combine', 'join', 'order', 'repeat', 'lopdf', 'merge'],
      },
      {
        path: '/features/split',
        title: 'Split PDFs',
        section: 'PDF Tools',
        description:
          'Extract selected pages or split PDFs by custom ranges, every page, fixed intervals, or equal groups.',
        keywords: ['extract', 'ranges', 'interval', 'equal groups', 'every page', 'split'],
      },
      {
        path: '/features/organize',
        title: 'Organize PDF',
        section: 'PDF Tools',
        description:
          'Reorder thumbnails visually, rotate pages, duplicate or delete pages, and undo or redo edits.',
        keywords: ['reorder', 'rotate', 'duplicate', 'delete', 'undo', 'redo', 'thumbnails'],
      },
      {
        path: '/features/redact',
        title: 'Permanent Redaction',
        section: 'PDF Tools',
        description:
          'Remove underlying text, vectors, and image pixels permanently with post-write verification.',
        keywords: ['redact', 'scrub', 'security', 'sensitive', 'ssn', 'permanent', 'verification'],
      },
      {
        path: '/features/compress',
        title: 'PDF Compression',
        section: 'PDF Tools',
        description:
          'OCR-free PDF compression presets, custom DPI and quality controls, and Ghostscript requirements.',
        keywords: ['compress', 'ghostscript', 'gs', 'dpi', 'jpeg', 'lossless', 'balanced', 'maximum'],
      },
      {
        path: '/features/metadata',
        title: 'Metadata & Sanitization',
        section: 'PDF Tools',
        description:
          'Inspect and edit Info/XMP metadata, check encryption, permissions, signatures, attachments, and sanitize PDFs.',
        keywords: ['metadata', 'xmp', 'info', 'attachments', 'javascript', 'sanitize', 'signatures'],
      },
      {
        path: '/features/workspace',
        title: 'Multi-Document Workspace',
        section: 'PDF Tools',
        description:
          'Open multiple PDFs side by side, copy or move pages across documents, and assemble custom outputs.',
        keywords: ['workspace', 'multi-document', 'copy', 'move', 'drag', 'drop', 'recovery'],
      },
      {
        path: '/features/flatten',
        title: 'Flatten PDF',
        section: 'PDF Tools',
        description:
          'Bake AcroForm fields, annotations, and optional content layers into static pages.',
        keywords: ['flatten', 'acroform', 'annotations', 'layers', 'ocg', 'print flatten', 'xfa'],
      },
      {
        path: '/features/history',
        title: 'History & Export Queue',
        section: 'PDF Tools',
        description:
          'Browse past operations, search and filter local logs, manage queued exports, and export CSV/JSON reports.',
        keywords: ['history', 'queue', 'export', 'logs', 'csv', 'json', 'filter', 'search'],
      },
    ],
  },
  {
    title: 'Trust & Support',
    items: [
      {
        path: '/privacy-security',
        title: 'Privacy & Security',
        section: 'Trust & Support',
        description:
          'Local-first processing guarantees, CSP, least-privilege capabilities, temp file cleanup, and honest limitations.',
        keywords: ['privacy', 'security', 'offline', 'csp', 'telemetry', 'temp files', 'cancellation'],
      },
      {
        path: '/troubleshooting',
        title: 'Troubleshooting',
        section: 'Trust & Support',
        description:
          'Diagnostic commands and solutions for installation, launch, Ghostscript, password, merge, split, and export issues.',
        keywords: ['error', 'fix', 'debug', 'webkit2gtk', 'ghostscript', 'permission', 'corrupted'],
      },
      {
        path: '/faq',
        title: 'FAQ',
        section: 'Trust & Support',
        description:
          'Answers to common questions about pricing, offline support, Ghostscript, safety, Linux distros, and contributing.',
        keywords: ['questions', 'free', 'offline', 'linux', 'ubuntu', 'ghostscript', 'support'],
      },
      {
        path: '/about',
        title: 'About & Contributing',
        section: 'Trust & Support',
        description:
          'Project architecture, verified technology stack, licensing note, bug reporting, and local development setup.',
        keywords: ['contributing', 'build', 'development', 'tauri', 'rust', 'license', 'github'],
      },
    ],
  },
];

export const ALL_DOC_PAGES: DocPageMeta[] = NAV_SECTIONS.flatMap((s) => s.items);

export function getPageMeta(path: string): DocPageMeta | undefined {
  return ALL_DOC_PAGES.find((p) => p.path === path);
}

export function getAdjacentPages(path: string): {
  prev?: DocPageMeta;
  next?: DocPageMeta;
} {
  const index = ALL_DOC_PAGES.findIndex((p) => p.path === path);
  if (index === -1) return {};
  return {
    prev: index > 0 ? ALL_DOC_PAGES[index - 1] : undefined,
    next: index < ALL_DOC_PAGES.length - 1 ? ALL_DOC_PAGES[index + 1] : undefined,
  };
}
