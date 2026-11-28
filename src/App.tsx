import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useRef, useState } from "react";

import "./App.css";
import { Capsule } from "./components/Capsule";
import { Panel } from "./components/Panel";
import { useWindowState } from "./hooks/useWindowState";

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

  return (
    <div className="stage">
      <Capsule />
      {phase !== "closed" && (
        <Panel phase={phase} onAnimationEnd={handlePanelAnimationEnd} />
      )}
    </div>
  );
}

export default App;
