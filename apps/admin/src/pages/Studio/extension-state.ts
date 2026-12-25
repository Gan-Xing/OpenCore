import {
  assertDependencies,
  assertEngine,
  compareExtensions,
  extensionBytes,
  extensionSlots,
  parseExtension,
  StudioRuleError,
  type ExtensionEntry,
  type ExtensionInventory,
  type ExtensionManifest,
  type ExtensionInstall,
  type StudioCatalog,
} from '@opencore/sdk';
import { localApprovers } from './template-state';

export async function readPackage(file: File) {
  if (file.size > extensionBytes) throw Error('Large package');
  const bytes = await file.arrayBuffer();
  const manifest = parseExtension(
    JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
  );
  // Match the CLI digest of the original bytes, including any whitespace.
  // Insecure origins can lack Web Crypto, even on private networks.
  if (!globalThis.crypto?.subtle) return { manifest, digest: null };
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  const digest = Array.from(new Uint8Array(hash), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');
  return { manifest, digest };
}
export function checkPackage(
  catalog: StudioCatalog,
  inventory: ExtensionInventory,
  manifest: ExtensionManifest,
) {
  assertEngine(manifest, inventory.engine);
  const active = inventory.items.filter((item) => item.status === 'enabled');
  assertDependencies(
    manifest,
    active.map((it) => it.manifest),
  );
  const local = catalog.modules.find((m) => m.code === manifest.code);
  if (local && !local.extension)
    throw new StudioRuleError(
      'The code is in use by a Studio module.',
      '模块编码已被工作台中的其他模块占用。',
    );
  const previous = inventory.items.find(
    (i) => i.manifest.code === manifest.code,
  );
  if (previous) {
    if (previous.status === 'uninstalled')
      throw new StudioRuleError(
        'Restore the extension first.',
        '请先恢复安装，再进行升级。',
      );
    compareExtensions(previous.manifest, manifest);
  }
  return previous;
}
export function installDefaults(
  catalog: StudioCatalog,
  manifest: ExtensionManifest,
  current?: ExtensionEntry,
): ExtensionInstall {
  const local = catalog.modules.find((m) => m.id === current?.moduleId);
  return {
    manifest,
    revision: current?.revision ?? 0,
    scope: local?.definition.scope ?? 'own',
    writeRoles: local?.definition.writeRoles ?? [],
    readRoles: local?.definition.readRoles ?? [],
    bindings: extensionSlots(manifest).map((slot) => ({
      slot,
      userId: current?.bindings.find((b) => b.slot === slot)?.userId ?? '',
    })),
  };
}
export function chooseRoles(
  catalog: StudioCatalog,
  form: ExtensionInstall,
  writeRoles: string[],
  additional: string[],
) {
  const readRoles = [...new Set([...writeRoles, ...additional])];
  const choices = localApprovers(catalog, readRoles);
  return {
    ...form,
    readRoles,
    writeRoles,
    bindings: form.bindings.map((b) =>
      choices.some((p) => p.id === b.userId) ? b : { ...b, userId: '' },
    ),
  };
}
export function readyToCheck(catalog: StudioCatalog, form: ExtensionInstall) {
  const members = localApprovers(catalog, form.readRoles);
  return (
    !duplicateMember(form) &&
    !!form.writeRoles.length &&
    form.writeRoles.every(
      (code) =>
        form.readRoles.includes(code) &&
        catalog.roles.some((r) => r.code === code && r.canWrite),
    ) &&
    form.readRoles.every((code) =>
      catalog.roles.some((r) => r.code === code && r.canRead),
    ) &&
    form.bindings.every((b) => members.some((p) => p.id === b.userId))
  );
}

export function duplicateMember(form: ExtensionInstall) {
  return !!form.manifest.workflow?.stages.some((stage) => {
    const members = stage.reviewers
      .map((slot) => form.bindings.find((b) => b.slot === slot)?.userId)
      .filter(Boolean);
    return members.length !== new Set(members).size;
  });
}

export function reviewCandidates(catalog: StudioCatalog, roles: string[]) {
  return roles.length
    ? localApprovers(catalog, roles)
    : (catalog.approvers ?? []);
}
