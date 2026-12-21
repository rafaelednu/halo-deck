export type {
  ExternalHostProps,
  ExternalThemeTokens,
  ExternalWidgetPack,
  HaloLayoutExport,
  HaloWidgetManifest,
  HaloWidgetPermissions,
  ImportedLayoutResult,
  RequiredSecretEntry,
} from './types.ts';

export { ExternalWidgetHost } from './ExternalWidgetHost.tsx';
export { buildWidgetSrcDoc } from './hostHelpers.ts';
export {
  exportWidgetPack,
  hydrateExternalWidgets,
  installWidgetPack,
  listExternalWidgets,
  removeExternalWidget,
  saveCustomWidgetPack,
} from './packStorage.ts';
export { exportLayout, importLayout } from './layoutSharing.ts';
export {
  getAllowedNetworkHosts,
  hasSystemPermission,
  isUrlAllowedForNetwork,
  normalizeArchivePath,
  validateManifest,
} from './security.ts';

import { hydrateExternalWidgets } from './packStorage.ts';

if (typeof window !== 'undefined') {
  void hydrateExternalWidgets().catch(() => {});
}
