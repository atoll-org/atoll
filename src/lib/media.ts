/**
 * 媒体数据的类型与纯计算（PRD §7.5.3）。
 *
 * 不依赖 Tauri：进度外推与时间格式化是纯函数，可以脱离运行时单测。
 */

export type PlaybackStatus = "playing" | "paused" | "stopped" | "unknown";

export type MediaControls = {
  play: boolean;
  pause: boolean;
  next: boolean;
  previous: boolean;
};

/** 与 Rust 侧 `MediaSnapshot` 逐字段对应（含下划线命名，序列化时不做转换）。 */
export type MediaSnapshot = {
  title: string;
  artist: string;
  album: string;
  duration_ms: number;
  position_ms: number;
  status: PlaybackStatus;
  controls: MediaControls;
  degraded: boolean;
};

/** 把毫秒格式化成 `m:ss`，超过一小时才补 `h:`。 */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) {
    return "0:00";
  }
  const totalSeconds = Math.floor(ms / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const hours = Math.floor(totalSeconds / 3600);

  const paddedSeconds = String(seconds).padStart(2, "0");
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${paddedSeconds}`;
  }
  return `${minutes}:${paddedSeconds}`;
}

/**
 * 当前播放位置：以快照为基准，播放中按经过时间外推。
 *
 * 后端只在换曲、暂停与 seek 时更新基准，进度条由前端自己走——
 * 让 Rust 每 100ms 推一次位置等于把事件流换成高频 IPC，代价大得多。
 */
export function progressAt(
  snapshot: Pick<MediaSnapshot, "position_ms" | "status" | "duration_ms">,
  elapsedMs: number,
): number {
  const base = Number.isFinite(snapshot.position_ms) ? snapshot.position_ms : 0;
  const elapsed = snapshot.status === "playing" ? Math.max(elapsedMs, 0) : 0;
  const position = base + elapsed;

  if (snapshot.duration_ms > 0) {
    // 播到末尾不能超过总时长，否则时间会显示成 3:46 / 3:45
    return Math.min(Math.max(position, 0), snapshot.duration_ms);
  }
  return Math.max(position, 0);
}

/** 进度条填充比例。时长未知时返回 0：不画一条凭空的进度。 */
export function progressRatio(
  snapshot: Pick<MediaSnapshot, "position_ms" | "status" | "duration_ms">,
  elapsedMs: number,
): number {
  if (!(snapshot.duration_ms > 0)) {
    return 0;
  }
  return progressAt(snapshot, elapsedMs) / snapshot.duration_ms;
}
