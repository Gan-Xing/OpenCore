import {
  createCollaborationClient,
  createBusinessCommerceClient,
  createBusinessCoreClient,
  createBusinessLifecycleClient,
  createBusinessSalesClient,
  createIntegrationClient,
  createMonitoringClient,
  createOperationsClient,
  createRbacClient,
  createSystemManagementClient,
  createTenancyClient,
  createToolingClient,
  type ApprovalLiteQueryRequest,
  type ApprovalLiteSummary,
  type AssignRoleMenusRequest,
  type AssignRoleUsersRequest,
  type AssignBusinessPoolEntryRequest,
  type AreaDatasetActivationResultSummary,
  type AreaDatasetImportRequest,
  type AreaDatasetImportResultSummary,
  type AreaDatasetSummary,
  type AreaDatasetVersionListSummary,
  type AreaIpLookupRequest,
  type AreaIpLookupSummary,
  type AreaRegionFormatRequest,
  type AreaRegionFormatSummary,
  type AreaRegionListSummary,
  type AreaRegionQueryRequest,
  type AreaRegionSummary,
  type AreaRegionTreeListSummary,
  type AreaRegionTreeRequest,
  type AssignTicketRequest,
  type AssignTodoRequest,
  type BatchAssignTicketsRequest,
  type BatchTicketActionRequest,
  type AssignUserRolesRequest,
  type AuditLogBatchMutationSummary,
  type AuditLogCleanSummary,
  type AuditLogQueryRequest,
  type AuditLogSummary,
  type BatchDeleteAuditLogsRequest,
  type BatchDeleteDictItemsRequest,
  type BatchDeleteDictTypesRequest,
  type BatchDeleteLoginLogsRequest,
  type BatchDeleteUsersRequest,
  type BatchDeleteSystemConfigsRequest,
  type BatchDeleteSystemPostsRequest,
  type BatchKickOutSessionsRequest,
  type BatchKickOutSessionsResult,
  type BatchSetUserStatusRequest,
  type BatchUpdateDictItemStatusRequest,
  type BatchUpdateDictStatusRequest,
  type BatchUserMutationSummary,
  type CacheClearResultSummary,
  type CacheKeyDeleteResultSummary,
  type CacheKeyQueryRequest,
  type CacheKeySummary,
  type CacheNameList,
  type CacheValueSummary,
  type CleanAuditLogsRequest,
  type ClaimQueuedJobsRequest,
  type ClaimBusinessPoolEntryRequest,
  type ChangeTicketStatusRequest,
  type ChangeBusinessLifecycleStageRequest,
  type ChangeBusinessOpportunityStageRequest,
  type CancelBusinessTaskRequest,
  type CompleteBusinessTaskRequest,
  type ConvertBusinessLeadRequest,
  type ConvertBusinessLeadResult,
  type CreateTenantPlanRequest,
  type CreateTenantMemberRequest,
  type CreateTenantRequest,
  type CreateExportPreviewRequest,
  type CreateDictItemRequest,
  type CreateDictTypeRequest,
  type CreateFileAssetRequest,
  type CreateMenuRequest,
  type CreatePermissionRequest,
  type DispatchDueJobsRequest,
  type CreateRoleRequest,
  type CreateSystemConfigRequest,
  type CreateUserRequest,
  type ClearCacheRequest,
  type CollaborationDeleteResult,
  type CollaborationSummary,
  type CreateApprovalLiteRequest,
  type CreateBusinessAttachmentRequest,
  type CreateBusinessContractRequest,
  type CreateBusinessContactRequest,
  type CreateBusinessCustomerRequest,
  type CreateBusinessFollowUpRequest,
  type CreateBusinessLeadRequest,
  type CreateBusinessOpportunityRequest,
  type CreateBusinessProductRequest,
  type CreateBusinessQuoteRequest,
  type CreateBusinessReceivableRequest,
  type CreateBusinessTagRequest,
  type CreateBusinessTaskRequest,
  type EnterBusinessPoolRequest,
  type CreateMessageRequest,
  type CreateNoticeRequest,
  type CreateTicketAttachmentRequest,
  type CreateTicketCategoryRequest,
  type CreateTicketCommentRequest,
  type CreateTicketRequest,
  type CreateTodoRequest,
  type DecideApprovalLiteRequest,
  type DeleteCacheKeyRequest,
  type BusinessActivityPage,
  type BusinessAttachmentPage,
  type BusinessAttachmentSummary,
  type BusinessAuditEventPage,
  type BusinessAuditEventSummary,
  type BusinessCommerceExportPreview,
  type BusinessCommerceExportQueryRequest,
  type BusinessCommerceSummary,
  type BusinessContractPage,
  type BusinessContractQueryRequest,
  type BusinessContractSummary,
  type BusinessContactPage,
  type BusinessContactQueryRequest,
  type BusinessContactSummary,
  type BusinessCustomerPage,
  type BusinessCustomerQueryRequest,
  type BusinessCustomerSummary,
  type BusinessDeleteResult,
  type BusinessExportPreview,
  type BusinessExportQueryRequest,
  type BusinessFollowUpPage,
  type BusinessFollowUpSummary,
  type BusinessLeadPage,
  type BusinessLeadQueryRequest,
  type BusinessLeadSummary,
  type BusinessLifecycleCustomerPage,
  type BusinessLifecycleCustomerQueryRequest,
  type BusinessLifecycleCustomerSummary,
  type BusinessLifecycleEventPage,
  type BusinessLifecycleEventQueryRequest,
  type BusinessLifecycleExportPreview,
  type BusinessLifecycleExportQueryRequest,
  type BusinessLifecycleSummary,
  type BusinessLifecycleTimelinePage,
  type BusinessOpportunityPage,
  type BusinessOpportunityQueryRequest,
  type BusinessOpportunitySummary,
  type BusinessOwnerTransferPage,
  type BusinessOwnerTransferSummary,
  type BusinessPoolEntryPage,
  type BusinessPoolEntryQueryRequest,
  type BusinessPoolEntrySummary,
  type BusinessProductPage,
  type BusinessProductQueryRequest,
  type BusinessProductSummary,
  type BusinessQuotePage,
  type BusinessQuoteQueryRequest,
  type BusinessQuoteSummary,
  type BusinessReceivablePage,
  type BusinessReceivableQueryRequest,
  type BusinessReceivableSummary,
  type BusinessSummary,
  type BusinessTagPage,
  type BusinessTagQueryRequest,
  type BusinessTagSummary,
  type BusinessActivityQueryRequest,
  type BusinessTargetQueryRequest,
  type BusinessTaskPage,
  type BusinessTaskQueryRequest,
  type BusinessTaskSummary,
  type BusinessAssignmentEventPage,
  type BusinessAssignmentEventQueryRequest,
  type BusinessDuplicateGroupPage,
  type SalesExportPreview,
  type SalesExportQueryRequest,
  type OpenForgeApplyDryRunRequest,
  type OpenForgeApplyDryRunSummary,
  type OpenForgeDiffSummary,
  type OpenForgeDoctorSummary,
  type OpenForgeManifestDetailSummary,
  type OpenForgeManifestListSummary,
  type OpenForgeManifestPreviewRequest,
  type OpenForgePlanSummary,
  type OpenForgePreflightSummary,
  type OpenForgeRollbackDryRunRequest,
  type OpenForgeRollbackDryRunSummary,
  type OpenForgeSchemaRequest,
  type OpenForgeStatusSummary,
  type OpenApiDriftStatus,
  type ImportDictsRequest,
  type ImportUsersRequest,
  type CreateSystemDeptRequest,
  type CreateSystemNoticeFromTemplateRequest,
  type CreateSystemNoticeRequest,
  type CreateSystemNoticeTemplateRequest,
  type CreateSystemPostRequest,
  type MenuSummary,
  type PermissionSummary,
  type RbacExportPreview,
  type RbacDeleteResult,
  type ReassignBusinessTaskRequest,
  type RenderSystemNoticeTemplateRequest,
  type RescheduleBusinessTaskRequest,
  type RotateSystemConfigSecretRequest,
  type RotateSystemConfigVaultKeyRequest,
  type RoleMenuAssignmentSummary,
  type RoleMutationSummary,
  type RoleUserAssignmentSummary,
  type RoleSummary,
  type SetRoleStatusRequest,
  type SystemStatusSummary,
  type TenancyFoundationSummary,
  type TenantMemberDeleteResultSummary,
  type TenantMemberPageSummary,
  type TenantMemberQueryRequest,
  type TenantMemberSummary,
  type TenantPlanDeleteResultSummary,
  type TenantPlanPageSummary,
  type TenantPlanQueryRequest,
  type TenantPlanSummary,
  type TenantPageSummary,
  type TenantQueryRequest,
  type TenantSummary,
  type DictBatchMutationSummary,
  type DictCacheRefreshSummary,
  type DictDataOptionQueryRequest,
  type DictDataOptionSummary,
  type DictDeleteMutationSummary,
  type DictImportResultSummary,
  type DictImportTemplateSummary,
  type DictItemBatchMutationSummary,
  type DictItemDeleteMutationSummary,
  type DictItemQueryRequest,
  type DictItemSummary,
  type DictTranslationResultSummary,
  type DictTypeQueryRequest,
  type DictTypeSummary,
  type ExportPreview,
  type CurrentPageExportProtocolSummary,
  type ExportPlanSummary,
  type TranslateDictValuesRequest,
  type SystemConfigSummary,
  type SystemConfigBatchMutationSummary,
  type SystemConfigCacheRefreshSummary,
  type SystemConfigEnvironmentOverrideSummary,
  type SystemConfigSecretVersionSummary,
  type SystemConfigVaultKeyRotationSummary,
  type SystemConfigVaultStatusSummary,
  type SystemConfigValueSummary,
  type SystemDeptOptionSummary,
  type SystemDeptOrderMutationSummary,
  type SystemDeptQueryRequest,
  type SystemDeptSummary,
  type SystemDeptTreeSummary,
  type FileAssetSummary,
  type FailOutboxMessageRequest,
  type IntegrationDesignSummary,
  type IntegrationOutboxQueryRequest,
  type IntegrationProviderAuditLogSummary,
  type IntegrationProviderDiagnosticsSummary,
  type IntegrationProviderHealthAuditSummary,
  type IntegrationProviderSummary,
  type IntegrationProviderTestResult,
  type IntegrationOutboxSummary,
  type IntegrationOutboxProcessResult,
  type IntegrationOutboxScheduleResult,
  type IntegrationOutboxTestResult,
  type IntegrationTemplateQueryRequest,
  type IntegrationTemplateSummary,
  type OAuthCallbackAuditSummary,
  type OAuthCallbackContractSummary,
  type OAuthFlowSummary,
  type OAuthProfileAccountSummary,
  type OAuthProfileProviderSummary,
  type OAuthTokenInventorySummary,
  type OAuthTokenQueryRequest,
  type OAuthTokenSummary,
  type PublishWebSocketRuntimeEventRequest,
  type PreviewTemplateRequest,
  type RevokeOAuthTokenRequest,
  type StartOAuthProfileFlowRequest,
  type TemplatePreviewSummary,
  type TestOutboxMessageRequest,
  type WebSocketRuntimeDiagnosticsSummary,
  type WebSocketRuntimeEventSummary,
  type IpLocationLookupSummary,
  type IpLocationProviderStatusSummary,
  type CleanJobRunLogsRequest,
  type JobDefinitionSummary,
  type JobQueryRequest,
  type JobRegistryEntrySummary,
  type JobRunCleanSummary,
  type JobRunLogSummary,
  type JobRunQueryRequest,
  type LoginLogQueryRequest,
  type LoginLogBatchMutationSummary,
  type LoginLogCleanSummary,
  type LoginLogSummary,
  type PageResponse,
  type LoginUnlockSummary,
  type MarkSystemNoticesReadRequest,
  type MessageQueryRequest,
  type MessageSummary,
  type NoticeQueryRequest,
  type NoticeSummary,
  type KickOutSessionRequest,
  type ListUsersRequest,
  type OnlineUserQueryRequest,
  type OnlineUserSessionSummary,
  type OnlineUserSummary,
  type CleanExpiredOnlineUserSessionsResult,
  type OperationsSummary,
  type SystemNoticeQueryRequest,
  type QueueControlResultSummary,
  type QueueStatusList,
  type SchedulerDispatchResultSummary,
  type SchedulerWorkerResultSummary,
  type VersionInfoSummary,
  type SystemNoticeInboxQueryRequest,
  type SystemNoticeInboxSummary,
  type SystemNoticeDeliveryQueryRequest,
  type SystemNoticeDeliveryChannel,
  type SystemNoticeDeliveryExecutionSummary,
  type SystemNoticeDeliverySummary,
  type SystemNoticeDispatchSummary,
  type SystemNoticeReadMutationSummary,
  type SystemNoticeReadUserSummary,
  type SystemNoticeReadUsersQueryRequest,
  type SystemNoticeSummary,
  type SystemNoticeTemplateOptionSummary,
  type SystemNoticeTemplateQueryRequest,
  type SystemNoticeTemplateRenderSummary,
  type SystemNoticeTemplateSummary,
  type SystemNoticeTemplateTestSendSummary,
  type SystemNoticeUnreadCountSummary,
  type SystemPostBatchMutationSummary,
  type SystemPostOptionSummary,
  type SystemPostOrderMutationSummary,
  type SystemPostQueryRequest,
  type SystemPostSummary,
  type TicketActionRequest,
  type TicketBatchMutationSummary,
  type TicketCategoryQueryRequest,
  type TicketCategorySummary,
  type TicketDashboardSummary,
  type TicketExportPreview,
  type TicketPage,
  type TicketQueryRequest,
  type ReportDefinitionPage,
  type ReportDefinitionSummary,
  type ReportQueryRequest,
  type TicketSlaReminderSummary,
  type TicketSummary,
  type TicketTransitionExportQueryRequest,
  type TodoActionRequest,
  type TodoQueryRequest,
  type TodoSummary,
  type UpdateTicketCategoryRequest,
  type UpdateTicketRequest,
  type ResetUserPasswordRequest,
  type ScheduleOutboxRequest,
  type SetUserStatusRequest,
  type TestSystemNoticeTemplateRequest,
  type TriggerJobRequest,
  type UnbindOAuthProfileAccountRequest,
  type UpdateSystemDeptRequest,
  type UpdateSystemDeptOrderRequest,
  type UpdateDictItemRequest,
  type UpdateDictTypeRequest,
  type UpdateFileAssetRequest,
  type UpdateSystemConfigRequest,
  type UpsertSystemConfigEnvironmentOverrideRequest,
  type UpdateSystemNoticeRequest,
  type UpdateSystemNoticeTemplateRequest,
  type UpdateSystemPostOrderRequest,
  type UpdateSystemPostRequest,
  type UploadFileAssetRequest,
  type UpdateTenantMemberRequest,
  type UpdateMenuRequest,
  type UpdatePermissionRequest,
  type UpdateRoleRequest,
  type UserSummary,
  type UserOptionSummary,
  type UserPageSummary,
  type UserMutationSummary,
  type UserRoleAssignmentSummary,
  type SetTenantStatusRequest,
  type UpdateTenantPlanRequest,
  type UpdateTenantRequest,
  type UpdateUserRequest,
  type TransferBusinessOwnerRequest,
  type RecordBusinessReceivablePaymentRequest,
  type RecycleBusinessPoolEntryRequest,
  type UpdateTenantMemberAssignmentsRequest,
  type UpdateBusinessContractRequest,
  type UpdateBusinessContactRequest,
  type UpdateBusinessCustomerRequest,
  type UpdateBusinessLeadRequest,
  type UpdateBusinessOpportunityRequest,
  type UpdateBusinessProductRequest,
  type UpdateBusinessQuoteRequest,
  type UpdateBusinessReceivableRequest,
  type UpdateBusinessTagRequest,
  type UserImportResultSummary,
  type UserImportTemplateSummary,
} from '@opencore/sdk';
import { getRequiredAdminToken, opencoreSdkRequest } from './client';

