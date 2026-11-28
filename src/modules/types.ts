import type { ComponentType } from "react";

/**
 * 模块能力（PRD §5.3）。
 *
 * 能力是声明式的：模块在元信息里写清楚要什么，宿主在注册时校验。
 * v0.1 所有模块都是内置的、可信的，不做运行时授权弹窗；但这一层必须存在，
 * 它是将来动态插件加载的安全边界。
 */
export type Capability =
  | "media.read"
  | "media.control"
  | "clipboard.read"
  | "clipboard.write"
  | "todo.read"
  | "todo.write"
  | "window.resize";

/** 宿主认识的全部能力。模块声明了集合外的值一律视为拼写错误。 */
export const ALL_CAPABILITIES: readonly Capability[] = [
  "media.read",
  "media.control",
  "clipboard.read",
  "clipboard.write",
  "todo.read",
  "todo.write",
  "window.resize",
];

export type LocalizedName = {
  zh: string;
  en: string;
};

/**
 * 按当前界面语言取模块名（PRD §6.5）。
 *
 * 只区分中英：v0.1 只有两套语言包，`zh-Hans` / `zh-TW` 一律按中文渲染。
 */
export function localizedName(name: LocalizedName, language: string): string {
  return language.toLowerCase().startsWith("zh") ? name.zh : name.en;
}

export type ModuleIconProps = {
  size?: number;
  className?: string;
};

/**
 * 一个模块 = 一个展开面板组件 + 一个紧凑摘要组件 + 一份元信息 + 一份能力声明
 * （PRD §5.1）。
 */
export type ModuleDefinition = {
  /** 稳定标识，跨版本不能改，用于记忆激活模块与日志。 */
  id: string;
  name: LocalizedName;
  icon: ComponentType<ModuleIconProps>;
  /** 强调色的 CSS 变量名，例如 `--accent-media`。 */
  accent: string;
  compactSummary: ComponentType;
  component: ComponentType;
  capabilities: readonly Capability[];
  /** 展开高度（逻辑像素），不含 tab 栏（PRD §3.3）。 */
  expandedHeight: number;
};

/**
 * 校验注册表，返回全部问题而不是抛在第一个。
 *
 * 一次报全，加模块的人不用「改一条、跑一次、再发现下一条」。
 */
export function validateModules(
  modules: readonly ModuleDefinition[],
): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();

  for (const module of modules) {
    const label = module.id || "(缺少 id)";

    if (!module.id.trim()) {
      problems.push("存在缺少 id 的模块");
    } else if (seen.has(module.id)) {
      problems.push(`模块 id 重复：${module.id}`);
    }
    seen.add(module.id);

    if (!module.name.zh.trim() || !module.name.en.trim()) {
      problems.push(`${label} 的双语名称不完整`);
    }

    if (
      !Number.isFinite(module.expandedHeight) ||
      module.expandedHeight <= 0
    ) {
      problems.push(
        `${label} 的 expandedHeight 必须是正数，当前为 ${module.expandedHeight}`,
      );
    }

    for (const capability of module.capabilities) {
      if (!ALL_CAPABILITIES.includes(capability)) {
        problems.push(`${label} 声明了宿主未定义的能力：${capability}`);
      }
    }
  }

  return problems;
}
