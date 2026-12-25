import { useIntl } from '@umijs/max';
import { StudioRuleError } from '@opencore/sdk';

const labels = {
  library: ['业务模板', 'Business templates'],
  back: ['返回业务模块', 'Back to modules'],
  intro: [
    '选择模板，绑定本企业的角色和审批人。',
    'Choose a template and connect local roles and approvers to start collecting records.',
  ],
  builtin: ['内置模板', 'Built-in'],
  company: ['企业模板', 'Company'],
  equipment: ['设备管理', 'Equipment'],
  supplier: ['供应商管理', 'Suppliers'],
  purchase_request: ['采购申请', 'Purchase requests'],
  fromModule: ['生成模板', 'Create template'],
  publish: ['保存到模板库', 'Save to library'],
  published: [
    '模板已保存，可导出给其他企业。',
    'Saved. You can now export the template.',
  ],
  publishHint: [
    '使用已发布的模块生成模板。文件包含字段、选项、说明、审批条件和报表，不包含账号、角色、业务数据或审批记录。导出前请检查自定义文本。',
    'A template keeps the published schema, options, descriptions, conditions and reports. It excludes accounts, roles, data and approval records. Check custom text before sharing.',
  ],
  import: ['导入模板', 'Import template'],
  importHint: [
    '导入后保存在本企业模板库。已有模块保持不变，需另行安装或升级。',
    'Save in this company’s library. Existing modules will not change until upgraded.',
  ],
  invalid: [
    '请选择不超过 1 MiB 的业务模板 JSON 文件。',
    'Choose a business template JSON file up to 1 MiB.',
  ],
  newer: [
    '模板库已有相同或更高版本。',
    'The library already has this version or a newer one.',
  ],
  imported: ['已导入企业模板。', 'Template imported.'],
  export: ['导出模板', 'Export template'],
  module: ['模块', 'Module'],
  version: ['模板版本', 'Template version'],
  code: ['模板编码', 'Template code'],
  codeHelp: [
    '使用相同编码会发布为该企业模板的下一版。',
    'Reusing a company template code creates its next edition.',
  ],
  all: ['全部来源', 'All sources'],
  find: ['搜索模板名称或编码', 'Search by template or code'],
  preview: ['查看配置', 'Preview'],
  install: ['安装模板', 'Install template'],
  another: ['另装一份', 'Install another'],
  apply: ['安装并启用', 'Install and enable'],
  installed: [
    '模板已安装。可以直接录入，也可继续设计。',
    'Installed. Add a record or customize the design.',
  ],
  upgrade: ['升级模板', 'Upgrade template'],
  upgraded: [
    '模板已升级，原有记录和版本已保留。',
    'Upgraded. Records and version history are retained.',
  ],
  applyUpgrade: ['确认升级', 'Apply upgrade'],
  open: ['打开模块', 'Open module'],
  local: ['本企业的模块', 'Local module'],
  fields: ['个字段', 'fields'],
  steps: ['步审批', 'approval steps'],
  reports: ['个报表', 'reports'],
  noWorkflow: ['无审批步骤', 'No approval steps'],
  permissions: ['角色和数据范围', 'Roles and record access'],
  always: ['每次提交', 'Every submission'],
  dependent: ['关联已启用的本地模块', 'Map to enabled local modules'],
  writers: ['录入角色', 'Contributor roles'],
  readers: ['其他读取角色', 'Additional reader roles'],
  rolesHint: [
    '录入角色同时可读。其他读取角色可包含审核人员。安装不会授予新的系统权限。',
    'Contributors can also read. Include reviewers under additional readers. Installation does not grant system permissions.',
  ],
  noWriter: [
    '请先为本企业至少一个角色分配工作台读取、新建和修改权限。',
    'First grant a company role Studio read, create and update permissions.',
  ],
  noReviewer: [
    '所选角色中未找到可审批成员。请检查读取角色及成员的工作台审批权限。',
    'No eligible reviewers. Check reader roles and Studio approval permissions.',
  ],
  choose: ['选择本企业成员', 'Select a member'],
  chooseRole: ['请选择角色', 'Select roles'],
  approvers: ['审批安排', 'Approvers'],
  self: [
    '你已选择自己审批。需要岗位分离时，请改选其他成员。',
    'You selected yourself. Choose a different member if duties must be separate.',
  ],
  conditional: [
    '所有步骤都有条件。若均未命中，记录会自动通过。',
    'If no condition matches, the record will be approved automatically.',
  ],
  choicesRequired: [
    '请完成角色、审批人及依赖模块的配置。',
    'Complete the roles, approvers and dependency mappings.',
  ],
  exists: [
    '编码已使用。请更换编码，或在已有模块中重新安装。',
    'Code taken. Choose a new code or reinstall the existing module.',
  ],
  compare: ['升级内容', 'Upgrade preview'],
  added: ['新增字段', 'Added fields'],
  removed: ['移除字段', 'Removed fields'],
  changed: ['修改字段', 'Changed fields'],
  stepsChanged: [
    '审批流程有变动，请核对人员及条件。',
    'Approval steps changed. Check members and conditions.',
  ],
  reordered: ['字段顺序已调整', 'Field order changed'],
  descriptionChanged: ['模块说明已修改', 'Module description changed'],
  dependenciesChanged: [
    '依赖已调整，请核对本企业模块。',
    'Dependencies changed. Check the local mappings.',
  ],
  reportsChanged: ['报表配置已调整', 'Report settings changed'],
  unchanged: ['当前配置保持不变', 'Current configuration unchanged'],
  upgradeHint: [
    '保留本地模块名称、角色和数据范围。升级前会检查所有记录，校验失败时原版本继续生效。',
    'Keep the module name, roles and visibility. Existing records are checked. A failed upgrade leaves the live version intact.',
  ],
  publishFirst: ['请先在模块中发布草稿。', 'Publish the pending draft first.'],
  reinstall: ['请先重新安装此模块。', 'Reinstall this module first.'],
  unavailable: [
    '暂时无法完成操作，已保留输入。请核对后重试。',
    'Could not save. Check the settings and try again. Your input is retained.',
  ],
  policy: [
    '请先在设计器中确认本企业的读取和录入角色。',
    'Check the module’s reader and contributor roles in the designer first.',
  ],
  noResults: ['没有匹配的模板', 'No matching templates'],
  installedHere: ['已安装', 'Installed'],
  searchHint: [
    '从内置模板开始，或发布已有模块后生成企业模板。',
    'Start with a built-in template or create one from a published module.',
  ],
  templateOnly: [
    '跨企业交付请使用「生成模板」。本地定义可能包含角色和审批人标识。',
    'For another company use Create template. A local definition may contain role and approver identifiers.',
  ],
} as const;
export type TemplateLabel = keyof typeof labels;
export function useTemplateText() {
  const { locale } = useIntl();
  const english = locale?.startsWith('en');
  const t = (key: TemplateLabel) => labels[key][english ? 1 : 0];
  const describe = (error: unknown, fallback: TemplateLabel = 'unavailable') =>
    error instanceof StudioRuleError
      ? english
        ? error.message
        : error.zh
      : t(fallback);
  return { t, describe };
}
