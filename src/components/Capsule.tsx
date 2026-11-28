import { invoke } from "@tauri-apps/api/core";

import { useClock } from "../hooks/useClock";
import { formatClock } from "../lib/time";
import { MediaIcon } from "./icons";

/**
 * 紧凑态胶囊。
 *
 * 首批只放媒体图标与时钟：模块摘要还没接入，先让几何与配色可以在真机上核对。
 * 摘要接入后按参考图的三段式（图标、摘要、时钟）排布，仍保持整体居中。
 */
export function Capsule() {
  const now = useClock();

  return (
    <div className="capsule" onClick={() => void invoke("expand_now")}>
      <MediaIcon className="capsule__icon" />
      <span className="capsule__clock">{formatClock(now)}</span>
    </div>
  );
}
