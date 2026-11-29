import type { AnimationEvent, CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";

import { useClock } from "../hooks/useClock";
import { ANIMATION_FALLBACK_MARGIN_MS, COLLAPSE_MS, EXPAND_MS } from "../lib/motion";
import {
  CAPSULE_HEIGHT,
  PANEL_WIDTH,
  panelTotalHeight,
} from "../lib/panelGeometry";
import { formatClock } from "../lib/time";
import { createModuleApi, ModuleProvider } from "../modules/context";
import { localizedName, type ModuleDefinition } from "../modules/types";
import { BackIcon, ForwardIcon, SettingsIcon } from "./icons";

export type PanelPhase = "opening" | "open" | "closing";

type Props = {
  modules: readonly ModuleDefinition[];
  activeId: string;
  onSelect: (id: string) => void;
  /** 左右箭头：-1 上一个模块，+1 下一个。 */
  onStep: (delta: number) => void;
  phase: PanelPhase;
  onAnimationEnd: () => void;
  /** 模块请求的高度，已由能力代理钳在它自己的声明范围内。 */
  onResize: (height: number) => void;
  onOpenSettings: () => void;
  /** 胶囊当前宽度，用来算变形起始的横向比例。 */
  compactWidth: number;
  /** 当前生效的内容高度（宿主持有）。窗口就是按它定高的，面板不能用声明值。 */
  contentHeight: number;
};

/**
 * 展开面板（PRD §7.5）。
 *
 * 结构分三层：顶部信息栏（日期、时间、设置）、内容区（模块自身 + 左右切换箭头）、
 * 底部圆点。信息栏与圆点固定不动，只有内容区随模块高度变化——切换模块时窗口
 * 高度瞬时到位，内容交叉淡入，视线不会跟着整个面板跳。
 */
export function Panel({
  modules,
  activeId,
  onSelect,
  onStep,
  phase,
  onAnimationEnd,
  onResize,
  onOpenSettings,
  compactWidth,
  contentHeight,
}: Props) {
  const { t, i18n } = useTranslation();
  const now = useClock();
  const firedRef = useRef(false);

  const active = modules.find((module) => module.id === activeId) ?? modules[0];
  const api = useMemo(
    () => (active ? createModuleApi(active, onResize) : null),
    [active, onResize],
  );

  const date = useMemo(() => {
    const language = i18n.language;
    const day = new Intl.DateTimeFormat(language, {
      month: "short",
      day: "numeric",
    }).format(now);
    const weekday = new Intl.DateTimeFormat(language, {
      weekday: "short",
    }).format(now);
    return `${day} ${weekday}`;
  }, [now, i18n.language]);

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
    // 内容淡入也是动画，事件会冒泡上来；只认面板本体的变形动画
    if (event.target !== event.currentTarget) {
      return;
    }
    finish();
  };

  if (!active || !api) {
    return null;
  }

  const ActiveComponent = active.component;
  const totalHeight = panelTotalHeight(contentHeight);

  // 起始比例就是胶囊的矩形：宽按胶囊实测宽度、高按胶囊高度，
  // 两个轴用同一条缓动同时走到 1，避免「先拉宽再拉高」的割裂感（PRD §3.5）。
  // 首帧还没量到宽度（compactWidth 为 0）时退回 1：从零宽长出来会像一条线。
  const morphX = compactWidth > 0 ? Math.min(compactWidth / PANEL_WIDTH, 1) : 1;
  const style = {
    "--duration-panel": `${phase === "closing" ? COLLAPSE_MS : EXPAND_MS}ms`,
    // 面板的盒子写死成它自己的尺寸，不跟窗口走：窗口尺寸是异步变的，
    // 若面板按窗口铺满，动画头几帧会按胶囊尺寸排一次版、随窗口变大再排一次，
    // 那一步重排看起来就是「横向展开动画」和新动画叠在一起。
    "--panel-width": `${PANEL_WIDTH}px`,
    "--panel-height": `${totalHeight}px`,
    "--morph-x": String(morphX),
    "--morph-y": String(Math.min(CAPSULE_HEIGHT / totalHeight, 1)),
  } as CSSProperties;

  return (
    <div
      className={`panel panel--${phase}`}
      style={style}
      onAnimationEnd={handleAnimationEnd}
    >
      <div className="panel__header">
        {/* 日期与时间作为一组居中：拆成两个网格项会被 auto 列宽推成左右两半 */}
        <span className="panel__clockGroup">
          <span className="panel__date">{date}</span>
          <span className="panel__clock">{formatClock(now)}</span>
        </span>
        <button
          type="button"
          className="panel__settings"
          aria-label={t("settings.open")}
          onClick={onOpenSettings}
        >
          <SettingsIcon size={16} />
        </button>
      </div>

      <div className="panel__stage">
        <button
          type="button"
          className="panel__arrow panel__arrow--prev"
          aria-label={t("nav.previousModule")}
          onClick={() => onStep(-1)}
        >
          <BackIcon size={15} />
        </button>

        <div className="panel__content">
          {/* key 变化即重新挂载，触发一次交叉淡入；高度已被 Rust 瞬切（PRD §5.4） */}
          <div key={active.id} className="panel__layer">
            <ModuleProvider value={api}>
              <ActiveComponent />
            </ModuleProvider>
          </div>
        </div>

        <button
          type="button"
          className="panel__arrow panel__arrow--next"
          aria-label={t("nav.nextModule")}
          onClick={() => onStep(1)}
        >
          <ForwardIcon size={15} />
        </button>
      </div>

      <div className="panel__dots">
        {modules.map((module) => {
          const selected = module.id === active.id;
          return (
            <button
              key={module.id}
              type="button"
              className={`panel__dot${selected ? " panel__dot--active" : ""}`}
              aria-label={localizedName(module.name, i18n.language)}
              aria-current={selected}
              onClick={() => onSelect(module.id)}
            />
          );
        })}
      </div>
    </div>
  );
}
