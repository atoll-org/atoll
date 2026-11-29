import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { CloseIcon } from "../components/icons";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { clearClipboard } from "../lib/clipboardStore";
import { resolveLanguage, type Language } from "../lib/language";
import {
  setAnimations,
  setAutoUpdate,
  setLanguage,
  setShowClock,
  useSettings,
} from "../lib/settingsStore";

/** 二次确认的停留时间：超时自动收起，不留一个「点一下就删」的按钮挂在界面上。 */
export const CLEAR_CONFIRM_MS = 5000;

const REPOSITORY_URL = "https://github.com/atoll-org/atoll";

type SectionId = "general" | "appearance" | "about";

const SECTIONS: { id: SectionId; labelKey: string }[] = [
  { id: "general", labelKey: "settings.general" },
  { id: "appearance", labelKey: "settings.appearance" },
  { id: "about", labelKey: "settings.about" },
];

/** 一行设置：左侧标签，右侧控件，可选一行灰色说明。 */
function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <li className="sw__row">
      <div className="sw__rowMain">
        <span className="sw__label">{label}</span>
        <span className="sw__control">{children}</span>
      </div>
      {hint && <p className="sw__hint">{hint}</p>}
    </li>
  );
}

/**
 * 独立设置窗口（PRD §7.6）。
 *
 * 从常驻胶囊的面板里搬出来单独成窗：设置项会随版本变多，塞进 456 宽的面板里
 * 既放不下也会把「看信息」的主界面挤成设置页。窗口是单例，重复打开只前置。
 */
export function SettingsWindow() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();

  const [section, setSection] = useState<SectionId>("general");
  // null 表示还没问出系统里的真实状态，此时开关禁用
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [version, setVersion] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const language: Language =
    settings.language ?? resolveLanguage(i18n.language, null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const [enabled, current] = await Promise.all([
        invoke<boolean>("autostart_enabled").catch(() => null),
        invoke<string>("app_version").catch(() => ""),
      ]);
      if (cancelled) {
        return;
      }
      setAutostart(enabled);
      setVersion(current);
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!confirming) {
      return;
    }
    const timer = window.setTimeout(() => setConfirming(false), CLEAR_CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  const close = () => {
    void invoke("close_settings");
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const changeAutostart = (next: boolean) => {
    setFailure(null);
    setAutostart(next);
    void invoke("set_autostart", { enabled: next }).catch(() => {
      // 写注册表失败时以系统实际状态为准，不留下一个骗人的开关
      setAutostart(!next);
      setFailure(t("settings.autostartFailed"));
    });
  };

  const handleClear = () => {
    setConfirming(false);
    void clearClipboard().then((cleared) => {
      if (!cleared) {
        setFailure(t("settings.clearFailed"));
      }
    });
  };

  const openRepository = () => {
    void invoke("open_external", { url: REPOSITORY_URL }).catch(() => {
      setFailure(t("settings.openFailed"));
    });
  };

  return (
    <div className="sw">
      <header className="sw__header" data-tauri-drag-region>
        <span className="sw__title" data-tauri-drag-region>
          {t("settings.title")}
        </span>
        <button
          type="button"
          className="sw__close"
          aria-label={t("settings.close")}
          onClick={close}
        >
          <CloseIcon size={14} />
        </button>
      </header>

      <div className="sw__body">
        <nav className="sw__sections" aria-label={t("settings.title")}>
          {SECTIONS.map((item) => {
            const active = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                className={`sw__section${active ? " sw__section--active" : ""}`}
                aria-current={active}
                onClick={() => setSection(item.id)}
              >
                {t(item.labelKey)}
              </button>
            );
          })}
        </nav>

        <section className="sw__pane" aria-label={t(`settings.${section}`)}>
          {section === "general" && (
            <ul className="sw__list">
              <Row label={t("settings.language")}>
                <Segmented
                  label={t("settings.language")}
                  value={language}
                  onChange={(next) => void setLanguage(next)}
                  options={[
                    // 语言名用它自己的语言写，中英界面下都一样
                    { value: "zh-CN", label: t("settings.languageZh") },
                    { value: "en", label: t("settings.languageEn") },
                  ]}
                />
              </Row>

              <Row label={t("settings.autostart")}>
                <Toggle
                  label={t("settings.autostart")}
                  checked={autostart === true}
                  disabled={autostart === null}
                  onChange={changeAutostart}
                />
              </Row>

              <Row
                label={t("settings.autoUpdate")}
                hint={t("settings.autoUpdateHint")}
              >
                <Toggle
                  label={t("settings.autoUpdate")}
                  checked={settings.autoUpdate}
                  onChange={(next) => void setAutoUpdate(next)}
                />
              </Row>

              <Row label={t("settings.clearClipboard")} hint={t("settings.clipboardNote")}>
                {confirming ? (
                  <span className="sw__actions">
                    <button
                      type="button"
                      className="sw__button"
                      onClick={() => setConfirming(false)}
                    >
                      {t("settings.cancel")}
                    </button>
                    <button
                      type="button"
                      className="sw__button sw__button--danger"
                      onClick={handleClear}
                    >
                      {t("settings.clearConfirm")}
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    className="sw__button"
                    onClick={() => setConfirming(true)}
                  >
                    {t("settings.clear")}
                  </button>
                )}
              </Row>
            </ul>
          )}

          {section === "appearance" && (
            <ul className="sw__list">
              <Row label={t("settings.showClock")} hint={t("settings.showClockHint")}>
                <Toggle
                  label={t("settings.showClock")}
                  checked={settings.showClock}
                  onChange={(next) => void setShowClock(next)}
                />
              </Row>

              <Row label={t("settings.animations")} hint={t("settings.animationsHint")}>
                <Toggle
                  label={t("settings.animations")}
                  checked={settings.animations}
                  onChange={(next) => void setAnimations(next)}
                />
              </Row>
            </ul>
          )}

          {section === "about" && (
            <ul className="sw__list">
              <Row label={t("settings.version")}>
                <span className="sw__value">{version}</span>
              </Row>
              <Row label={t("settings.repository")}>
                <button type="button" className="sw__link" onClick={openRepository}>
                  {t("settings.repositoryButton")}
                </button>
              </Row>
              <Row label={t("settings.license")}>
                <span className="sw__value">{t("settings.licenseValue")}</span>
              </Row>
            </ul>
          )}

          {failure && (
            <p className="sw__hint sw__hint--danger" role="alert">
              {failure}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
