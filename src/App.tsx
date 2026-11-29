import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";

import "./App.css";
import { Capsule } from "./components/Capsule";
import { Panel } from "./components/Panel";
import { SETTINGS_PANEL_HEIGHT } from "./components/SettingsPanel";
import { useTextInputFocus } from "./hooks/useTextInputFocus";
import { useWindowState } from "./hooks/useWindowState";
import { REGISTRY } from "./modules/registry";

/**
 * 面板的四段相位。
 *
 * 窗口尺寸由 Rust 瞬时切换，视觉动画全部在前端完成——这是单窗口方案里
 * 最容易撕裂的地方，用「窗口先到位、内容再动」规避（PRD §3.3、§12）。
 */
type Phase = "closed" | "opening" | "open" | "closing";

function App() {
  const windowState = useWindowState();
  const [phase, setPhase] = useState<Phase>("closed");
  // 激活模块只在会话内记忆，跨会话恢复留到后续版本（PRD §5.4）
  const [activeId, setActiveId] = useState(REGISTRY[0].id);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // 动画结束回调必须稳定，用 ref 读最新相位，而不是把 phase 放进依赖里
  // 让回调每次渲染都重建（AGENTS 坑 #9）。
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    if (windowState === "expanded") {
      setPhase((current) => (current === "closed" ? "opening" : current));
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

  // 高度变化的唯一出口：模块请求与 tab 切换都走这里
  const applyHeight = useCallback((height: number) => {
    void invoke("set_panel_height", { height });
  }, []);

  const handleSelect = useCallback(
    (id: string) => {
      setActiveId(id);
      const target = REGISTRY.find((module) => module.id === id);
      if (target) {
        // 切 tab 时窗口高度瞬时切到目标模块的声明高度，内容交叉淡入（PRD §5.4）
        applyHeight(target.expandedHeight);
      }
    },
    [applyHeight],
  );

  // 胶囊显示的是激活模块的摘要，切 tab 时跟着换
  const active =
    REGISTRY.find((module) => module.id === activeId) ?? REGISTRY[0];

  // 设置页是面板内的栈式导航，窗口尺寸只跟着高度走（PRD §7.6）
  const openSettings = useCallback(() => {
    setSettingsOpen(true);
    applyHeight(SETTINGS_PANEL_HEIGHT);
  }, [applyHeight]);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    applyHeight(active.expandedHeight);
  }, [active.expandedHeight, applyHeight]);

  // 收起时退回模块视图，否则下次展开会停在一个 320px 高的设置页上
  useEffect(() => {
    if (windowState !== "collapsed" || !settingsOpen) {
      return;
    }
    setSettingsOpen(false);
    // 此时窗口已收起，只更新记录；下次展开直接按模块高度
    applyHeight(active.expandedHeight);
  }, [windowState, settingsOpen, active.expandedHeight, applyHeight]);

  // 待办输入框要真焦点，窗口平时不可激活；换模块或收起时释放（PRD §3.4）
  useTextInputFocus(activeId, phase !== "closed");

  return (
    <div className="stage">
      <Capsule module={active} />
      {phase !== "closed" && (
        <Panel
          modules={REGISTRY}
          activeId={activeId}
          onSelect={handleSelect}
          phase={phase}
          onAnimationEnd={handlePanelAnimationEnd}
          onResize={applyHeight}
          settingsOpen={settingsOpen}
          onOpenSettings={openSettings}
          onCloseSettings={closeSettings}
        />
      )}
    </div>
  );
}

export default App;
