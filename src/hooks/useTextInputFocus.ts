import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef } from "react";

import { takesKeyboardInput } from "../lib/textInput";

/**
 * 焦点在两个元素之间移动时，撤销动作晚这么久再执行。
 *
 * 点输入框 → 再点旁边的复选框会连着触发 focusout 与 focusin：立刻撤销再重新
 * 接管，窗口会把前台还给上一个应用又抢回来，标题栏闪一下。推迟一点就能被
 * 紧随其后的 focusin 取消掉。
 */
export const RELEASE_DELAY_MS = 150;

/**
 * 让窗口在需要键盘输入时临时可激活（PRD §3.4）。
 *
 * 只在焦点落在会吃键盘的元素上时申请，且申请是**幂等**的：重复 focusin 不会重复
 * 下发命令，撤销也不会在没持有时下发。模块切换、面板收起时元素被移除不会触发
 * `blur`，所以这两处必须由调用方当作依赖传入，靠副作用清理兜底释放。
 *
 * @param moduleId 当前激活模块；换模块时释放
 * @param panelVisible 面板是否还在；收起时释放
 */
export function useTextInputFocus(moduleId: string, panelVisible: boolean): void {
  const held = useRef(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const cancel = () => {
      if (timer.current !== undefined) {
        window.clearTimeout(timer.current);
        timer.current = undefined;
      }
    };

    const acquire = () => {
      cancel();
      if (held.current) {
        return;
      }
      held.current = true;
      void invoke("begin_text_input");
    };

    const release = () => {
      cancel();
      if (!held.current) {
        return;
      }
      held.current = false;
      void invoke("end_text_input");
    };

    const scheduleRelease = () => {
      cancel();
      timer.current = window.setTimeout(() => {
        timer.current = undefined;
        release();
      }, RELEASE_DELAY_MS);
    };

    const onFocusIn = (event: FocusEvent) => {
      if (takesKeyboardInput(event.target)) {
        acquire();
      }
    };

    const onFocusOut = (event: FocusEvent) => {
      if (takesKeyboardInput(event.target)) {
        scheduleRelease();
      }
    };

    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);

    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      // 元素被卸载时不会冒泡 blur，这里不能依赖 focusout
      release();
    };
  }, [moduleId, panelVisible]);
}