const rbacClient = createRbacClient(opencoreSdkRequest);
const collaborationClient = createCollaborationClient(opencoreSdkRequest);
const businessCommerceClient = createBusinessCommerceClient(opencoreSdkRequest);
const businessCoreClient = createBusinessCoreClient(opencoreSdkRequest);
const businessLifecycleClient =
  createBusinessLifecycleClient(opencoreSdkRequest);
const businessSalesClient = createBusinessSalesClient(opencoreSdkRequest);
const integrationClient = createIntegrationClient(opencoreSdkRequest);
const monitoringClient = createMonitoringClient(opencoreSdkRequest);
const operationsClient = createOperationsClient(opencoreSdkRequest);
const systemManagementClient = createSystemManagementClient(opencoreSdkRequest);
const tenancyClient = createTenancyClient(opencoreSdkRequest);
const toolingClient = createToolingClient(opencoreSdkRequest);

export function getOpenCoreOpenApiDriftStatus(): Promise<OpenApiDriftStatus> {
  return toolingClient.getOpenApiDriftStatus(getRequiredAdminToken());
}

export function getOpenCoreTenancyFoundation(): Promise<TenancyFoundationSummary> {
  return tenancyClient.getFoundationSummary(getRequiredAdminToken());
}

export function listOpenCoreTenants(): Promise<readonly TenantSummary[]> {
  return tenancyClient.listTenants(getRequiredAdminToken());
}

export function listOpenCoreTenantPage(
  query?: TenantQueryRequest,
): Promise<TenantPageSummary> {
  return tenancyClient.listTenantsPage(getRequiredAdminToken(), query);
}

export function createOpenCoreTenant(
  body: CreateTenantRequest,
): Promise<TenantSummary> {
  return tenancyClient.createTenant(getRequiredAdminToken(), body);
}

export function updateOpenCoreTenant(
  tenantId: string,
  body: UpdateTenantRequest,
): Promise<TenantSummary> {
  return tenancyClient.updateTenant(getRequiredAdminToken(), tenantId, body);
}

export function setOpenCoreTenantStatus(
  tenantId: string,
  body: SetTenantStatusRequest,
): Promise<TenantSummary> {
  return tenancyClient.setTenantStatus(getRequiredAdminToken(), tenantId, body);
}

export function listOpenCoreTenantPlans(): Promise<
  readonly TenantPlanSummary[]
> {
  return tenancyClient.listTenantPlans(getRequiredAdminToken());
}

export function listOpenCoreTenantPlanPage(
  query?: TenantPlanQueryRequest,
): Promise<TenantPlanPageSummary> {
  return tenancyClient.listTenantPlansPage(getRequiredAdminToken(), query);
}

export function createOpenCoreTenantPlan(
  body: CreateTenantPlanRequest,
): Promise<TenantPlanSummary> {
  return tenancyClient.createTenantPlan(getRequiredAdminToken(), body);
}

export function updateOpenCoreTenantPlan(
  planId: string,
  body: UpdateTenantPlanRequest,
): Promise<TenantPlanSummary> {
  return tenancyClient.updateTenantPlan(getRequiredAdminToken(), planId, body);
}

export function deleteOpenCoreTenantPlan(
  planId: string,
): Promise<TenantPlanDeleteResultSummary> {
  return tenancyClient.deleteTenantPlan(getRequiredAdminToken(), planId);
}

export function listOpenCoreTenantControlMembers(
  tenantId: string,
): Promise<readonly TenantMemberSummary[]> {
  return tenancyClient.listTenantMembers(getRequiredAdminToken(), tenantId);
}

export function listOpenCoreTenantControlMemberPage(
  tenantId: string,
  query?: TenantMemberQueryRequest,
): Promise<TenantMemberPageSummary> {
  return tenancyClient.listTenantMembersPage(
    getRequiredAdminToken(),
    tenantId,
    query,
  );
}

export function createOpenCoreTenantMember(
  tenantId: string,
  body: CreateTenantMemberRequest,
): Promise<TenantMemberSummary> {
  return tenancyClient.createTenantMember(
    getRequiredAdminToken(),
    tenantId,
    body,
  );
}

export function updateOpenCoreTenantMember(
  tenantId: string,
  membershipId: string,
  body: UpdateTenantMemberRequest,
): Promise<TenantMemberSummary> {
  return tenancyClient.updateTenantMember(
    getRequiredAdminToken(),
    tenantId,
    membershipId,
    body,
  );
}

export function removeOpenCoreTenantMember(
  tenantId: string,
  membershipId: string,
): Promise<TenantMemberDeleteResultSummary> {
  return tenancyClient.removeTenantMember(
    getRequiredAdminToken(),
    tenantId,
    membershipId,
  );
}

export function listOpenCoreTenantMembers(): Promise<
  readonly TenantMemberSummary[]
> {
  return tenancyClient.listMembers(getRequiredAdminToken());
}

export function listOpenCoreTenantMemberPage(
  query?: TenantMemberQueryRequest,
): Promise<TenantMemberPageSummary> {
  return tenancyClient.listMembersPage(getRequiredAdminToken(), query);
}

export function updateOpenCoreTenantMemberAssignments(
  membershipId: string,
  body: UpdateTenantMemberAssignmentsRequest,
): Promise<TenantMemberSummary> {
  return tenancyClient.updateMemberAssignments(
    getRequiredAdminToken(),
    membershipId,
    body,
  );
}

export function getOpenCoreExportProtocol(): Promise<CurrentPageExportProtocolSummary> {
  return toolingClient.getExportProtocol(getRequiredAdminToken());
}

export function createOpenCoreExportPreview(
  body: CreateExportPreviewRequest,
): Promise<ExportPlanSummary> {
  return toolingClient.createExportPreview(getRequiredAdminToken(), body);
}

export function getOpenCoreCollaborationSummary(): Promise<CollaborationSummary> {
  return collaborationClient.getSummary(getRequiredAdminToken());
}

