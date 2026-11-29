import { invoke } from "@tauri-apps/api/core";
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
 *
 * 挂载时先问一次当前状态，不能默认「刚启动一定收着」：WebView 重新加载
 * （开发时每次热更新都会发生）时机器可能正处在展开态，只订阅事件的前端会永远
 * 停在收起——窗口是面板尺寸、面板却不渲染，胶囊被拉成面板一样宽。
 */
export function useWindowState(): WindowState {
  const [state, setState] = useState<WindowState>("collapsed");

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    // 收到过事件后，迟到的首帧查询不再覆盖：事件比查询新
    let synced = false;

    void listen<WindowState>(STATE_EVENT, (event) => {
      synced = true;
      setState(event.payload);
    }).then((unlisten) => {
      // 订阅是异步的：组件先卸载时后到的 unlisten 必须立刻执行，否则监听泄漏
      if (cancelled) {
        unlisten();
      } else {
        dispose = unlisten;
      }
    });

    void invoke<WindowState>("window_state")
      .then((current) => {
        if (!cancelled && !synced && current) {
          setState(current);
        }
      })
      .catch((error: unknown) => {
        // 读不到就按收起渲染：至少还是个合法界面，不值得为此白屏
        console.error("读取窗口状态失败", error);
      });

    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);

  return state;
}
