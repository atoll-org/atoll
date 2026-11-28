import type { AnimationEvent, CSSProperties } from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import { ANIMATION_FALLBACK_MARGIN_MS, COLLAPSE_MS, EXPAND_MS } from "../lib/motion";
import { MediaIcon, SettingsIcon } from "./icons";

export type PanelPhase = "opening" | "open" | "closing";

type Props = {
  phase: PanelPhase;
  onAnimationEnd: () => void;
};

/**
 * 展开面板骨架。
 *
 * 模块系统还没接入，内容区先固定为空状态；tab 栏只放媒体一项，
 * 其余 tab 随模块注册表一起长出来。
 */
export function Panel({ phase, onAnimationEnd }: Props) {
  const { t } = useTranslation();
  const firedRef = useRef(false);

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
        <div className="panel__tab panel__tab--active">
          <MediaIcon size={14} />
          <span>{t("tab.media")}</span>
        </div>
        <button
          type="button"
          className="panel__settings"
          aria-label={t("tab.settings")}
        >
          <SettingsIcon size={16} />
        </button>
      </div>

      <div className="panel__content">
        <div className="panel__empty">
          <MediaIcon size={24} />
          <span>{t("panel.emptyMedia")}</span>
        </div>
      </div>
    </div>
  );
}