export async function listOpenCoreMessages(
  query?: MessageQueryRequest,
): Promise<MessageSummary[]> {
  const page = await collaborationClient.listMessages(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreMessage(id: string): Promise<MessageSummary> {
  return collaborationClient.getMessage(getRequiredAdminToken(), id);
}

export function createOpenCoreMessage(
  body: CreateMessageRequest,
): Promise<MessageSummary> {
  return collaborationClient.createMessage(getRequiredAdminToken(), body);
}

export function markOpenCoreMessageRead(id: string): Promise<MessageSummary> {
  return collaborationClient.markMessageRead(getRequiredAdminToken(), id);
}

export function archiveOpenCoreMessage(id: string): Promise<MessageSummary> {
  return collaborationClient.archiveMessage(getRequiredAdminToken(), id);
}

export function deleteOpenCoreMessage(
  id: string,
): Promise<CollaborationDeleteResult> {
  return collaborationClient.deleteMessage(getRequiredAdminToken(), id);
}

export async function listOpenCoreNotices(
  query?: NoticeQueryRequest,
): Promise<NoticeSummary[]> {
  const page = await collaborationClient.listNotices(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreNotice(id: string): Promise<NoticeSummary> {
  return collaborationClient.getNotice(getRequiredAdminToken(), id);
}

export function createOpenCoreNotice(
  body: CreateNoticeRequest,
): Promise<NoticeSummary> {
  return collaborationClient.createNotice(getRequiredAdminToken(), body);
}

export function markOpenCoreNoticeRead(id: string): Promise<NoticeSummary> {
  return collaborationClient.markNoticeRead(getRequiredAdminToken(), id);
}

export function publishOpenCoreNotice(id: string): Promise<NoticeSummary> {
  return collaborationClient.publishNotice(getRequiredAdminToken(), id);
}

export function archiveOpenCoreNotice(id: string): Promise<NoticeSummary> {
  return collaborationClient.archiveNotice(getRequiredAdminToken(), id);
}

export async function listOpenCoreTodos(
  query?: TodoQueryRequest,
): Promise<TodoSummary[]> {
  const page = await collaborationClient.listTodos(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreTodo(id: string): Promise<TodoSummary> {
  return collaborationClient.getTodo(getRequiredAdminToken(), id);
}

export function createOpenCoreTodo(
  body: CreateTodoRequest,
): Promise<TodoSummary> {
  return collaborationClient.createTodo(getRequiredAdminToken(), body);
}

export function assignOpenCoreTodo(
  id: string,
  body: AssignTodoRequest,
): Promise<TodoSummary> {
  return collaborationClient.assignTodo(getRequiredAdminToken(), id, body);
}

export function completeOpenCoreTodo(
  id: string,
  body: TodoActionRequest,
): Promise<TodoSummary> {
  return collaborationClient.completeTodo(getRequiredAdminToken(), id, body);
}

export function cancelOpenCoreTodo(
  id: string,
  body: TodoActionRequest,
): Promise<TodoSummary> {
  return collaborationClient.cancelTodo(getRequiredAdminToken(), id, body);
}

export async function listOpenCoreTicketCategories(
  query?: TicketCategoryQueryRequest,
): Promise<TicketCategorySummary[]> {
  const page = await collaborationClient.listTicketCategories(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function createOpenCoreTicketCategory(
  body: CreateTicketCategoryRequest,
): Promise<TicketCategorySummary> {
  return collaborationClient.createTicketCategory(
    getRequiredAdminToken(),
    body,
  );
}

export function updateOpenCoreTicketCategory(
  id: string,
  body: UpdateTicketCategoryRequest,
): Promise<TicketCategorySummary> {
  return collaborationClient.updateTicketCategory(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function getOpenCoreReportDefinitionPage(
  query: ReportQueryRequest,
): Promise<ReportDefinitionPage> {
  return operationsClient.listReports(getRequiredAdminToken(), query);
}

export function getOpenCoreReportDefinition(
  code: string,
): Promise<ReportDefinitionSummary> {
  return operationsClient.getReport(getRequiredAdminToken(), code);
}

export function getOpenCoreTicketPage(
  query: TicketQueryRequest,
): Promise<TicketPage> {
  return collaborationClient.listTickets(getRequiredAdminToken(), query);
}

export async function listOpenCoreTickets(
  query?: TicketQueryRequest,
): Promise<TicketSummary[]> {
  const page = await getOpenCoreTicketPage({
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreTicketDashboardSummary(): Promise<TicketDashboardSummary> {
  return collaborationClient.getTicketDashboardSummary(getRequiredAdminToken());
}

export function exportOpenCoreTickets(
  query?: TicketQueryRequest,
): Promise<TicketExportPreview> {
  return collaborationClient.exportTickets(getRequiredAdminToken(), query);
}

export function exportOpenCoreTicketTransitions(
  query?: TicketTransitionExportQueryRequest,
): Promise<TicketExportPreview> {
  return collaborationClient.exportTicketTransitions(
    getRequiredAdminToken(),
    query,
  );
}

export function getOpenCoreTicket(id: string): Promise<TicketSummary> {
  return collaborationClient.getTicket(getRequiredAdminToken(), id);
}

export function createOpenCoreTicket(
  body: CreateTicketRequest,
): Promise<TicketSummary> {
  return collaborationClient.createTicket(getRequiredAdminToken(), body);
}

export function updateOpenCoreTicket(
  id: string,
  body: UpdateTicketRequest,
): Promise<TicketSummary> {
  return collaborationClient.updateTicket(getRequiredAdminToken(), id, body);
}

export function assignOpenCoreTicket(
  id: string,
  body: AssignTicketRequest,
): Promise<TicketSummary> {
  return collaborationClient.assignTicket(getRequiredAdminToken(), id, body);
}

export function changeOpenCoreTicketStatus(
  id: string,
  body: ChangeTicketStatusRequest,
): Promise<TicketSummary> {
  return collaborationClient.changeTicketStatus(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function closeOpenCoreTicket(
  id: string,
  body: TicketActionRequest,
): Promise<TicketSummary> {
  return collaborationClient.closeTicket(getRequiredAdminToken(), id, body);
}

export function reopenOpenCoreTicket(
  id: string,
  body: TicketActionRequest,
): Promise<TicketSummary> {
  return collaborationClient.reopenTicket(getRequiredAdminToken(), id, body);
}

export function addOpenCoreTicketComment(
  id: string,
  body: CreateTicketCommentRequest,
): Promise<TicketSummary> {
  return collaborationClient.addTicketComment(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function addOpenCoreTicketAttachment(
  id: string,
  body: CreateTicketAttachmentRequest,
): Promise<TicketSummary> {
  return collaborationClient.addTicketAttachment(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function sendOpenCoreTicketSlaReminders(): Promise<TicketSlaReminderSummary> {
  return collaborationClient.sendTicketSlaReminders(getRequiredAdminToken());
}

export function batchAssignOpenCoreTickets(
  body: BatchAssignTicketsRequest,
): Promise<TicketBatchMutationSummary> {
  return collaborationClient.batchAssignTickets(getRequiredAdminToken(), body);
}

export function batchCloseOpenCoreTickets(
  body: BatchTicketActionRequest,
): Promise<TicketBatchMutationSummary> {
  return collaborationClient.batchCloseTickets(getRequiredAdminToken(), body);
}

export function batchArchiveOpenCoreTickets(
  body: BatchTicketActionRequest,
): Promise<TicketBatchMutationSummary> {
  return collaborationClient.batchArchiveTickets(getRequiredAdminToken(), body);
}

export function archiveOpenCoreTicket(
  id: string,
): Promise<CollaborationDeleteResult> {
  return collaborationClient.archiveTicket(getRequiredAdminToken(), id);
}

export function getOpenCoreBusinessSummary(): Promise<BusinessSummary> {
  return businessSalesClient.getSummary(getRequiredAdminToken());
}

export function pageOpenCoreBusinessTags(
  query?: BusinessTagQueryRequest,
): Promise<BusinessTagPage> {
  return businessCoreClient.listTags(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessTags(
  query?: BusinessTagQueryRequest,
): Promise<BusinessTagSummary[]> {
  const page = await pageOpenCoreBusinessTags(query);
  return [...page.items];
}

export function createOpenCoreBusinessTag(
  body: CreateBusinessTagRequest,
): Promise<BusinessTagSummary> {
  return businessCoreClient.createTag(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessTag(
  id: string,
  body: UpdateBusinessTagRequest,
): Promise<BusinessTagSummary> {
  return businessCoreClient.updateTag(getRequiredAdminToken(), id, body);
}

export function pageOpenCoreBusinessLeads(
  query?: BusinessLeadQueryRequest,
): Promise<BusinessLeadPage> {
  return businessSalesClient.listLeads(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessLeads(
  query?: BusinessLeadQueryRequest,
): Promise<BusinessLeadSummary[]> {
  const page = await pageOpenCoreBusinessLeads(query);
  return [...page.items];
}

export function getOpenCoreBusinessLead(
  id: string,
): Promise<BusinessLeadSummary> {
  return businessSalesClient.getLead(getRequiredAdminToken(), id);
}

export function createOpenCoreBusinessLead(
  body: CreateBusinessLeadRequest,
): Promise<BusinessLeadSummary> {
  return businessSalesClient.createLead(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessLead(
  id: string,
  body: UpdateBusinessLeadRequest,
): Promise<BusinessLeadSummary> {
  return businessSalesClient.updateLead(getRequiredAdminToken(), id, body);
}

export function convertOpenCoreBusinessLead(
  id: string,
  body: ConvertBusinessLeadRequest,
): Promise<ConvertBusinessLeadResult> {
  return businessSalesClient.convertLead(getRequiredAdminToken(), id, body);
}

export function transferOpenCoreBusinessLeadOwner(
  id: string,
  body: TransferBusinessOwnerRequest,
): Promise<BusinessLeadSummary> {
  return businessSalesClient.transferLeadOwner(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function archiveOpenCoreBusinessLead(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessSalesClient.archiveLead(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessCustomers(
  query?: BusinessCustomerQueryRequest,
): Promise<BusinessCustomerPage> {
  return businessCoreClient.listCustomers(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessCustomers(
  query?: BusinessCustomerQueryRequest,
): Promise<BusinessCustomerSummary[]> {
  const page = await pageOpenCoreBusinessCustomers(query);
  return [...page.items];
}

export function getOpenCoreBusinessCustomer(
  id: string,
): Promise<BusinessCustomerSummary> {
  return businessCoreClient.getCustomer(getRequiredAdminToken(), id);
}

export function createOpenCoreBusinessCustomer(
  body: CreateBusinessCustomerRequest,
): Promise<BusinessCustomerSummary> {
  return businessCoreClient.createCustomer(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessCustomer(
  id: string,
  body: UpdateBusinessCustomerRequest,
): Promise<BusinessCustomerSummary> {
  return businessCoreClient.updateCustomer(getRequiredAdminToken(), id, body);
}

export function transferOpenCoreBusinessCustomerOwner(
  id: string,
  body: TransferBusinessOwnerRequest,
): Promise<BusinessCustomerSummary> {
  return businessCoreClient.transferCustomerOwner(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function archiveOpenCoreBusinessCustomer(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCoreClient.archiveCustomer(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessContacts(
  query?: BusinessContactQueryRequest,
): Promise<BusinessContactPage> {
  return businessCoreClient.listContacts(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessContacts(
  query?: BusinessContactQueryRequest,
): Promise<BusinessContactSummary[]> {
  const page = await pageOpenCoreBusinessContacts(query);
  return [...page.items];
}

export function getOpenCoreBusinessContact(
  id: string,
): Promise<BusinessContactSummary> {
  return businessCoreClient.getContact(getRequiredAdminToken(), id);
}

export function createOpenCoreBusinessContact(
  body: CreateBusinessContactRequest,
): Promise<BusinessContactSummary> {
  return businessCoreClient.createContact(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessContact(
  id: string,
  body: UpdateBusinessContactRequest,
): Promise<BusinessContactSummary> {
  return businessCoreClient.updateContact(getRequiredAdminToken(), id, body);
}

export function archiveOpenCoreBusinessContact(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCoreClient.archiveContact(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessOpportunities(
  query?: BusinessOpportunityQueryRequest,
): Promise<BusinessOpportunityPage> {
  return businessSalesClient.listOpportunities(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessOpportunities(
  query?: BusinessOpportunityQueryRequest,
): Promise<BusinessOpportunitySummary[]> {
  const page = await pageOpenCoreBusinessOpportunities(query);
  return [...page.items];
}

export function pageOpenCoreBusinessActivities(
  query?: BusinessActivityQueryRequest,
): Promise<BusinessActivityPage> {
  return businessCoreClient.listActivities(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function getOpenCoreBusinessOpportunity(
  id: string,
): Promise<BusinessOpportunitySummary> {
  return businessSalesClient.getOpportunity(getRequiredAdminToken(), id);
}

export function createOpenCoreBusinessOpportunity(
  body: CreateBusinessOpportunityRequest,
): Promise<BusinessOpportunitySummary> {
  return businessSalesClient.createOpportunity(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessOpportunity(
  id: string,
  body: UpdateBusinessOpportunityRequest,
): Promise<BusinessOpportunitySummary> {
  return businessSalesClient.updateOpportunity(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function changeOpenCoreBusinessOpportunityStage(
  id: string,
  body: ChangeBusinessOpportunityStageRequest,
): Promise<BusinessOpportunitySummary> {
  return businessSalesClient.changeOpportunityStage(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function transferOpenCoreBusinessOpportunityOwner(
  id: string,
  body: TransferBusinessOwnerRequest,
): Promise<BusinessOpportunitySummary> {
  return businessSalesClient.transferOpportunityOwner(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function archiveOpenCoreBusinessOpportunity(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessSalesClient.archiveOpportunity(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessFollowUps(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessFollowUpPage> {
  return businessCoreClient.listFollowUps(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessFollowUps(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessFollowUpSummary[]> {
  const page = await pageOpenCoreBusinessFollowUps(query);
  return [...page.items];
}

export function createOpenCoreBusinessFollowUp(
  body: CreateBusinessFollowUpRequest,
): Promise<BusinessFollowUpSummary> {
  return businessCoreClient.createFollowUp(getRequiredAdminToken(), body);
}

export function pageOpenCoreBusinessTasks(
  query?: BusinessTaskQueryRequest,
): Promise<BusinessTaskPage> {
  return businessCoreClient.listTasks(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessTasks(
  query?: BusinessTaskQueryRequest,
): Promise<BusinessTaskSummary[]> {
  const page = await pageOpenCoreBusinessTasks(query);
  return [...page.items];
}

export function createOpenCoreBusinessTask(
  body: CreateBusinessTaskRequest,
): Promise<BusinessTaskSummary> {
  return businessCoreClient.createTask(getRequiredAdminToken(), body);
}

export function completeOpenCoreBusinessTask(
  id: string,
  body: CompleteBusinessTaskRequest,
): Promise<BusinessTaskSummary> {
  return businessCoreClient.completeTask(getRequiredAdminToken(), id, body);
}

export function reassignOpenCoreBusinessTask(
  id: string,
  body: ReassignBusinessTaskRequest,
): Promise<BusinessTaskSummary> {
  return businessCoreClient.reassignTask(getRequiredAdminToken(), id, body);
}

export function rescheduleOpenCoreBusinessTask(
  id: string,
  body: RescheduleBusinessTaskRequest,
): Promise<BusinessTaskSummary> {
  return businessCoreClient.rescheduleTask(getRequiredAdminToken(), id, body);
}

export function cancelOpenCoreBusinessTask(
  id: string,
  body: CancelBusinessTaskRequest,
): Promise<BusinessTaskSummary> {
  return businessCoreClient.cancelTask(getRequiredAdminToken(), id, body);
}

export function pageOpenCoreBusinessAttachments(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessAttachmentPage> {
  return businessCoreClient.listAttachments(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessAttachments(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessAttachmentSummary[]> {
  const page = await pageOpenCoreBusinessAttachments(query);
  return [...page.items];
}

export function createOpenCoreBusinessAttachment(
  body: CreateBusinessAttachmentRequest,
): Promise<BusinessAttachmentSummary> {
  return businessCoreClient.createAttachment(getRequiredAdminToken(), body);
}

export function pageOpenCoreBusinessOwnerTransfers(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessOwnerTransferPage> {
  return businessCoreClient.listOwnerTransfers(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessOwnerTransfers(
  query?: BusinessTargetQueryRequest,
): Promise<BusinessOwnerTransferSummary[]> {
  const page = await pageOpenCoreBusinessOwnerTransfers(query);
  return [...page.items];
}

export function pageOpenCoreBusinessAuditEvents(
  query?: BusinessActivityQueryRequest,
): Promise<BusinessAuditEventPage> {
  return businessCoreClient.listAuditEvents(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessAuditEvents(
  query?: BusinessActivityQueryRequest,
): Promise<BusinessAuditEventSummary[]> {
  const page = await pageOpenCoreBusinessAuditEvents(query);
  return [...page.items];
}

export function exportOpenCoreBusiness(
  query: BusinessExportQueryRequest | SalesExportQueryRequest,
): Promise<BusinessExportPreview | SalesExportPreview> {
  if (query.resource === 'leads' || query.resource === 'opportunities') {
    return businessSalesClient.exportBusinessSales(
      getRequiredAdminToken(),
      query,
    );
  }

  return businessCoreClient.exportBusinessCore(
    getRequiredAdminToken(),
    query as BusinessExportQueryRequest,
  );
}

export function getOpenCoreBusinessLifecycleSummary(): Promise<BusinessLifecycleSummary> {
  return businessLifecycleClient.getSummary(getRequiredAdminToken());
}

export function pageOpenCoreBusinessPoolEntries(
  query?: BusinessPoolEntryQueryRequest,
): Promise<BusinessPoolEntryPage> {
  return businessLifecycleClient.listPoolEntries(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function enterOpenCoreBusinessPool(
  body: EnterBusinessPoolRequest,
): Promise<BusinessPoolEntrySummary> {
  return businessLifecycleClient.enterPool(getRequiredAdminToken(), body);
}

export function claimOpenCoreBusinessPoolEntry(
  id: string,
  body: ClaimBusinessPoolEntryRequest,
): Promise<BusinessPoolEntrySummary> {
  return businessLifecycleClient.claimPoolEntry(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function assignOpenCoreBusinessPoolEntry(
  id: string,
  body: AssignBusinessPoolEntryRequest,
): Promise<BusinessPoolEntrySummary> {
  return businessLifecycleClient.assignPoolEntry(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function transferOpenCoreBusinessPoolEntry(
  id: string,
  body: AssignBusinessPoolEntryRequest,
): Promise<BusinessPoolEntrySummary> {
  return businessLifecycleClient.transferPoolEntry(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function recycleOpenCoreBusinessPoolEntry(
  id: string,
  body: RecycleBusinessPoolEntryRequest,
): Promise<BusinessPoolEntrySummary> {
  return businessLifecycleClient.recyclePoolEntry(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function pageOpenCoreBusinessLifecycleCustomers(
  query?: BusinessLifecycleCustomerQueryRequest,
): Promise<BusinessLifecycleCustomerPage> {
  return businessLifecycleClient.listCustomers(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function changeOpenCoreBusinessCustomerLifecycleStage(
  id: string,
  body: ChangeBusinessLifecycleStageRequest,
): Promise<BusinessLifecycleCustomerSummary> {
  return businessLifecycleClient.changeCustomerStage(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function pageOpenCoreBusinessCustomerTimeline(
  id: string,
  query?: BusinessLifecycleEventQueryRequest,
): Promise<BusinessLifecycleTimelinePage> {
  return businessLifecycleClient.listCustomerTimeline(
    getRequiredAdminToken(),
    id,
    query,
  );
}

export function pageOpenCoreBusinessAssignmentEvents(
  query?: BusinessAssignmentEventQueryRequest,
): Promise<BusinessAssignmentEventPage> {
  return businessLifecycleClient.listAssignmentEvents(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function pageOpenCoreBusinessLifecycleEvents(
  query?: BusinessLifecycleEventQueryRequest,
): Promise<BusinessLifecycleEventPage> {
  return businessLifecycleClient.listLifecycleEvents(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function pageOpenCoreBusinessDuplicateGroups(
  query?: BusinessPoolEntryQueryRequest,
): Promise<BusinessDuplicateGroupPage> {
  return businessLifecycleClient.listDuplicateGroups(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function exportOpenCoreBusinessLifecycle(
  query: BusinessLifecycleExportQueryRequest,
): Promise<BusinessLifecycleExportPreview> {
  return businessLifecycleClient.exportBusinessLifecycle(
    getRequiredAdminToken(),
    query,
  );
}

export function getOpenCoreBusinessCommerceSummary(): Promise<BusinessCommerceSummary> {
  return businessCommerceClient.getSummary(getRequiredAdminToken());
}

export function pageOpenCoreBusinessProducts(
  query?: BusinessProductQueryRequest,
): Promise<BusinessProductPage> {
  return businessCommerceClient.listProducts(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessProducts(
  query?: BusinessProductQueryRequest,
): Promise<BusinessProductSummary[]> {
  const page = await pageOpenCoreBusinessProducts(query);
  return [...page.items];
}

export function createOpenCoreBusinessProduct(
  body: CreateBusinessProductRequest,
): Promise<BusinessProductSummary> {
  return businessCommerceClient.createProduct(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessProduct(
  id: string,
  body: UpdateBusinessProductRequest,
): Promise<BusinessProductSummary> {
  return businessCommerceClient.updateProduct(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function archiveOpenCoreBusinessProduct(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCommerceClient.archiveProduct(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessQuotes(
  query?: BusinessQuoteQueryRequest,
): Promise<BusinessQuotePage> {
  return businessCommerceClient.listQuotes(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessQuotes(
  query?: BusinessQuoteQueryRequest,
): Promise<BusinessQuoteSummary[]> {
  const page = await pageOpenCoreBusinessQuotes(query);
  return [...page.items];
}

export function createOpenCoreBusinessQuote(
  body: CreateBusinessQuoteRequest,
): Promise<BusinessQuoteSummary> {
  return businessCommerceClient.createQuote(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessQuote(
  id: string,
  body: UpdateBusinessQuoteRequest,
): Promise<BusinessQuoteSummary> {
  return businessCommerceClient.updateQuote(getRequiredAdminToken(), id, body);
}

export function submitOpenCoreBusinessQuote(
  id: string,
): Promise<BusinessQuoteSummary> {
  return businessCommerceClient.submitQuote(getRequiredAdminToken(), id);
}

export function acceptOpenCoreBusinessQuote(
  id: string,
): Promise<BusinessQuoteSummary> {
  return businessCommerceClient.acceptQuote(getRequiredAdminToken(), id);
}

export function archiveOpenCoreBusinessQuote(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCommerceClient.archiveQuote(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessContracts(
  query?: BusinessContractQueryRequest,
): Promise<BusinessContractPage> {
  return businessCommerceClient.listContracts(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessContracts(
  query?: BusinessContractQueryRequest,
): Promise<BusinessContractSummary[]> {
  const page = await pageOpenCoreBusinessContracts(query);
  return [...page.items];
}

export function getOpenCoreBusinessContract(
  id: string,
): Promise<BusinessContractSummary> {
  return businessCommerceClient.getContract(getRequiredAdminToken(), id);
}

export function createOpenCoreBusinessContract(
  body: CreateBusinessContractRequest,
): Promise<BusinessContractSummary> {
  return businessCommerceClient.createContract(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessContract(
  id: string,
  body: UpdateBusinessContractRequest,
): Promise<BusinessContractSummary> {
  return businessCommerceClient.updateContract(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function activateOpenCoreBusinessContract(
  id: string,
): Promise<BusinessContractSummary> {
  return businessCommerceClient.activateContract(getRequiredAdminToken(), id);
}

export function completeOpenCoreBusinessContract(
  id: string,
): Promise<BusinessContractSummary> {
  return businessCommerceClient.completeContract(getRequiredAdminToken(), id);
}

export function archiveOpenCoreBusinessContract(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCommerceClient.archiveContract(getRequiredAdminToken(), id);
}

export function pageOpenCoreBusinessReceivables(
  query?: BusinessReceivableQueryRequest,
): Promise<BusinessReceivablePage> {
  return businessCommerceClient.listReceivables(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export async function listOpenCoreBusinessReceivables(
  query?: BusinessReceivableQueryRequest,
): Promise<BusinessReceivableSummary[]> {
  const page = await pageOpenCoreBusinessReceivables(query);
  return [...page.items];
}

export function createOpenCoreBusinessReceivable(
  body: CreateBusinessReceivableRequest,
): Promise<BusinessReceivableSummary> {
  return businessCommerceClient.createReceivable(getRequiredAdminToken(), body);
}

export function updateOpenCoreBusinessReceivable(
  id: string,
  body: UpdateBusinessReceivableRequest,
): Promise<BusinessReceivableSummary> {
  return businessCommerceClient.updateReceivable(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function recordOpenCoreBusinessReceivablePayment(
  id: string,
  body: RecordBusinessReceivablePaymentRequest,
): Promise<BusinessReceivableSummary> {
  return businessCommerceClient.recordReceivablePayment(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function cancelOpenCoreBusinessReceivable(
  id: string,
): Promise<BusinessDeleteResult> {
  return businessCommerceClient.cancelReceivable(getRequiredAdminToken(), id);
}

export function exportOpenCoreBusinessCommerce(
  query: BusinessCommerceExportQueryRequest,
): Promise<BusinessCommerceExportPreview> {
  return businessCommerceClient.exportBusinessCommerce(
    getRequiredAdminToken(),
    query,
  );
}

export async function listOpenCoreApprovalLiteRequests(
  query?: ApprovalLiteQueryRequest,
): Promise<ApprovalLiteSummary[]> {
  const page = await collaborationClient.listApprovalLiteRequests(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function getOpenCoreApprovalLiteRequest(
  id: string,
): Promise<ApprovalLiteSummary> {
  return collaborationClient.getApprovalLiteRequest(
    getRequiredAdminToken(),
    id,
  );
}

export function createOpenCoreApprovalLiteRequest(
  body: CreateApprovalLiteRequest,
): Promise<ApprovalLiteSummary> {
  return collaborationClient.createApprovalLiteRequest(
    getRequiredAdminToken(),
    body,
  );
}

export function approveOpenCoreApprovalLiteRequest(
  id: string,
  body: DecideApprovalLiteRequest,
): Promise<ApprovalLiteSummary> {
  return collaborationClient.approveApprovalLiteRequest(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function rejectOpenCoreApprovalLiteRequest(
  id: string,
  body: DecideApprovalLiteRequest,
): Promise<ApprovalLiteSummary> {
  return collaborationClient.rejectApprovalLiteRequest(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function getOpenCoreOpenForgeStatus(): Promise<OpenForgeStatusSummary> {
  return toolingClient.getOpenForgeStatus(getRequiredAdminToken());
}

export function getOpenCoreOpenForgeDoctor(): Promise<OpenForgeDoctorSummary> {
  return toolingClient.getOpenForgeDoctor(getRequiredAdminToken());
}

export function createOpenCoreOpenForgePlan(
  body: OpenForgeSchemaRequest,
): Promise<OpenForgePlanSummary> {
  return toolingClient.createOpenForgePlan(getRequiredAdminToken(), body);
}

export function createOpenCoreOpenForgeDiff(
  body: OpenForgeSchemaRequest,
): Promise<OpenForgeDiffSummary> {
  return toolingClient.createOpenForgeDiff(getRequiredAdminToken(), body);
}

export function createOpenCoreOpenForgePreflight(
  body: OpenForgeSchemaRequest,
): Promise<OpenForgePreflightSummary> {
  return toolingClient.createOpenForgePreflight(getRequiredAdminToken(), body);
}

export function createOpenCoreOpenForgeApplyDryRun(
  body: OpenForgeApplyDryRunRequest,
): Promise<OpenForgeApplyDryRunSummary> {
  return toolingClient.createOpenForgeApplyDryRun(
    getRequiredAdminToken(),
    body,
  );
}

export function listOpenCoreOpenForgeManifests(): Promise<OpenForgeManifestListSummary> {
  return toolingClient.listOpenForgeManifests(getRequiredAdminToken());
}

export function createOpenCoreOpenForgeManifestPreview(
  body: OpenForgeManifestPreviewRequest,
): Promise<OpenForgeManifestDetailSummary> {
  return toolingClient.createOpenForgeManifestPreview(
    getRequiredAdminToken(),
    body,
  );
}

export function getOpenCoreOpenForgeManifest(
  manifestId: string,
): Promise<OpenForgeManifestDetailSummary> {
  return toolingClient.getOpenForgeManifest(
    getRequiredAdminToken(),
    manifestId,
  );
}

export function createOpenCoreOpenForgeRollbackDryRun(
  body: OpenForgeRollbackDryRunRequest,
): Promise<OpenForgeRollbackDryRunSummary> {
  return toolingClient.createOpenForgeRollbackDryRun(
    getRequiredAdminToken(),
    body,
  );
}

export function getOpenCoreAreaDatasetStatus(): Promise<AreaDatasetSummary> {
  return toolingClient.getAreaDatasetStatus(getRequiredAdminToken());
}

export function listOpenCoreAreaDatasetVersions(): Promise<AreaDatasetVersionListSummary> {
  return toolingClient.listAreaDatasetVersions(getRequiredAdminToken());
}

export function activateOpenCoreAreaDatasetVersion(
  version: string,
): Promise<AreaDatasetActivationResultSummary> {
  return toolingClient.activateAreaDatasetVersion(
    getRequiredAdminToken(),
    version,
  );
}

export function listOpenCoreAreaRegions(
  query?: AreaRegionQueryRequest,
): Promise<AreaRegionListSummary> {
  return toolingClient.listAreaRegions(getRequiredAdminToken(), query);
}

export function listOpenCoreAreaTree(
  query?: AreaRegionTreeRequest,
): Promise<AreaRegionTreeListSummary> {
  return toolingClient.listAreaTree(getRequiredAdminToken(), query);
}

export function getOpenCoreAreaRegion(
  code: string,
): Promise<AreaRegionSummary> {
  return toolingClient.getAreaRegion(getRequiredAdminToken(), code);
}

export function formatOpenCoreAreaRegion(
  query: AreaRegionFormatRequest,
): Promise<AreaRegionFormatSummary> {
  return toolingClient.formatAreaRegion(getRequiredAdminToken(), query);
}

export function lookupOpenCoreAreaIp(
  body: AreaIpLookupRequest,
): Promise<AreaIpLookupSummary> {
  return toolingClient.lookupAreaIp(getRequiredAdminToken(), body);
}

export function importOpenCoreAreaDataset(
  body: AreaDatasetImportRequest,
): Promise<AreaDatasetImportResultSummary> {
  return toolingClient.importAreaDataset(getRequiredAdminToken(), body);
}

export function listOpenCoreUsers(
  query?: ListUsersRequest,
): Promise<UserPageSummary> {
  return rbacClient.listUsers(getRequiredAdminToken(), query);
}

export function listOpenCoreUserOptions(
  query?: ListUsersRequest,
): Promise<readonly UserOptionSummary[]> {
  return rbacClient.listUserOptions(getRequiredAdminToken(), query);
}

export function getOpenCoreUser(id: string): Promise<UserSummary> {
  return rbacClient.getUser(getRequiredAdminToken(), id);
}

export function getOpenCoreUserRoleAssignment(
  id: string,
): Promise<UserRoleAssignmentSummary> {
  return rbacClient.getUserRoleAssignment(getRequiredAdminToken(), id);
}

export function assignOpenCoreUserRoles(
  id: string,
  body: AssignUserRolesRequest,
): Promise<UserRoleAssignmentSummary> {
  return rbacClient.assignUserRoles(getRequiredAdminToken(), id, body);
}

export function createOpenCoreUser(
  body: CreateUserRequest,
): Promise<UserSummary> {
  return rbacClient.createUser(getRequiredAdminToken(), body);
}

export function updateOpenCoreUser(
  id: string,
  body: UpdateUserRequest,
): Promise<UserMutationSummary> {
  return rbacClient.updateUser(getRequiredAdminToken(), id, body);
}

export function setOpenCoreUserStatus(
  id: string,
  body: SetUserStatusRequest,
): Promise<UserMutationSummary> {
  return rbacClient.setUserStatus(getRequiredAdminToken(), id, body);
}

export function setOpenCoreUsersStatus(
  body: BatchSetUserStatusRequest,
): Promise<BatchUserMutationSummary> {
  return rbacClient.setUsersStatus(getRequiredAdminToken(), body);
}

export function resetOpenCoreUserPassword(
  id: string,
  body: ResetUserPasswordRequest,
): Promise<UserMutationSummary> {
  return rbacClient.resetUserPassword(getRequiredAdminToken(), id, body);
}

export function deleteOpenCoreUser(id: string): Promise<RbacDeleteResult> {
  return rbacClient.deleteUser(getRequiredAdminToken(), id);
}

export function deleteOpenCoreUsers(
  body: BatchDeleteUsersRequest,
): Promise<BatchUserMutationSummary> {
  return rbacClient.deleteUsers(getRequiredAdminToken(), body);
}

export function getOpenCoreUserImportTemplate(): Promise<UserImportTemplateSummary> {
  return rbacClient.getUserImportTemplate(getRequiredAdminToken());
}

export function exportOpenCoreUsers(
  query?: ListUsersRequest,
): Promise<RbacExportPreview> {
  return rbacClient.exportUsers(getRequiredAdminToken(), query);
}

export function importOpenCoreUsers(
  body: ImportUsersRequest,
): Promise<UserImportResultSummary> {
  return rbacClient.importUsers(getRequiredAdminToken(), body);
}

export function previewOpenCoreUsersImport(
  body: ImportUsersRequest,
): Promise<UserImportResultSummary> {
  return rbacClient.previewImportUsers(getRequiredAdminToken(), body);
}

export function listOpenCoreRoles(): Promise<RoleSummary[]> {
  return rbacClient.listRoles(getRequiredAdminToken());
}

export function getOpenCoreRole(code: string): Promise<RoleSummary> {
  return rbacClient.getRole(getRequiredAdminToken(), code);
}

export function getOpenCoreRoleMenuAssignment(
  code: string,
): Promise<RoleMenuAssignmentSummary> {
  return rbacClient.getRoleMenuAssignment(getRequiredAdminToken(), code);
}

export function assignOpenCoreRoleMenus(
  code: string,
  body: AssignRoleMenusRequest,
): Promise<RoleMenuAssignmentSummary> {
  return rbacClient.assignRoleMenus(getRequiredAdminToken(), code, body);
}

export function getOpenCoreRoleUserAssignment(
  code: string,
): Promise<RoleUserAssignmentSummary> {
  return rbacClient.getRoleUserAssignment(getRequiredAdminToken(), code);
}

export function assignOpenCoreRoleUsers(
  code: string,
  body: AssignRoleUsersRequest,
): Promise<RoleUserAssignmentSummary> {
  return rbacClient.assignRoleUsers(getRequiredAdminToken(), code, body);
}

export function createOpenCoreRole(
  body: CreateRoleRequest,
): Promise<RoleSummary> {
  return rbacClient.createRole(getRequiredAdminToken(), body);
}

export function updateOpenCoreRole(
  code: string,
  body: UpdateRoleRequest,
): Promise<RoleMutationSummary> {
  return rbacClient.updateRole(getRequiredAdminToken(), code, body);
}

export function setOpenCoreRoleStatus(
  code: string,
  body: SetRoleStatusRequest,
): Promise<RoleMutationSummary> {
  return rbacClient.setRoleStatus(getRequiredAdminToken(), code, body);
}

export function deleteOpenCoreRole(code: string): Promise<RbacDeleteResult> {
  return rbacClient.deleteRole(getRequiredAdminToken(), code);
}

export function listOpenCorePermissions(): Promise<PermissionSummary[]> {
  return rbacClient.listPermissions(getRequiredAdminToken());
}

export function getOpenCorePermission(
  code: string,
): Promise<PermissionSummary> {
  return rbacClient.getPermission(getRequiredAdminToken(), code);
}

export function createOpenCorePermission(
  body: CreatePermissionRequest,
): Promise<PermissionSummary> {
  return rbacClient.createPermission(getRequiredAdminToken(), body);
}

export function updateOpenCorePermission(
  code: string,
  body: UpdatePermissionRequest,
): Promise<PermissionSummary> {
  return rbacClient.updatePermission(getRequiredAdminToken(), code, body);
}

export function deleteOpenCorePermission(
  code: string,
): Promise<{ deleted: true }> {
  return rbacClient.deletePermission(getRequiredAdminToken(), code);
}

export function getOpenCoreSystemStatus(): Promise<SystemStatusSummary> {
  return monitoringClient.getStatus(getRequiredAdminToken());
}

export function getOpenCoreVersionInfo(): Promise<VersionInfoSummary> {
  return monitoringClient.getVersion(getRequiredAdminToken());
}

export function listOpenCoreMonitorQueues(): Promise<QueueStatusList> {
  return monitoringClient.listQueues(getRequiredAdminToken());
}

export function pauseOpenCoreMonitorQueue(
  name: string,
): Promise<QueueControlResultSummary> {
  return monitoringClient.pauseQueue(getRequiredAdminToken(), name);
}

export function resumeOpenCoreMonitorQueue(
  name: string,
): Promise<QueueControlResultSummary> {
  return monitoringClient.resumeQueue(getRequiredAdminToken(), name);
}

export function getOpenCoreOperationsSummary(): Promise<OperationsSummary> {
  return operationsClient.getSummary(getRequiredAdminToken());
}

export async function listOpenCoreJobs(
  query?: JobQueryRequest,
): Promise<JobDefinitionSummary[]> {
  const page = await operationsClient.listJobs(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function listOpenCoreJobRegistry(): Promise<
  readonly JobRegistryEntrySummary[]
> {
  return operationsClient.listJobRegistry(getRequiredAdminToken());
}

export function getOpenCoreJob(code: string): Promise<JobDefinitionSummary> {
  return operationsClient.getJob(getRequiredAdminToken(), code);
}

export function enableOpenCoreJob(code: string): Promise<JobDefinitionSummary> {
  return operationsClient.enableJob(getRequiredAdminToken(), code);
}

export function disableOpenCoreJob(
  code: string,
): Promise<JobDefinitionSummary> {
  return operationsClient.disableJob(getRequiredAdminToken(), code);
}

export function triggerOpenCoreJob(
  code: string,
  body: TriggerJobRequest,
): Promise<JobRunLogSummary> {
  return operationsClient.triggerJob(getRequiredAdminToken(), code, body);
}

export function dispatchOpenCoreDueJobs(
  body: DispatchDueJobsRequest,
): Promise<SchedulerDispatchResultSummary> {
  return operationsClient.dispatchDueJobs(getRequiredAdminToken(), body);
}

export function claimOpenCoreQueuedJobs(
  body: ClaimQueuedJobsRequest,
): Promise<SchedulerWorkerResultSummary> {
  return operationsClient.claimQueuedJobs(getRequiredAdminToken(), body);
}

export async function listOpenCoreJobRuns(
  code: string,
  query?: JobRunQueryRequest,
): Promise<JobRunLogSummary[]> {
  const page = await operationsClient.listJobRuns(
    getRequiredAdminToken(),
    code,
    {
      page: 1,
      pageSize: 20,
      ...query,
    },
  );
  return [...page.items];
}

export function cleanOpenCoreJobRuns(
  code: string,
  query?: CleanJobRunLogsRequest,
): Promise<JobRunCleanSummary> {
  return operationsClient.cleanJobRuns(getRequiredAdminToken(), code, query);
}

export async function listOpenCoreCacheKeys(
  query?: CacheKeyQueryRequest,
): Promise<CacheKeySummary[]> {
  const page = await operationsClient.listCacheKeys(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function listOpenCoreCacheNames(): Promise<CacheNameList> {
  return operationsClient.listCacheNames(getRequiredAdminToken());
}

export function getOpenCoreCacheValue(key: string): Promise<CacheValueSummary> {
  return operationsClient.getCacheValue(getRequiredAdminToken(), key);
}

export function clearOpenCoreCache(
  body: ClearCacheRequest,
): Promise<CacheClearResultSummary> {
  return operationsClient.clearCache(getRequiredAdminToken(), body);
}

export function deleteOpenCoreCacheKey(
  body: DeleteCacheKeyRequest,
): Promise<CacheKeyDeleteResultSummary> {
  return operationsClient.deleteCacheKey(getRequiredAdminToken(), body);
}

export async function listOpenCoreOnlineUsers(
  query?: OnlineUserQueryRequest,
): Promise<OnlineUserSessionSummary[]> {
  const page = await operationsClient.listOnlineUsers(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreOnlineUserSummary(): Promise<OnlineUserSummary> {
  return operationsClient.getOnlineUserSummary(getRequiredAdminToken());
}

export function cleanExpiredOpenCoreOnlineUsers(): Promise<CleanExpiredOnlineUserSessionsResult> {
  return operationsClient.cleanExpiredOnlineUserSessions(
    getRequiredAdminToken(),
  );
}

export function getOpenCoreOnlineUser(
  id: string,
): Promise<OnlineUserSessionSummary> {
  return operationsClient.getOnlineUser(getRequiredAdminToken(), id);
}

export function kickOutOpenCoreOnlineUser(
  id: string,
  body: KickOutSessionRequest,
): Promise<OnlineUserSessionSummary> {
  return operationsClient.kickOutSession(getRequiredAdminToken(), id, body);
}

export function kickOutOpenCoreOnlineUsers(
  body: BatchKickOutSessionsRequest,
): Promise<BatchKickOutSessionsResult> {
  return operationsClient.kickOutSessions(getRequiredAdminToken(), body);
}

export async function listOpenCoreDicts(): Promise<DictTypeSummary[]> {
  const page = await systemManagementClient.listDicts(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
  });
  return [...page.items];
}

export function listOpenCoreDictPage(
  query?: DictTypeQueryRequest,
): Promise<PageResponse<DictTypeSummary>> {
  return systemManagementClient.listDicts(getRequiredAdminToken(), query);
}

export function exportOpenCoreDicts(
  query?: DictTypeQueryRequest,
): Promise<ExportPreview> {
  return systemManagementClient.exportDicts(getRequiredAdminToken(), query);
}

export function listOpenCoreDeletedDictPage(
  query?: DictTypeQueryRequest,
): Promise<PageResponse<DictTypeSummary>> {
  return systemManagementClient.listDeletedDicts(
    getRequiredAdminToken(),
    query,
  );
}

export function getOpenCoreDictImportTemplate(): Promise<DictImportTemplateSummary> {
  return systemManagementClient.getDictImportTemplate(getRequiredAdminToken());
}

export function previewOpenCoreDictsImport(
  body: ImportDictsRequest,
): Promise<DictImportResultSummary> {
  return systemManagementClient.previewImportDicts(
    getRequiredAdminToken(),
    body,
  );
}

export function importOpenCoreDicts(
  body: ImportDictsRequest,
): Promise<DictImportResultSummary> {
  return systemManagementClient.importDicts(getRequiredAdminToken(), body);
}

export function getOpenCoreDict(code: string): Promise<DictTypeSummary> {
  return systemManagementClient.getDict(getRequiredAdminToken(), code);
}

export function listOpenCoreDictDataOptions(
  query?: DictDataOptionQueryRequest,
): Promise<readonly DictDataOptionSummary[]> {
  return systemManagementClient.listDictDataOptions(
    getRequiredAdminToken(),
    query,
  );
}

export function listOpenCoreDictItems(
  code: string,
): Promise<readonly DictItemSummary[]> {
  return systemManagementClient.listDictItems(getRequiredAdminToken(), code);
}

export function listOpenCoreDictItemsPage(
  query?: DictItemQueryRequest,
): Promise<PageResponse<DictItemSummary>> {
  return systemManagementClient.listDictItemsPage(
    getRequiredAdminToken(),
    query,
  );
}

export function exportOpenCoreDictItems(
  query?: DictItemQueryRequest,
): Promise<ExportPreview> {
  return systemManagementClient.exportDictItems(getRequiredAdminToken(), query);
}

export function listOpenCoreDeletedDictItemsPage(
  query?: DictItemQueryRequest,
): Promise<PageResponse<DictItemSummary>> {
  return systemManagementClient.listDeletedDictItemsPage(
    getRequiredAdminToken(),
    query,
  );
}

export function createOpenCoreDictItem(
  code: string,
  body: CreateDictItemRequest,
): Promise<DictItemSummary> {
  return systemManagementClient.createDictItem(
    getRequiredAdminToken(),
    code,
    body,
  );
}

export function updateOpenCoreDictItem(
  code: string,
  itemId: string,
  body: UpdateDictItemRequest,
): Promise<DictItemSummary> {
  return systemManagementClient.updateDictItem(
    getRequiredAdminToken(),
    code,
    itemId,
    body,
  );
}

export function deleteOpenCoreDictItem(
  code: string,
  itemId: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteDictItem(
    getRequiredAdminToken(),
    code,
    itemId,
  );
}

export function restoreOpenCoreDictItem(
  itemId: string,
): Promise<DictItemSummary> {
  return systemManagementClient.restoreDictItem(
    getRequiredAdminToken(),
    itemId,
  );
}

export function hardDeleteOpenCoreDictItem(
  itemId: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.hardDeleteDictItem(
    getRequiredAdminToken(),
    itemId,
  );
}

export function createOpenCoreDict(
  body: CreateDictTypeRequest,
): Promise<DictTypeSummary> {
  return systemManagementClient.createDict(getRequiredAdminToken(), body);
}

export function updateOpenCoreDict(
  code: string,
  body: UpdateDictTypeRequest,
): Promise<DictTypeSummary> {
  return systemManagementClient.updateDict(getRequiredAdminToken(), code, body);
}

export function deleteOpenCoreDict(code: string): Promise<{ deleted: true }> {
  return systemManagementClient.deleteDict(getRequiredAdminToken(), code);
}

export function restoreOpenCoreDict(code: string): Promise<DictTypeSummary> {
  return systemManagementClient.restoreDict(getRequiredAdminToken(), code);
}

export function hardDeleteOpenCoreDict(
  code: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.hardDeleteDict(getRequiredAdminToken(), code);
}

export function deleteOpenCoreDicts(
  body: BatchDeleteDictTypesRequest,
): Promise<DictDeleteMutationSummary> {
  return systemManagementClient.deleteDicts(getRequiredAdminToken(), body);
}

export function updateOpenCoreDictStatus(
  body: BatchUpdateDictStatusRequest,
): Promise<DictBatchMutationSummary> {
  return systemManagementClient.updateDictStatus(getRequiredAdminToken(), body);
}

export function deleteOpenCoreDictItems(
  body: BatchDeleteDictItemsRequest,
): Promise<DictItemDeleteMutationSummary> {
  return systemManagementClient.deleteDictItems(getRequiredAdminToken(), body);
}

export function updateOpenCoreDictItemStatus(
  body: BatchUpdateDictItemStatusRequest,
): Promise<DictItemBatchMutationSummary> {
  return systemManagementClient.updateDictItemStatus(
    getRequiredAdminToken(),
    body,
  );
}

export function refreshOpenCoreDictCache(): Promise<DictCacheRefreshSummary> {
  return systemManagementClient.refreshDictCache(getRequiredAdminToken());
}

export function translateOpenCoreDictValues(
  body: TranslateDictValuesRequest,
): Promise<DictTranslationResultSummary> {
  return systemManagementClient.translateDictValues(
    getRequiredAdminToken(),
    body,
  );
}

export async function listOpenCoreSystemConfig(): Promise<
  SystemConfigSummary[]
> {
  const page = await systemManagementClient.listConfig(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
    },
  );
  return [...page.items];
}

export function exportOpenCoreSystemConfig(): Promise<ExportPreview> {
  return systemManagementClient.exportConfig(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
  });
}

export function getOpenCoreSystemConfig(
  key: string,
): Promise<SystemConfigSummary> {
  return systemManagementClient.getConfig(getRequiredAdminToken(), key);
}

export function getOpenCoreSystemConfigValue(
  key: string,
  environment?: string,
): Promise<SystemConfigValueSummary> {
  return systemManagementClient.getConfigValueByKey(
    getRequiredAdminToken(),
    key,
    environment,
  );
}

export function listOpenCoreSystemConfigEnvironmentOverrides(
  key: string,
): Promise<readonly SystemConfigEnvironmentOverrideSummary[]> {
  return systemManagementClient.listConfigEnvironmentOverrides(
    getRequiredAdminToken(),
    key,
  );
}

export function upsertOpenCoreSystemConfigEnvironmentOverride(
  key: string,
  environment: string,
  body: UpsertSystemConfigEnvironmentOverrideRequest,
): Promise<SystemConfigEnvironmentOverrideSummary> {
  return systemManagementClient.upsertConfigEnvironmentOverride(
    getRequiredAdminToken(),
    key,
    environment,
    body,
  );
}

export function deleteOpenCoreSystemConfigEnvironmentOverride(
  key: string,
  environment: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteConfigEnvironmentOverride(
    getRequiredAdminToken(),
    key,
    environment,
  );
}

export function listOpenCoreSystemConfigSecretVersions(
  key: string,
): Promise<readonly SystemConfigSecretVersionSummary[]> {
  return systemManagementClient.listConfigSecretVersions(
    getRequiredAdminToken(),
    key,
  );
}

export function rotateOpenCoreSystemConfigSecret(
  key: string,
  body: RotateSystemConfigSecretRequest,
): Promise<SystemConfigSecretVersionSummary> {
  return systemManagementClient.rotateConfigSecret(
    getRequiredAdminToken(),
    key,
    body,
  );
}

export function getOpenCoreSystemConfigVaultStatus(): Promise<SystemConfigVaultStatusSummary> {
  return systemManagementClient.getConfigVaultStatus(getRequiredAdminToken());
}

export function rotateOpenCoreSystemConfigVaultKey(
  body: RotateSystemConfigVaultKeyRequest,
): Promise<SystemConfigVaultKeyRotationSummary> {
  return systemManagementClient.rotateConfigVaultKey(
    getRequiredAdminToken(),
    body,
  );
}

export function refreshOpenCoreSystemConfigCache(): Promise<SystemConfigCacheRefreshSummary> {
  return systemManagementClient.refreshConfigCache(getRequiredAdminToken());
}

export function createOpenCoreSystemConfig(
  body: CreateSystemConfigRequest,
): Promise<SystemConfigSummary> {
  return systemManagementClient.createConfig(getRequiredAdminToken(), body);
}

export function updateOpenCoreSystemConfig(
  key: string,
  body: UpdateSystemConfigRequest,
): Promise<SystemConfigSummary> {
  return systemManagementClient.updateConfig(
    getRequiredAdminToken(),
    key,
    body,
  );
}

export function deleteOpenCoreSystemConfig(
  key: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteConfig(getRequiredAdminToken(), key);
}

export function deleteOpenCoreSystemConfigs(
  body: BatchDeleteSystemConfigsRequest,
): Promise<SystemConfigBatchMutationSummary> {
  return systemManagementClient.deleteConfigs(getRequiredAdminToken(), body);
}

export async function listOpenCoreFiles(): Promise<FileAssetSummary[]> {
  const page = await systemManagementClient.listFiles(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
  });
  return [...page.items];
}

export function getOpenCoreFile(id: string): Promise<FileAssetSummary> {
  return systemManagementClient.getFile(getRequiredAdminToken(), id);
}

export function createOpenCoreFile(
  body: CreateFileAssetRequest,
): Promise<FileAssetSummary> {
  return systemManagementClient.createFileAsset(getRequiredAdminToken(), body);
}

export function uploadOpenCoreFile(
  body: UploadFileAssetRequest,
): Promise<FileAssetSummary> {
  return systemManagementClient.uploadFileAsset(getRequiredAdminToken(), body);
}

export type DownloadedOpenCoreFile = {
  blob: Blob;
  filename?: string;
};

export async function downloadOpenCoreFile(
  id: string,
): Promise<DownloadedOpenCoreFile> {
  const response = await fetch(
    `/api${systemManagementClient.getFileDownloadPath(id)}`,
    {
      headers: {
        Authorization: `Bearer ${getRequiredAdminToken()}`,
      },
    },
  );

  if (!response.ok) {
    throw new Error(`Unable to download file ${id}: HTTP ${response.status}`);
  }

  return {
    blob: await response.blob(),
    filename: parseContentDispositionFilename(
      response.headers.get('content-disposition'),
    ),
  };
}

export function updateOpenCoreFile(
  id: string,
  body: UpdateFileAssetRequest,
): Promise<FileAssetSummary> {
  return systemManagementClient.updateFileAsset(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export function deleteOpenCoreFile(id: string): Promise<{ deleted: true }> {
  return systemManagementClient.deleteFile(getRequiredAdminToken(), id);
}

function parseContentDispositionFilename(
  contentDisposition: string | null,
): string | undefined {
  const utf8Match = contentDisposition?.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    return decodeURIComponent(utf8Match[1]);
  }

  const plainMatch = contentDisposition?.match(/filename="([^"]+)"/i);
  return plainMatch?.[1];
}

export async function listOpenCoreLoginLogs(
  query?: LoginLogQueryRequest,
): Promise<LoginLogSummary[]> {
  const page = await getOpenCoreLoginLogPage(query);
  return [...page.items];
}

export function getOpenCoreLoginLogPage(
  query?: LoginLogQueryRequest,
): Promise<PageResponse<LoginLogSummary>> {
  return systemManagementClient.listLoginLogs(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
}

export function getOpenCoreLoginLog(id: string): Promise<LoginLogSummary> {
  return systemManagementClient.getLoginLog(getRequiredAdminToken(), id);
}

export function deleteOpenCoreLoginLogs(
  body: BatchDeleteLoginLogsRequest,
): Promise<LoginLogBatchMutationSummary> {
  return systemManagementClient.deleteLoginLogs(getRequiredAdminToken(), body);
}

export function cleanOpenCoreLoginLogs(): Promise<LoginLogCleanSummary> {
  return systemManagementClient.cleanLoginLogs(getRequiredAdminToken());
}

export function unlockOpenCoreLoginUser(
  username: string,
): Promise<LoginUnlockSummary> {
  return systemManagementClient.unlockLoginUser(getRequiredAdminToken(), {
    username,
  });
}

export function getOpenCoreIpLocationProviderStatus(): Promise<IpLocationProviderStatusSummary> {
  return systemManagementClient.getIpLocationProviderStatus(
    getRequiredAdminToken(),
  );
}

export function lookupOpenCoreIpLocation(
  ip: string,
): Promise<IpLocationLookupSummary> {
  return systemManagementClient.lookupIpLocation(getRequiredAdminToken(), {
    ip,
  });
}

export async function listOpenCoreAuditLogs(
  query?: AuditLogQueryRequest,
): Promise<AuditLogSummary[]> {
  const page = await systemManagementClient.listAuditLogs(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function getOpenCoreAuditLog(id: string): Promise<AuditLogSummary> {
  return systemManagementClient.getAuditLog(getRequiredAdminToken(), id);
}

export function deleteOpenCoreAuditLogs(
  body: BatchDeleteAuditLogsRequest,
): Promise<AuditLogBatchMutationSummary> {
  return systemManagementClient.deleteAuditLogs(getRequiredAdminToken(), body);
}

export function cleanOpenCoreAuditLogs(
  query?: CleanAuditLogsRequest,
): Promise<AuditLogCleanSummary> {
  return systemManagementClient.cleanAuditLogs(getRequiredAdminToken(), query);
}

export function listOpenCoreMenus(): Promise<MenuSummary[]> {
  return rbacClient.listMenus(getRequiredAdminToken());
}

export function getOpenCoreMenu(key: string): Promise<MenuSummary> {
  return rbacClient.getMenu(getRequiredAdminToken(), key);
}

export function createOpenCoreMenu(
  body: CreateMenuRequest,
): Promise<MenuSummary> {
  return rbacClient.createMenu(getRequiredAdminToken(), body);
}

export function updateOpenCoreMenu(
  key: string,
  body: UpdateMenuRequest,
): Promise<MenuSummary> {
  return rbacClient.updateMenu(getRequiredAdminToken(), key, body);
}

export function deleteOpenCoreMenu(key: string): Promise<{ deleted: true }> {
  return rbacClient.deleteMenu(getRequiredAdminToken(), key);
}

export function listOpenCoreSystemDepts(
  query?: SystemDeptQueryRequest,
): Promise<readonly SystemDeptTreeSummary[]> {
  return systemManagementClient.listDepts(getRequiredAdminToken(), query);
}

export function listOpenCoreSystemDeptOptions(): Promise<
  readonly SystemDeptOptionSummary[]
> {
  return systemManagementClient.listDeptOptions(getRequiredAdminToken());
}

export function getOpenCoreSystemDept(id: string): Promise<SystemDeptSummary> {
  return systemManagementClient.getDept(getRequiredAdminToken(), id);
}

export function createOpenCoreSystemDept(
  body: CreateSystemDeptRequest,
): Promise<SystemDeptSummary> {
  return systemManagementClient.createDept(getRequiredAdminToken(), body);
}

export function updateOpenCoreSystemDept(
  id: string,
  body: UpdateSystemDeptRequest,
): Promise<SystemDeptSummary> {
  return systemManagementClient.updateDept(getRequiredAdminToken(), id, body);
}

export function updateOpenCoreSystemDeptOrder(
  body: UpdateSystemDeptOrderRequest,
): Promise<SystemDeptOrderMutationSummary> {
  return systemManagementClient.updateDeptOrder(getRequiredAdminToken(), body);
}

export function deleteOpenCoreSystemDept(
  id: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteDept(getRequiredAdminToken(), id);
}

export async function listOpenCoreSystemPosts(
  query?: SystemPostQueryRequest,
): Promise<SystemPostSummary[]> {
  const page = await systemManagementClient.listPosts(
    getRequiredAdminToken(),
    query,
  );
  return [...page.items];
}

export function listOpenCoreSystemPostOptions(): Promise<
  readonly SystemPostOptionSummary[]
> {
  return systemManagementClient.listPostOptions(getRequiredAdminToken());
}

export function getOpenCoreSystemPost(
  code: string,
): Promise<SystemPostSummary> {
  return systemManagementClient.getPost(getRequiredAdminToken(), code);
}

export function createOpenCoreSystemPost(
  body: CreateSystemPostRequest,
): Promise<SystemPostSummary> {
  return systemManagementClient.createPost(getRequiredAdminToken(), body);
}

export function updateOpenCoreSystemPost(
  code: string,
  body: UpdateSystemPostRequest,
): Promise<SystemPostSummary> {
  return systemManagementClient.updatePost(getRequiredAdminToken(), code, body);
}

export function updateOpenCoreSystemPostOrder(
  body: UpdateSystemPostOrderRequest,
): Promise<SystemPostOrderMutationSummary> {
  return systemManagementClient.updatePostOrder(getRequiredAdminToken(), body);
}

export function deleteOpenCoreSystemPost(
  code: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deletePost(getRequiredAdminToken(), code);
}

export function deleteOpenCoreSystemPosts(
  body: BatchDeleteSystemPostsRequest,
): Promise<SystemPostBatchMutationSummary> {
  return systemManagementClient.deletePosts(getRequiredAdminToken(), body);
}

export async function listOpenCoreSystemNotices(
  query?: SystemNoticeQueryRequest,
): Promise<SystemNoticeSummary[]> {
  const page = await systemManagementClient.listNotices(
    getRequiredAdminToken(),
    query,
  );
  return [...page.items];
}

export function pageOpenCoreSystemNoticeInbox(
  query?: SystemNoticeInboxQueryRequest,
): Promise<PageResponse<SystemNoticeInboxSummary>> {
  return systemManagementClient.listNoticeInbox(getRequiredAdminToken(), query);
}

export async function listOpenCoreSystemNoticeInbox(
  query?: SystemNoticeInboxQueryRequest,
): Promise<SystemNoticeInboxSummary[]> {
  const page = await pageOpenCoreSystemNoticeInbox(query);
  return [...page.items];
}

export function getOpenCoreSystemNoticeInboxItem(
  id: string,
): Promise<SystemNoticeInboxSummary> {
  return systemManagementClient.getNoticeInboxItem(getRequiredAdminToken(), id);
}

export function listOpenCoreUnreadSystemNotices(
  limit?: number,
): Promise<readonly SystemNoticeInboxSummary[]> {
  return systemManagementClient.listUnreadNotices(
    getRequiredAdminToken(),
    limit,
  );
}

export function getOpenCoreSystemNoticeUnreadCount(): Promise<SystemNoticeUnreadCountSummary> {
  return systemManagementClient.getNoticeUnreadCount(getRequiredAdminToken());
}

export function getOpenCoreSystemNoticeInboxEventsPath(): string {
  return systemManagementClient.getNoticeInboxEventsPath();
}

export function markOpenCoreSystemNoticesRead(
  body: MarkSystemNoticesReadRequest,
): Promise<SystemNoticeReadMutationSummary> {
  return systemManagementClient.markNoticesRead(getRequiredAdminToken(), body);
}

export function markAllOpenCoreSystemNoticesRead(): Promise<SystemNoticeReadMutationSummary> {
  return systemManagementClient.markAllNoticesRead(getRequiredAdminToken());
}

export async function listOpenCoreSystemNoticeReadUsers(
  id: string,
  query?: SystemNoticeReadUsersQueryRequest,
): Promise<SystemNoticeReadUserSummary[]> {
  const page = await systemManagementClient.listNoticeReadUsers(
    getRequiredAdminToken(),
    id,
    query,
  );
  return [...page.items];
}

export async function listOpenCoreSystemNoticeDeliveries(
  id: string,
  query?: SystemNoticeDeliveryQueryRequest,
): Promise<SystemNoticeDeliverySummary[]> {
  const page = await systemManagementClient.listNoticeDeliveries(
    getRequiredAdminToken(),
    id,
    query,
  );
  return [...page.items];
}

export async function listOpenCoreSystemNoticeDeliveryRecords(
  query?: SystemNoticeDeliveryQueryRequest,
): Promise<SystemNoticeDeliverySummary[]> {
  const page = await systemManagementClient.listAllNoticeDeliveries(
    getRequiredAdminToken(),
    query,
  );
  return [...page.items];
}

export function dispatchOpenCoreSystemNotice(
  id: string,
  channel: SystemNoticeDeliveryChannel = 'in_app',
): Promise<SystemNoticeDispatchSummary> {
  return systemManagementClient.dispatchNotice(getRequiredAdminToken(), id, {
    channel,
  });
}

export function executeOpenCoreSystemNoticeDeliveries(
  id: string,
  channel: SystemNoticeDeliveryChannel = 'in_app',
): Promise<SystemNoticeDeliveryExecutionSummary> {
  return systemManagementClient.executeNoticeDeliveries(
    getRequiredAdminToken(),
    id,
    { channel },
  );
}

export function testSendOpenCoreSystemNoticeTemplate(
  code: string,
  body: TestSystemNoticeTemplateRequest,
): Promise<SystemNoticeTemplateTestSendSummary> {
  return systemManagementClient.testSendNoticeTemplate(
    getRequiredAdminToken(),
    code,
    body,
  );
}

type IntegrationOutboxChannel = 'mail' | 'sms';

export function markOpenCoreIntegrationOutboxFailed(
  channel: IntegrationOutboxChannel,
  id: string,
  body: FailOutboxMessageRequest,
): Promise<IntegrationOutboxSummary> {
  return channel === 'mail'
    ? integrationClient.markMailOutboxFailed(getRequiredAdminToken(), id, body)
    : integrationClient.markSmsOutboxFailed(getRequiredAdminToken(), id, body);
}

export function retryOpenCoreIntegrationOutbox(
  channel: IntegrationOutboxChannel,
  id: string,
): Promise<IntegrationOutboxSummary> {
  return channel === 'mail'
    ? integrationClient.retryMailOutbox(getRequiredAdminToken(), id)
    : integrationClient.retrySmsOutbox(getRequiredAdminToken(), id);
}

export function markOpenCoreIntegrationOutboxSent(
  channel: IntegrationOutboxChannel,
  id: string,
): Promise<IntegrationOutboxSummary> {
  return channel === 'mail'
    ? integrationClient.markMailOutboxSent(getRequiredAdminToken(), id)
    : integrationClient.markSmsOutboxSent(getRequiredAdminToken(), id);
}

export function processOpenCoreIntegrationOutbox(
  channel: IntegrationOutboxChannel,
  body?: { providerCode?: string; limit?: number },
): Promise<IntegrationOutboxProcessResult> {
  return channel === 'mail'
    ? integrationClient.processMailOutbox(getRequiredAdminToken(), body)
    : integrationClient.processSmsOutbox(getRequiredAdminToken(), body);
}

export function sendOpenCoreIntegrationTestOutbox(
  channel: IntegrationOutboxChannel,
  body: TestOutboxMessageRequest,
): Promise<IntegrationOutboxTestResult> {
  return channel === 'mail'
    ? integrationClient.sendMailTest(getRequiredAdminToken(), body)
    : integrationClient.sendSmsTest(getRequiredAdminToken(), body);
}

export function runOpenCoreIntegrationOutboxSchedule(
  body?: ScheduleOutboxRequest,
): Promise<IntegrationOutboxScheduleResult> {
  return integrationClient.runOutboxSchedule(getRequiredAdminToken(), body);
}

export async function listOpenCoreMailTemplates(
  query?: IntegrationTemplateQueryRequest,
): Promise<IntegrationTemplateSummary[]> {
  const page = await integrationClient.listMailTemplates(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function getOpenCoreMailTemplate(
  code: string,
): Promise<IntegrationTemplateSummary> {
  return integrationClient.getMailTemplate(getRequiredAdminToken(), code);
}

export function previewOpenCoreMailTemplate(
  body: PreviewTemplateRequest,
): Promise<TemplatePreviewSummary> {
  return integrationClient.previewMailTemplate(getRequiredAdminToken(), body);
}

export async function listOpenCoreMailOutbox(
  query?: IntegrationOutboxQueryRequest,
): Promise<IntegrationOutboxSummary[]> {
  const page = await integrationClient.listMailOutbox(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreMailOutboxMessage(
  id: string,
): Promise<IntegrationOutboxSummary> {
  return integrationClient.getMailOutboxMessage(getRequiredAdminToken(), id);
}

export async function listOpenCoreSmsTemplates(
  query?: IntegrationTemplateQueryRequest,
): Promise<IntegrationTemplateSummary[]> {
  const page = await integrationClient.listSmsTemplates(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function getOpenCoreSmsTemplate(
  code: string,
): Promise<IntegrationTemplateSummary> {
  return integrationClient.getSmsTemplate(getRequiredAdminToken(), code);
}

export function previewOpenCoreSmsTemplate(
  body: PreviewTemplateRequest,
): Promise<TemplatePreviewSummary> {
  return integrationClient.previewSmsTemplate(getRequiredAdminToken(), body);
}

export async function listOpenCoreSmsOutbox(
  query?: IntegrationOutboxQueryRequest,
): Promise<IntegrationOutboxSummary[]> {
  const page = await integrationClient.listSmsOutbox(getRequiredAdminToken(), {
    page: 1,
    pageSize: 100,
    ...query,
  });
  return [...page.items];
}

export function getOpenCoreSmsOutboxMessage(
  id: string,
): Promise<IntegrationOutboxSummary> {
  return integrationClient.getSmsOutboxMessage(getRequiredAdminToken(), id);
}

export function getOpenCoreIntegrationProviderHealthAudit(): Promise<IntegrationProviderHealthAuditSummary> {
  return integrationClient.getProviderHealthAudit(getRequiredAdminToken());
}

export function enableOpenCoreIntegrationProvider(
  code: string,
): Promise<IntegrationProviderSummary> {
  return integrationClient.enableProvider(getRequiredAdminToken(), code);
}

export function disableOpenCoreIntegrationProvider(
  code: string,
): Promise<IntegrationProviderSummary> {
  return integrationClient.disableProvider(getRequiredAdminToken(), code);
}

export function testOpenCoreIntegrationProvider(
  code: string,
): Promise<IntegrationProviderTestResult> {
  return integrationClient.testProvider(getRequiredAdminToken(), code, {
    reason: 'Admin provider credential test',
  });
}

export function getOpenCoreIntegrationProviderDiagnostics(
  code: string,
): Promise<IntegrationProviderDiagnosticsSummary> {
  return integrationClient.getProviderDiagnostics(
    getRequiredAdminToken(),
    code,
  );
}

export async function listOpenCoreIntegrationProviderAuditLogs(
  code: string,
): Promise<IntegrationProviderAuditLogSummary[]> {
  const page = await integrationClient.listProviderAuditLogs(
    getRequiredAdminToken(),
    code,
    {
      page: 1,
      pageSize: 20,
    },
  );
  return [...page.items];
}

export function getOpenCoreWebSocketDesign(): Promise<IntegrationDesignSummary> {
  return integrationClient.getWebSocketDesign(getRequiredAdminToken());
}

export function getOpenCoreWebSocketRuntimeDiagnostics(): Promise<WebSocketRuntimeDiagnosticsSummary> {
  return integrationClient.getWebSocketRuntimeDiagnostics(
    getRequiredAdminToken(),
  );
}

export function publishOpenCoreWebSocketRuntimeEvent(
  body: PublishWebSocketRuntimeEventRequest,
): Promise<WebSocketRuntimeEventSummary> {
  return integrationClient.publishWebSocketRuntimeEvent(
    getRequiredAdminToken(),
    body,
  );
}

export function openOpenCoreWebSocketRuntimeStream(input: {
  onChunk: (chunk: string) => void;
  onError?: (error: unknown) => void;
  onOpen?: () => void;
}) {
  const controller = new AbortController();
  const params = new URLSearchParams({
    eventTypes: 'diagnostic.ping',
    room: 'integration.diagnostics',
  });

  void fetch(`/api/integrations/websocket/runtime/stream?${params}`, {
    headers: { Authorization: `Bearer ${getRequiredAdminToken()}` },
    signal: controller.signal,
  })
    .then(async (response) => {
      if (!response.ok || !response.body) {
        throw new Error(`WebSocket runtime stream failed: ${response.status}`);
      }
      input.onOpen?.();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (!controller.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        input.onChunk(decoder.decode(value, { stream: true }));
      }
    })
    .catch((error: unknown) => {
      if (!controller.signal.aborted) {
        input.onError?.(error);
      }
    });

  return {
    close: () => controller.abort(),
  };
}

export function getOpenCoreOAuthCallbackContract(): Promise<OAuthCallbackContractSummary> {
  return integrationClient.getOAuthCallbackContract(getRequiredAdminToken());
}

export async function listOpenCoreOAuthProviders(): Promise<
  IntegrationProviderSummary[]
> {
  const page = await integrationClient.listOAuthProviders(
    getRequiredAdminToken(),
    {
      enabled: true,
      page: 1,
      pageSize: 100,
    },
  );
  return [...page.items];
}

export function startOpenCoreOAuthFlow(body: {
  providerCode: string;
  subjectId: string;
  subjectType?: string;
  scopes?: readonly string[];
  redirectUri?: string;
}): Promise<OAuthFlowSummary> {
  return integrationClient.startOAuthFlow(getRequiredAdminToken(), body);
}

export async function listOpenCoreOAuthFlows(): Promise<OAuthFlowSummary[]> {
  const page = await integrationClient.listOAuthFlows(getRequiredAdminToken(), {
    page: 1,
    pageSize: 20,
  });
  return [...page.items];
}

export async function listOpenCoreOAuthCallbackAudits(): Promise<
  OAuthCallbackAuditSummary[]
> {
  const page = await integrationClient.listOAuthCallbackAudits(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 20,
    },
  );
  return [...page.items];
}

export function getOpenCoreOAuthTokenSummary(): Promise<OAuthTokenInventorySummary> {
  return integrationClient.getOAuthTokenSummary(getRequiredAdminToken());
}

export async function listOpenCoreOAuthTokens(
  query?: OAuthTokenQueryRequest,
): Promise<OAuthTokenSummary[]> {
  const page = await integrationClient.listOAuthTokens(
    getRequiredAdminToken(),
    {
      page: 1,
      pageSize: 100,
      ...query,
    },
  );
  return [...page.items];
}

export function getOpenCoreOAuthToken(id: string): Promise<OAuthTokenSummary> {
  return integrationClient.getOAuthToken(getRequiredAdminToken(), id);
}

export function revokeOpenCoreOAuthToken(
  id: string,
  body?: RevokeOAuthTokenRequest,
): Promise<OAuthTokenSummary> {
  return integrationClient.revokeOAuthToken(getRequiredAdminToken(), id, body);
}

export function listOpenCoreProfileOAuthAccounts(): Promise<
  readonly OAuthProfileAccountSummary[]
> {
  return integrationClient.listProfileOAuthAccounts(getRequiredAdminToken());
}

export function listOpenCoreProfileOAuthProviders(): Promise<
  readonly OAuthProfileProviderSummary[]
> {
  return integrationClient.listProfileOAuthProviders(getRequiredAdminToken());
}

export function startOpenCoreProfileOAuthFlow(
  body: StartOAuthProfileFlowRequest,
): Promise<OAuthFlowSummary> {
  return integrationClient.startProfileOAuthFlow(getRequiredAdminToken(), body);
}

export function unbindOpenCoreProfileOAuthAccount(
  id: string,
  body?: UnbindOAuthProfileAccountRequest,
): Promise<OAuthProfileAccountSummary> {
  return integrationClient.unbindProfileOAuthAccount(
    getRequiredAdminToken(),
    id,
    body,
  );
}

export async function listOpenCoreSystemNoticeTemplates(
  query?: SystemNoticeTemplateQueryRequest,
): Promise<SystemNoticeTemplateSummary[]> {
  const page = await systemManagementClient.listNoticeTemplates(
    getRequiredAdminToken(),
    query,
  );
  return [...page.items];
}

export function listOpenCoreSystemNoticeTemplateOptions(): Promise<
  readonly SystemNoticeTemplateOptionSummary[]
> {
  return systemManagementClient.listNoticeTemplateOptions(
    getRequiredAdminToken(),
  );
}

export function getOpenCoreSystemNoticeTemplate(
  code: string,
): Promise<SystemNoticeTemplateSummary> {
  return systemManagementClient.getNoticeTemplate(
    getRequiredAdminToken(),
    code,
  );
}

export function renderOpenCoreSystemNoticeTemplate(
  code: string,
  body: RenderSystemNoticeTemplateRequest,
): Promise<SystemNoticeTemplateRenderSummary> {
  return systemManagementClient.renderNoticeTemplate(
    getRequiredAdminToken(),
    code,
    body,
  );
}

export function createOpenCoreSystemNoticeFromTemplate(
  code: string,
  body: CreateSystemNoticeFromTemplateRequest,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.createNoticeFromTemplate(
    getRequiredAdminToken(),
    code,
    body,
  );
}

export function createOpenCoreSystemNoticeTemplate(
  body: CreateSystemNoticeTemplateRequest,
): Promise<SystemNoticeTemplateSummary> {
  return systemManagementClient.createNoticeTemplate(
    getRequiredAdminToken(),
    body,
  );
}

export function updateOpenCoreSystemNoticeTemplate(
  code: string,
  body: UpdateSystemNoticeTemplateRequest,
): Promise<SystemNoticeTemplateSummary> {
  return systemManagementClient.updateNoticeTemplate(
    getRequiredAdminToken(),
    code,
    body,
  );
}

export function deleteOpenCoreSystemNoticeTemplate(
  code: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteNoticeTemplate(
    getRequiredAdminToken(),
    code,
  );
}

export function getOpenCoreSystemNotice(
  id: string,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.getNotice(getRequiredAdminToken(), id);
}

export function createOpenCoreSystemNotice(
  body: CreateSystemNoticeRequest,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.createNotice(getRequiredAdminToken(), body);
}

export function updateOpenCoreSystemNotice(
  id: string,
  body: UpdateSystemNoticeRequest,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.updateNotice(getRequiredAdminToken(), id, body);
}

export function publishOpenCoreSystemNotice(
  id: string,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.publishNotice(getRequiredAdminToken(), id);
}

export function archiveOpenCoreSystemNotice(
  id: string,
): Promise<SystemNoticeSummary> {
  return systemManagementClient.archiveNotice(getRequiredAdminToken(), id);
}

export function deleteOpenCoreSystemNotice(
  id: string,
): Promise<{ deleted: true }> {
  return systemManagementClient.deleteNotice(getRequiredAdminToken(), id);
}
