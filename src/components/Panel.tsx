import type { AnimationEvent, CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";

import { ANIMATION_FALLBACK_MARGIN_MS, COLLAPSE_MS, EXPAND_MS } from "../lib/motion";
import { createModuleApi, ModuleProvider } from "../modules/context";
import { localizedName, type ModuleDefinition } from "../modules/types";
import { BackIcon, SettingsIcon } from "./icons";
import { SettingsPanel } from "./SettingsPanel";

export type PanelPhase = "opening" | "open" | "closing";

type Props = {
  modules: readonly ModuleDefinition[];
  activeId: string;
  onSelect: (id: string) => void;
  phase: PanelPhase;
  onAnimationEnd: () => void;
  /** 模块请求的高度，已由能力代理钳在它自己的声明范围内。 */
  onResize: (height: number) => void;
  /** 是否停在设置页（面板内的栈式导航，PRD §7.6）。 */
  settingsOpen: boolean;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
};

/**
 * 展开面板。
 *
 * 完全由注册表驱动：模块列表、图标、名称、强调色、内容组件都来自 props，
 * 加一个模块不需要改这里（PRD §5.2 的验收标准）。
 */
export function Panel({
  modules,
  activeId,
  onSelect,
  phase,
  onAnimationEnd,
  onResize,
  settingsOpen,
  onOpenSettings,
  onCloseSettings,
}: Props) {
  const { t, i18n } = useTranslation();
  const firedRef = useRef(false);

  const active = modules.find((module) => module.id === activeId) ?? modules[0];
  const api = useMemo(
    () => (active ? createModuleApi(active, onResize) : null),
    [active, onResize],
  );

  useEffect(() => {
    firedRef.current = false;
  }, [phase]);

  // 一次动画只上报一次：animationend 与超时兜底竞争时，先到的那条生效。
  const finish = useCallback(() => {
    if (firedRef.current) {
      return;
    }
    firedRef.current = true;
    onAnimationEnd();
  }, [onAnimationEnd]);

  // 系统禁用动画、窗口在后台被节流时 animationend 都不会到达，
  // 没有兜底就会永远卡在 opening / closing，面板再也收不回去。
  useEffect(() => {
    if (phase !== "opening" && phase !== "closing") {
      return;
    }
    const duration = phase === "opening" ? EXPAND_MS : COLLAPSE_MS;
    const timer = window.setTimeout(finish, duration + ANIMATION_FALLBACK_MARGIN_MS);
    return () => window.clearTimeout(timer);
  }, [phase, finish]);

  const handleAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    // 内容淡入也是动画，事件会冒泡上来；只认面板本体的高度动画
    if (event.target !== event.currentTarget) {
      return;
    }
    finish();
  };

  if (!active || !api) {
    return null;
  }

  const ActiveComponent = active.component;

  // 时长由 TS 常量注入，CSS 不再重复写死同一组数字
  const style = {
    "--duration-panel": `${phase === "closing" ? COLLAPSE_MS : EXPAND_MS}ms`,
  } as CSSProperties;

  return (
    <div
      className={`panel panel--${phase}`}
      style={style}
      onAnimationEnd={handleAnimationEnd}
    >
      <div className="panel__tabs">
        {settingsOpen ? (
          <>
            <button
              type="button"
              className="panel__back"
              aria-label={t("settings.back")}
              onClick={onCloseSettings}
            >
              <BackIcon size={14} />
            </button>
            <span className="panel__title">{t("settings.title")}</span>
          </>
        ) : (
          <>
            {modules.map((module) => {
              const selected = module.id === active.id;
              const Icon = module.icon;
              return (
                <button
                  key={module.id}
                  type="button"
                  className={`panel__tab${selected ? " panel__tab--active" : ""}`}
                  style={
                    selected ? { color: `var(${module.accent})` } : undefined
                  }
                  aria-pressed={selected}
                  onClick={() => onSelect(module.id)}
                >
                  <Icon size={14} />
                  <span>{localizedName(module.name, i18n.language)}</span>
                </button>
              );
            })}

            <button
              type="button"
              className="panel__settings"
              aria-label={t("tab.settings")}
              onClick={onOpenSettings}
            >
              <SettingsIcon size={16} />
            </button>
          </>
        )}
      </div>

      <div className="panel__content">
        {/* key 变化即重新挂载，触发一次淡入；高度已被 Rust 瞬切（PRD §5.4） */}
        <div key={settingsOpen ? "settings" : active.id} className="panel__layer">
          {settingsOpen ? (
            <SettingsPanel accent={active.accent} />
          ) : (
            <ModuleProvider value={api}>
              <ActiveComponent />
            </ModuleProvider>
          )}
        </div>
      </div>
    </div>
  );
}
