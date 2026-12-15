import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

if (typeof globalThis.window === 'undefined') {
  const memoryStorage = new Map<string, string>();
  const storageShim = {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
    clear: () => {
      memoryStorage.clear();
    },
    key: (idx: number) => Array.from(memoryStorage.keys())[idx] ?? null,
    get length() {
      return memoryStorage.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: storageShim,
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: storageShim },
    configurable: true,
  });
}

import { APP_ROUTES, findRouteByPath } from '@/src/routes/navigationConfig';
import { buildDefaultFlattenOutputName } from '@/src/services/pdf/flattenService';
import { getDesktopAppInfo } from '@/src/services/tauriBridge';
import { usePreferencesStore } from '@/src/stores/usePreferencesStore';
import { useUIStore } from '@/src/stores/useUIStore';
import {
  formatExportOperationLabel,
  getExportCapabilityForOperation,
} from '@/src/types';

async function runPhase10Tests() {
  // 1. Navigation routes cover all workspaces cleanly
  const routeIds = APP_ROUTES.map((r) => r.id);
  assert.ok(routeIds.includes('flatten'));
  assert.ok(routeIds.includes('workspace'));
  assert.ok(routeIds.includes('metadata'));
  assert.equal(findRouteByPath('/flatten').label, 'Flatten PDF');

  // 2. Flatten naming & export capability descriptors
  assert.equal(
    buildDefaultFlattenOutputName('Signed_Form.pdf'),
    'Signed_Form_Flattened.pdf'
  );
  assert.equal(formatExportOperationLabel('flatten'), 'Flatten PDF');
  assert.equal(getExportCapabilityForOperation('flatten').supportsAnnotations, false);

  // 3. Production UI notices & preferences defaults contain no placeholder copy
  const notices = useUIStore.getState().notices;
  assert.ok(notices.every((n) => !n.title.includes('Phase 1')));
  assert.equal(usePreferencesStore.getState().defaultCompressionPreset, 'balanced');

  // 4. Synchronized v1.0.0 desktop metadata fallback & config files
  const info = await getDesktopAppInfo();
  assert.equal(info.name, 'PDFusion');
  assert.equal(info.version, '1.0.0');
  assert.equal(info.identifier, 'com.pdfusion.desktop');

  const pkgJson = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')
  );
  const tauriConf = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), 'src-tauri/tauri.conf.json'),
      'utf8'
    )
  );
  assert.equal(pkgJson.version, '1.0.0');
  assert.equal(tauriConf.version, '1.0.0');
  assert.ok(tauriConf.bundle?.targets?.includes('deb'));
  assert.ok(typeof tauriConf.app?.security?.csp === 'string');

  console.log('All Phase 10 production readiness & flatten tests passed.');
}

void runPhase10Tests().catch((err) => {
  console.error(err);
  process.exit(1);
});
