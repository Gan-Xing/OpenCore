import type { SdkRequest } from './rbac-client';
import type {
  ArchivePage,
  ArchiveQuery,
  ArchiveView,
  ImpactInput,
  ImpactReport,
  ProcurementInstall,
  ProcurementResult,
  StudioGrant,
  SubscriptionConfirm,
  SubscriptionList,
  SubscriptionPage,
  SubscriptionPause,
  SubscriptionRead,
  SubscriptionView,
  TrialInput,
  TrialResult,
  StudioNavigationItem,
  ReviewPlan,
  ExtensionInventory,
  ExtensionInstall,
  ExtensionRebind,
  ExtensionPreview,
  StudioFeatureUpdate,
  StudioReassign,
  SignalQuery,
  SignalPage,
  PivotInput,
  PivotResult,
  PivotDrill,
  StudioTemplateListing,
  StudioPublishTemplate,
  StudioTemplateItem,
  StudioTemplateFile,
  StudioTemplateRef,
  StudioInstallTemplate,
  StudioUpgradeTemplate,
  StudioModule,
  StudioCatalog,
  StudioVersion,
  StudioSave,
  StudioLifecycle,
  StudioRecord,
  StudioQuery,
  StudioPage,
  StudioCreateRow,
  StudioUpdateRow,
  StudioTransition,
  StudioImportInput,
  StudioImport,
  StudioExportInput,
  StudioFile,
  StudioReportInput,
  StudioResult,
} from '@opencore/contracts';

const root = '/tools/studio';
const path = (id: string): `/${string}` =>
  `${root}/modules/${encodeURIComponent(id)}`;
const row = (id: string, recordId: string): `/${string}` =>
  `${path(id)}/records/${encodeURIComponent(recordId)}`;

