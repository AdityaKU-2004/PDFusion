import { invoke } from '@tauri-apps/api/core';

export interface TauriAppInfo {
  name: string;
  version: string;
  identifier: string;
  platform: string;
  runtime: 'tauri' | 'web';
}

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window;
}

export async function getDesktopAppInfo(): Promise<TauriAppInfo> {
  if (!isTauriRuntime()) {
    return {
      name: 'PDFusion',
      version: '0.1.0',
      identifier: 'com.pdfusion.desktop',
      platform: 'Browser Preview',
      runtime: 'web',
    };
  }

  try {
    const info = await invoke<Omit<TauriAppInfo, 'runtime'>>('get_app_info');
    return {
      ...info,
      runtime: 'tauri',
    };
  } catch {
    return {
      name: 'PDFusion',
      version: '0.1.0',
      identifier: 'com.pdfusion.desktop',
      platform: 'Desktop',
      runtime: 'tauri',
    };
  }
}

export async function getDefaultExportDirectory(): Promise<string> {
  if (!isTauriRuntime()) {
    return '~/Documents/PDFusion Exports';
  }

  try {
    return await invoke<string>('get_default_export_dir');
  } catch {
    return '~/Documents/PDFusion Exports';
  }
}
