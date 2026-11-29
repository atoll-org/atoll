import { invoke } from "@tauri-apps/api/core";
import { useMemo } from "react";

import { useClock } from "../hooks/useClock";
import { useCompactWidth } from "../hooks/useCompactWidth";
import { useSettings } from "../lib/settingsStore";
import { formatClock } from "../lib/time";
import { createModuleApi, ModuleProvider } from "../modules/context";
import type { ModuleDefinition } from "../modules/types";

/**
 * 紧凑态胶囊（PRD §7.4）。
 *
 * 三段式：激活模块的图标、该模块的摘要、时钟。摘要由模块自己决定形态，
 * `null` 表示没有可展示的内容——此时不占位也不占间距。
 *
 * @param onMeasure 实测宽度回调，宿主用它算面板变形动画的起始比例。
 */
export function Capsule({
  module,
  onMeasure,
}: {
  module: ModuleDefinition;
  onMeasure?: (width: number) => void;
}) {
  const now = useClock();
  const settings = useSettings();
  const contentRef = useCompactWidth<HTMLDivElement>(onMeasure);

  const Icon = module.icon;
  const Summary = module.compactSummary;

  // 摘要也是模块组件，同样要经能力代理取数据。resize 在胶囊里没有意义（没有面板），
  // 给空实现而不是抛错：摘要组件不该因为宿主没提供高度通道而渲染失败。
  const api = useMemo(() => createModuleApi(module, () => {}), [module]);

  return (
    <div className="capsule" onClick={() => void invoke("expand_now")}>
      {/* max-content：宽度只由内容决定，量出来的值才能反过来定窗口宽度 */}
      <div className="capsule__content" ref={contentRef}>
        <Icon className="capsule__icon" />
        <ModuleProvider value={api}>
          <Summary />
        </ModuleProvider>
        {settings.showClock && (
          <span className="capsule__clock">{formatClock(now)}</span>
        )}
      </div>
    </div>
  );
}
