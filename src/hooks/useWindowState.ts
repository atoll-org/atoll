import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

/** 与 Rust 侧 `state::runtime::STATE_EVENT` 对应。 */
const STATE_EVENT = "atoll://state";

export type WindowState = "collapsed" | "near" | "expanded";

/**
 * 订阅原生侧的状态事件。
 *
 * 前端只做镜像渲染，不决定何时展开——窗口收不到窗外的鼠标事件，
 * 判定只能由 Rust 做（PRD §3.4、§9.2）。
 */
export function useWindowState(): WindowState {
  const [state, setState] = useState<WindowState>("collapsed");

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;

    void listen<WindowState>(STATE_EVENT, (event) => {
      setState(event.payload);
    }).then((unlisten) => {
      // 订阅是异步的：组件先卸载时后到的 unlisten 必须立刻执行，否则监听泄漏
      if (cancelled) {
        unlisten();
      } else {
        dispose = unlisten;
      }
    });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  return state;
}
