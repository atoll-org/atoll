import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";

import { capsuleContentWidth } from "../lib/compact";

/**
 * 测量延迟。
 *
 * 用 ResizeObserver 而不是在依赖变化时手动量：摘要内容可能由媒体数据推送随时变化，
 * 也可能被字体加载改变，观察器一次覆盖全部来源。80ms 足够合并同一帧里的多次变更。
 */
const MEASURE_DEBOUNCE_MS = 80;

/**
 * 监听胶囊内容的自然宽度，下发窗口尺寸（PRD §7.4）。
 *
 * 返回的 ref 要挂在 `.capsule__content` 上：它是 `max-content`，
 * 宽度只由内容决定，不受窗口宽度影响，所以「量宽 → 改窗宽 → 再量」不会来回震荡。
 */
export function useCompactWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const element = ref.current;
    // jsdom 不实现布局，量不到也量不准；线上一定有 ResizeObserver
    if (!element || typeof ResizeObserver === "undefined") {
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = 0;

    const push = () => {
      const measured = element.getBoundingClientRect().width;
      const width = capsuleContentWidth(measured);
      // 布局未就绪时量到 0，此时下发会把胶囊缩成最小宽度，等下一条通知即可
      if (!(measured > 0) || width === sent) {
        return;
      }
      sent = width;
      void invoke("set_compact_width", { width });
    };

    const schedule = () => {
      if (timer !== undefined) {
        clearTimeout(timer);
      }
      timer = setTimeout(push, MEASURE_DEBOUNCE_MS);
    };

    const observer = new ResizeObserver(() => schedule());
    observer.observe(element);
    schedule();

    return () => {
      observer.disconnect();
      if (timer !== undefined) {
        clearTimeout(timer);
      }
    };
  }, []);

  return ref;
}
