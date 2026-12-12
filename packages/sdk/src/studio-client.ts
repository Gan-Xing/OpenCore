import type { SdkRequest } from './rbac-client';
import type {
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
    catalog: (token: string) =>
      request<StudioCatalog>(`${root}/catalog`, { token }),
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
