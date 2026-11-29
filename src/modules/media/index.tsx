import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  MediaIcon,
  NextIcon,
  NoteIcon,
  PauseIcon,
  PlayIcon,
  PreviousIcon,
} from "../../components/icons";
import { formatDuration, progressAt, progressRatio } from "../../lib/media";
import { useAtollMedia } from "../context";
import type { ModuleDefinition } from "../types";

/** 进度的时间基准多久刷新一次。500ms 足够让秒数不迟滞，又不会每帧重渲染。 */
const PROGRESS_TICK_MS = 500;

/**
 * 媒体模块的展开面板（PRD §7.5.3）。
 *
 * 三种形态共用一套骨架：曲目区、进度区、控制区。降级态替换曲目区与进度区的内容，
 * 控制区保留——用户最需要的正是那几个按钮。
 */
function MediaPanel() {
  const { t } = useTranslation();
  const media = useAtollMedia();
  const { snapshot, cover, receivedAt } = media.state;

  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), PROGRESS_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  if (!snapshot) {
    return (
      <div className="panel__empty">
        <MediaIcon size={24} />
        <span>{t("media.empty")}</span>
      </div>
    );
  }

  const playing = snapshot.status === "playing";
  const elapsed = Math.max(now - receivedAt, 0);
  const position = progressAt(snapshot, elapsed);
  const ratio = progressRatio(snapshot, elapsed);

  // 状态未知时（降级态）按「可以播放」处理：禁用一个不知道能不能用的按钮只会让人困惑
  const canToggle = snapshot.degraded
    ? true
    : playing
      ? snapshot.controls.pause
      : snapshot.controls.play;

  const title = snapshot.degraded
    ? t("media.degradedTitle")
    : snapshot.title || t("media.unknownArtist");
  const subtitle = snapshot.degraded
    ? t("media.degradedSubtitle")
    : snapshot.artist || snapshot.album;

  return (
    <div className="media">
      <div className="media__track">
        {cover && !snapshot.degraded ? (
          <img className="media__cover" src={cover} alt="" />
        ) : (
          <div className="media__cover media__cover--placeholder">
            <NoteIcon size={20} />
          </div>
        )}

        <div className="media__meta">
          <span className="media__title">{title}</span>
          {subtitle && <span className="media__artist">{subtitle}</span>}
        </div>
      </div>

      {snapshot.degraded ? (
        <div className="media__progress">
          <span className="media__note">{t("media.degradedNoTrack")}</span>
        </div>
      ) : (
        <div className="media__progress">
          {/* 时间—进度条—总时长同一行：参考图的进度行就是这一条，不再拆两行 */}
          <span className="media__time">{formatDuration(position)}</span>
          <div
            className="media__bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={snapshot.duration_ms}
            aria-valuenow={position}
          >
            <div className="media__fill" style={{ width: `${ratio * 100}%` }} />
          </div>
          <span className="media__time">
            {snapshot.duration_ms > 0 ? formatDuration(snapshot.duration_ms) : "--:--"}
          </span>
        </div>
      )}

      <div className="media__controls">
        <button
          type="button"
          className="media__control"
          aria-label={t("media.previous")}
          disabled={!snapshot.controls.previous}
          onClick={media.previous}
        >
          <PreviousIcon size={16} />
        </button>

        <button
          type="button"
          className={
            snapshot.degraded
              ? "media__control media__control--primary media__control--unknown"
              : "media__control media__control--primary"
          }
          aria-label={playing ? t("media.pause") : t("media.play")}
          disabled={!canToggle}
          onClick={media.playPause}
        >
          {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
        </button>

        <button
          type="button"
          className="media__control"
          aria-label={t("media.next")}
          disabled={!snapshot.controls.next}
          onClick={media.next}
        >
          <NextIcon size={16} />
        </button>
      </div>
    </div>
  );
}

/**
 * 紧凑态摘要（PRD §7.4）。
 *
 * 歌名与歌手分开渲染：超长时 CSS 只会截断歌名的尾巴，歌手保持完整——
 * 合成一个字符串再截断，最先被吃掉的恰好是最需要保留的歌手名。
 */
function MediaSummary() {
  const { t } = useTranslation();
  const media = useAtollMedia();
  const snapshot = media.state.snapshot;

  if (!snapshot) {
    return null;
  }
  if (snapshot.degraded) {
    return <span className="capsule__summary">{t("media.degradedTitle")}</span>;
  }
  if (!snapshot.title) {
    return null;
  }

  return (
    <span className="capsule__summary">
      <span className="capsule__title">{snapshot.title}</span>
      {snapshot.artist && (
        <>
          <span className="capsule__separator"> · </span>
          <span className="capsule__artist">{snapshot.artist}</span>
        </>
      )}
    </span>
  );
}

export const mediaModule: ModuleDefinition = {
  id: "media",
  name: { zh: "媒体", en: "Media" },
  icon: MediaIcon,
  accent: "--accent-media",
  compactSummary: MediaSummary,
  component: MediaPanel,
  capabilities: ["media.read", "media.control", "window.resize"],
  expandedHeight: 148,
};
