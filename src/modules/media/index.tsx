import { useTranslation } from "react-i18next";

import { MediaIcon } from "../../components/icons";
import type { ModuleDefinition } from "../types";

/**
 * 媒体模块的展开面板。
 *
 * 第三批只交模块系统，SMTC 数据要到第四批接入；这里先给真实的空状态，
 * 不放假数据——假数据会让「没接上」看起来像「接上了但没声音」。
 */
function MediaPanel() {
  const { t } = useTranslation();

  return (
    <div className="panel__empty">
      <MediaIcon size={24} />
      <span>{t("panel.emptyMedia")}</span>
    </div>
  );
}

/** 无会话时没有可摘要的内容，紧凑态只保留图标与时钟（对齐参考图形态）。 */
function MediaSummary() {
  return null;
}

export const mediaModule: ModuleDefinition = {
  id: "media",
  name: { zh: "媒体", en: "Media" },
  icon: MediaIcon,
  accent: "--accent-media",
  compactSummary: MediaSummary,
  component: MediaPanel,
  capabilities: ["media.read", "media.control", "window.resize"],
  expandedHeight: 148,
};
