/**
 * 这个文件作为组件的目录
 * 目的是统一管理对外输出的组件，方便分类
 */
/**
 * 布局组件
 */
import Footer from './Footer';
import {
  DocLink,
  LangDropdown,
  TenantSwitcher,
  VersionDropdown,
} from './RightContent';
import { AvatarDropdown } from './RightContent/AvatarDropdown';
import { NoticeBell } from './RightContent/NoticeBell';

/**
 * 业务组件
 */
export { StudioMenu } from './RightContent/StudioMenu';
export { default as ArticleListContent } from './ArticleListContent';
export { default as AvatarList } from './AvatarList';
export {
  DictSelect,
  DictTag,
  clearDictOptionsCache,
  loadDictOptions,
  useDictOptions,
  type DictSelectProps,
  type DictTagProps,
} from './Dict';
export { default as ErrorBoundary } from './ErrorBoundary';
export { default as OfflineBanner } from './OfflineBanner';
export { default as StandardFormRow } from './StandardFormRow';
export { default as TagSelect } from './TagSelect';

export {
  AvatarDropdown,
  DocLink,
  Footer,
  LangDropdown,
  NoticeBell,
  TenantSwitcher,
  VersionDropdown,
};
