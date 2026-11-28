import { useEffect, useState } from "react";

import { msUntilNextMinute } from "../lib/time";

/**
 * 当前时间，每到一个整分更新一次。
 *
 * 每次回调都用真实时间重新计算下一次的延迟，而不是固定每 60 秒递增：
 * 系统休眠或主线程卡顿后，固定间隔会永久偏移到「整分过 3 秒」之类的错位。
 */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer = 0;

    const schedule = () => {
      timer = window.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, msUntilNextMinute(new Date()));
    };

    schedule();
    return () => window.clearTimeout(timer);
  }, []);

  return now;
}