export function createStudioClient(request: SdkRequest) {
  return {
    impact: (token: string, body: ImpactInput) =>
      request<ImpactReport>(`${root}/extensions/impact`, {
        token,
        method: 'POST',
        body,
      }),
    installProcurement: (token: string, body: ProcurementInstall) =>
      request<ProcurementResult>(`${root}/templates/procurement`, {
        token,
        method: 'POST',
        body,
      }),
    trialApprovals: (token: string, moduleId: string, body: TrialInput) =>
      request<TrialResult>(`${path(moduleId)}/trials`, {
        token,
        method: 'POST',
        body,
      }),
    archivePivot: (token: string, moduleId: string, body: PivotInput) =>
      request<ArchiveView>(`${path(moduleId)}/archives`, {
        token,
        method: 'POST',
        body,
      }),
    archives: (token: string, moduleId: string, body: ArchiveQuery) =>
      request<ArchivePage>(`${path(moduleId)}/archives/search`, {
        token,
        method: 'POST',
        body,
      }),
    archive: (token: string, moduleId: string, id: string) =>
      request<ArchiveView>(
        `${path(moduleId)}/archives/${encodeURIComponent(id)}`,
        { token },
      ),
    exportArchive: (token: string, moduleId: string, id: string) =>
      request<StudioFile>(
        `${path(moduleId)}/archives/${encodeURIComponent(id)}/export`,
        { token, method: 'POST' },
      ),
    recalculateArchive: (token: string, moduleId: string, id: string) =>
      request<PivotResult>(
        `${path(moduleId)}/archives/${encodeURIComponent(id)}/recalculate`,
        { token, method: 'POST' },
      ),
    subscriptions: (token: string) =>
      request<SubscriptionList>(`${root}/subscriptions`, { token }),
    grantSubscription: (token: string, moduleId: string, body: StudioGrant) =>
      request<SubscriptionView>(`${path(moduleId)}/subscriptions/grant`, {
        token,
        method: 'POST',
        body,
      }),
    pauseSubscription: (
      token: string,
      moduleId: string,
      body: SubscriptionPause,
    ) =>
      request<SubscriptionView>(`${path(moduleId)}/subscriptions/pause`, {
        token,
        method: 'POST',
        body,
      }),
    pullSubscription: (
      token: string,
      moduleId: string,
      body: SubscriptionRead,
    ) =>
      request<SubscriptionPage>(`${path(moduleId)}/subscriptions/pull`, {
        token,
        method: 'POST',
        body,
      }),
    confirmSubscription: (
      token: string,
      moduleId: string,
      body: SubscriptionConfirm,
    ) =>
      request<SubscriptionConfirm>(`${path(moduleId)}/subscriptions/confirm`, {
        token,
        method: 'POST',
        body,
      }),
    extensions: (token: string) =>
      request<ExtensionInventory>(`${root}/extensions`, { token }),
    previewExtension: (token: string, body: ExtensionInstall) =>
      request<ExtensionPreview>(`${root}/extensions/preview`, {
        token,
        method: 'POST',
        body,
      }),
    installExtension: (token: string, body: ExtensionInstall) =>
      request<StudioModule>(`${root}/extensions/apply`, {
        token,
        method: 'POST',
        body,
      }),
    rebindExtension: (token: string, moduleId: string, body: ExtensionRebind) =>
      request<StudioModule>(`${path(moduleId)}/bindings`, {
        token,
        method: 'POST',
        body,
      }),
    setFeatures: (token: string, moduleId: string, body: StudioFeatureUpdate) =>
      request<StudioModule>(`${path(moduleId)}/features`, {
        token,
        method: 'POST',
        body,
      }),
    reviewPlan: (token: string, moduleId: string, id: string) =>
      request<ReviewPlan>(`${row(moduleId, id)}/review-plan`, { token }),
    reassign: (
      token: string,
      moduleId: string,
      id: string,
      body: StudioReassign,
    ) =>
      request<StudioRecord>(`${row(moduleId, id)}/reassign`, {
        token,
        method: 'POST',
        body,
      }),
    signals: (token: string, moduleId: string, body: SignalQuery) =>
      request<SignalPage>(`${path(moduleId)}/signals`, {
        token,
        method: 'POST',
        body,
      }),
    pivot: (token: string, moduleId: string, body: PivotInput) =>
      request<PivotResult>(`${path(moduleId)}/pivot`, {
        token,
        method: 'POST',
        body,
      }),
    pivotDrill: (token: string, moduleId: string, body: PivotDrill) =>
      request<StudioPage>(`${path(moduleId)}/pivot/drill`, {
        token,
        method: 'POST',
        body,
      }),
    pivotExport: (token: string, moduleId: string, body: PivotInput) =>
      request<StudioFile>(`${path(moduleId)}/pivot/export`, {
        token,
        method: 'POST',
        body,
      }),
    catalog: (token: string) =>
      request<StudioCatalog>(`${root}/catalog`, { token }),
    navigation: (token: string) =>
      request<StudioNavigationItem[]>(`${root}/navigation`, { token }),
    templates: (token: string) =>
      request<StudioTemplateListing[]>(`${root}/templates`, { token }),
    publishTemplate: (token: string, id: string, body: StudioPublishTemplate) =>
      request<StudioTemplateItem>(`${path(id)}/templates`, {
        token,
        method: 'POST',
        body,
      }),
    importTemplate: (token: string, body: StudioTemplateFile) =>
      request<StudioTemplateItem>(`${root}/templates/import`, {
        token,
        method: 'POST',
        body,
      }),
    exportTemplate: (token: string, body: StudioTemplateRef) =>
      request<StudioTemplateFile>(`${root}/templates/export`, {
        token,
        method: 'POST',
        body,
      }),
    installTemplate: (token: string, body: StudioInstallTemplate) =>
      request<StudioModule>(`${root}/templates/install`, {
        token,
        method: 'POST',
        body,
      }),
    upgradeTemplate: (token: string, id: string, body: StudioUpgradeTemplate) =>
      request<StudioModule>(`${path(id)}/upgrade`, {
        token,
        method: 'POST',
        body,
      }),
    save: (token: string, body: StudioSave) =>
      request<StudioModule>(`${root}/modules`, { token, method: 'POST', body }),
    versions: (token: string, id: string) =>
      request<StudioVersion[]>(`${path(id)}/versions`, { token }),
    lifecycle: (
      token: string,
      id: string,
      action: StudioLifecycle,
      revision: number,
    ) =>
      request<StudioModule>(`${path(id)}/lifecycle`, {
        token,
        method: 'POST',
        body: { action, revision },
      }),
    list: (token: string, id: string, query: StudioQuery = {}) =>
      request<StudioPage>(`${path(id)}/search`, {
        token,
        method: 'POST',
        body: query,
      }),
    get: (token: string, id: string, recordId: string) =>
      request<StudioRecord>(row(id, recordId), { token }),
    create: (token: string, id: string, body: StudioCreateRow) =>
      request<StudioRecord>(`${path(id)}/records`, {
        token,
        method: 'POST',
        body,
      }),
    update: (
      token: string,
      id: string,
      recordId: string,
      body: StudioUpdateRow,
    ) =>
      request<StudioRecord>(row(id, recordId), {
        token,
        method: 'PATCH',
        body,
      }),
    remove: (token: string, id: string, recordId: string, revision: number) =>
      request<{ deleted: true }>(
        `${row(id, recordId)}?revision=${encodeURIComponent(revision)}`,
        { token, method: 'DELETE' },
      ),
    transition: (
      token: string,
      id: string,
      recordId: string,
      body: StudioTransition,
    ) =>
      request<StudioRecord>(`${row(id, recordId)}/transition`, {
        token,
        method: 'POST',
        body,
      }),
    importSheet: (token: string, id: string, body: StudioImportInput) =>
      request<StudioImport>(`${path(id)}/import`, {
        token,
        method: 'POST',
        body,
      }),
    exportSheet: (token: string, id: string, body: StudioExportInput) =>
      request<StudioFile>(`${path(id)}/export`, {
        token,
        method: 'POST',
        body,
      }),
    report: (token: string, id: string, body: StudioReportInput) =>
      request<StudioResult>(`${path(id)}/report`, {
        token,
        method: 'POST',
        body,
      }),
  };
}
export type StudioClient = ReturnType<typeof createStudioClient>;
