import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";

import "./App.css";
import { Capsule } from "./components/Capsule";
import { Panel } from "./components/Panel";
import { useTextInputFocus } from "./hooks/useTextInputFocus";
import { useWindowState } from "./hooks/useWindowState";
import { REGISTRY } from "./modules/registry";
import { useSettings } from "./lib/settingsStore";

/**
 * 面板的四段相位。
 *
 * 窗口尺寸由 Rust 瞬时切换，视觉动画全部在前端完成——这是单窗口方案里
 * 最容易撕裂的地方，用「窗口先到位、内容再动」规避（PRD §3.3、§12）。
 */
type Phase = "closed" | "opening" | "open" | "closing";

function App() {
  const windowState = useWindowState();
  const settings = useSettings();
  const [phase, setPhase] = useState<Phase>("closed");
  // 激活模块只在会话内记忆，跨会话恢复留到后续版本（PRD §5.4）
  const [activeId, setActiveId] = useState(REGISTRY[0].id);
  // 胶囊实测宽度：面板变形动画的起点要用它算横向比例
  const [compactWidth, setCompactWidth] = useState(0);
  // 当前生效的内容高度：窗口按它定高，面板也按它定盒，两边不能各拿一份数字
  const [contentHeight, setContentHeight] = useState(
    () => REGISTRY[0].expandedHeight,
  );

  // 动画结束回调必须稳定，用 ref 读最新相位，而不是把 phase 放进依赖里
  // 让回调每次渲染都重建（AGENTS 坑 #9）。
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (windowState === "expanded") {
      // 收起动画还没播完又展开时必须重新播展开。否则相位停在 closing → closed，
      // 而机器已经是 Expanded，两边再也对不上：窗口撑到面板尺寸，面板却不出现。
      setPhase((current) =>
        current === "opening" || current === "open" ? current : "opening",
      );
    } else if (windowState === "collapsed") {
      setPhase((current) =>
        current === "opening" || current === "open" ? "closing" : current,
      );
    }
  }, [windowState]);

  const handlePanelAnimationEnd = useCallback(() => {
    const current = phaseRef.current;
    if (current === "opening") {
      setPhase("open");
    } else if (current === "closing") {
      setPhase("closed");
      // 收起动画播完才让窗口缩回胶囊：窗口先缩会把动画直接裁掉
      void invoke("commit_collapse");
    }
  }, []);

  // 高度变化的唯一出口：模块请求与切换都走这里
  const applyHeight = useCallback((height: number) => {
    setContentHeight(height);
    void invoke("set_panel_height", { height });
  }, []);

  const selectModule = useCallback(
    (id: string) => {
      setActiveId(id);
      const target = REGISTRY.find((module) => module.id === id);
      if (target) {
        // 切模块时窗口高度瞬时切到目标模块的声明高度，内容交叉淡入（PRD §5.4）
        applyHeight(target.expandedHeight);
      }
    },
    [applyHeight],
  );

  // 左右箭头：循环切换，到头回到另一端
  const stepModule = useCallback(
    (delta: number) => {
      const current = REGISTRY.findIndex((module) => module.id === activeId);
      const next =
        REGISTRY[(current + delta + REGISTRY.length) % REGISTRY.length];
      selectModule(next.id);
    },
    [activeId, selectModule],
  );

  const openSettings = useCallback(() => {
    // 建窗失败必须留痕：这个按钮点了没反应时，控制台是唯一能看出原因的地方
    void invoke("open_settings").catch((error: unknown) => {
      console.error("打开设置窗口失败", error);
    });
  }, []);

  const measureCompact = useCallback((width: number) => {
    setCompactWidth(width);
  }, []);

  // 关闭动画时把标记挂到根上，CSS 统一停用过渡（PRD §7.7 的无障碍出口）
  useEffect(() => {
    document.documentElement.dataset.motion = settings.animations ? "on" : "off";
  }, [settings.animations]);

  // 胶囊显示的是激活模块的摘要，切模块时跟着换
  const active =
    REGISTRY.find((module) => module.id === activeId) ?? REGISTRY[0];

  // 待办输入框要真焦点，窗口平时不可激活；换模块或收起时释放（PRD §3.4）
  useTextInputFocus(activeId, phase !== "closed");

  return (
    <div className="stage">
      <Capsule module={active} onMeasure={measureCompact} />
      {phase !== "closed" && (
        <Panel
          modules={REGISTRY}
          activeId={activeId}
          onSelect={selectModule}
          onStep={stepModule}
          phase={phase}
          onAnimationEnd={handlePanelAnimationEnd}
          onResize={applyHeight}
          onOpenSettings={openSettings}
          compactWidth={compactWidth}
          contentHeight={contentHeight}
        />
      )}
    </div>
  );
}

export default App;
