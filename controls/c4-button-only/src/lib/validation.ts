// 校验与链接标识规则集中在零依赖的 core.mjs，页面/Server Action 与离线自测共用同一份实现。
export {
  BODY_MAX,
  SLUG_PATTERN,
  SOURCE_NOTE_MAX,
  TITLE_MAX,
  makeAutoSlug,
  validateCorrectionInput
} from './core.mjs';