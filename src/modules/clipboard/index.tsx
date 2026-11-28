import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { ClipboardIcon, TextIcon } from "../../components/icons";
import { previewText, relativeTime, summaryText } from "../../lib/clipboard";
import { useAtollClipboard } from "../context";
import type { ModuleDefinition } from "../types";

/** 复制成功后的闪烁时长（PRD §7.5.4：300ms 淡出）。 */
const FLASH_MS = 300;

/** 相对时间的刷新周期。一分钟内的变化只有「刚刚 → 1 分钟前」，30s 足够。 */
const CLOCK_TICK_MS = 30_000;

/**
 * 剪贴板面板（PRD §7.5.4）。
 *
 * 列表本身不排序、不分组：后端已经按时间倒序，前端再排一次只会引入两处真相。
 */
function ClipboardPanel() {
  const { t } = useTranslation();
  const clipboard = useAtollClipboard();
  const items = clipboard.state.items;

  const [now, setNow] = useState(() => Date.now());
  const [flashId, setFlashId] = useState<number | null>(null);
  const flashTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(
    () => () => {
      if (flashTimer.current !== undefined) {
        window.clearTimeout(flashTimer.current);
      }
    },
    [],
  );

  const handleCopy = async (id: number) => {
    const copied = await clipboard.copy(id);
    // 写剪贴板失败时不给反馈：闪一下却没复制上，比不闪更糟
    if (!copied) {
      return;
    }
    setFlashId(id);
    if (flashTimer.current !== undefined) {
      window.clearTimeout(flashTimer.current);
    }
    flashTimer.current = window.setTimeout(() => setFlashId(null), FLASH_MS);
  };

  if (items.length === 0) {
    return (
      <div className="panel__empty">
        <ClipboardIcon size={24} />
        <span>{t("clipboard.empty")}</span>
      </div>
    );
  }

  return (
    <ul
      className="clipboard"
      aria-label={t("clipboard.label")}
      style={{ "--duration-flash": `${FLASH_MS}ms` } as CSSProperties}
    >
      {items.map((item) => {
        const relative = relativeTime(item.created_at, now);
        return (
          <li key={item.id}>
            <button
              type="button"
              className={`clipboard__item${
                flashId === item.id ? " clipboard__item--flash" : ""
              }`}
              onClick={() => void handleCopy(item.id)}
            >
              <TextIcon className="clipboard__type" size={14} />
              <span className="clipboard__text">{previewText(item.text)}</span>
              <span className="clipboard__time">
                {t(`clipboard.relative.${relative.unit}`, {
                  count: relative.value,
                })}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 紧凑态摘要：最新一条的前 30 个字符（PRD §7.4）。 */
function ClipboardSummary() {
  const clipboard = useAtollClipboard();
  const latest = clipboard.state.items[0];

  if (!latest) {
    return null;
  }
  return <span className="capsule__summary">{summaryText(latest.text)}</span>;
}

export const clipboardModule: ModuleDefinition = {
  id: "clipboard",
  name: { zh: "剪贴板", en: "Clipboard" },
  icon: ClipboardIcon,
  accent: "--accent-clipboard",
  compactSummary: ClipboardSummary,
  component: ClipboardPanel,
  capabilities: ["clipboard.read", "clipboard.write", "window.resize"],
  expandedHeight: 320,
};
