import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";

import { clearClipboard } from "../lib/clipboardStore";
import { resolveLanguage, type Language } from "../lib/language";
import { loadAutoUpdate, saveAutoUpdate, saveLanguage } from "../lib/settings";
import { Segmented } from "./Segmented";
import { Toggle } from "./Toggle";

/** 设置页内容高度（PRD §7.6），不含 36px 的顶部栏。 */
export const SETTINGS_PANEL_HEIGHT = 320;

/**
 * 二次确认的停留时间。
 *
 * 超时自动取消，避免面板里长期挂着一个「点一下就删」的按钮——面板会一直被
 * 悬停激活，等用户回来时早就忘了自己点过什么。
 */
export const CLEAR_CONFIRM_MS = 5000;

const REPOSITORY_URL = "https://github.com/atoll-org/atoll";

type Props = {
  /** 当前模块的强调色变量名，开关开启态与焦点环跟随它（PRD §7.6）。 */
  accent: string;
};

/**
 * 设置面板（PRD §7.6）。
 *
 * 这里是宿主自己的界面，不属于任何模块，因此直接调命令，不走能力代理——
 * 能力代理约束的是模块，宿主对自己再做一层鉴权只是自欺。
 */
export function SettingsPanel({ accent }: Props) {
  const { t, i18n } = useTranslation();

  const [language, setLanguage] = useState<Language>(() =>
    resolveLanguage(i18n.language, null),
  );
  // null 表示还没问出系统里的真实状态，此时开关禁用
  const [autostart, setAutostart] = useState<boolean | null>(null);
  const [autoUpdate, setAutoUpdate] = useState(loadAutoUpdate);
  const [version, setVersion] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      // 两个查询互不依赖，串行只是让首屏多等一个来回
      const [enabled, currentVersion] = await Promise.all([
        invoke<boolean>("autostart_enabled").catch(() => null),
        invoke<string>("app_version").catch(() => ""),
      ]);
      if (cancelled) {
        return;
      }
      setAutostart(enabled);
      setVersion(currentVersion);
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

  const changeLanguage = (next: Language) => {
    setLanguage(next);
    saveLanguage(next);
    // 立即生效，不重启（PRD §6.5）
    void i18n.changeLanguage(next);
  };

  const changeAutostart = (next: boolean) => {
    setFailure(null);
    setAutostart(next);
    void invoke("set_autostart", { enabled: next }).catch(() => {
      // 写注册表失败时以系统实际状态为准，不留下一个骗人的开关
      setAutostart(!next);
      setFailure(t("settings.autostartFailed"));
    });
  };

  const changeAutoUpdate = (next: boolean) => {
    setAutoUpdate(next);
    saveAutoUpdate(next);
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

  const style = { "--accent-settings": `var(${accent})` } as CSSProperties;

  return (
    <div className="settings" style={style}>
      <ul className="settings__list">
        <li className="settings__row">
          <span className="settings__label">{t("settings.language")}</span>
          <Segmented
            label={t("settings.language")}
            value={language}
            onChange={changeLanguage}
            options={[
              // 语言名用它自己的语言写，中英界面下都一样
              { value: "zh-CN", label: t("settings.languageZh") },
              { value: "en", label: t("settings.languageEn") },
            ]}
          />
        </li>

        <li className="settings__row">
          <span className="settings__label">{t("settings.autostart")}</span>
          <Toggle
            label={t("settings.autostart")}
            checked={autostart === true}
            disabled={autostart === null}
            onChange={changeAutostart}
          />
        </li>

        <li className="settings__row">
          <span className="settings__label">{t("settings.autoUpdate")}</span>
          <Toggle
            label={t("settings.autoUpdate")}
            checked={autoUpdate}
            onChange={changeAutoUpdate}
          />
        </li>

        <li className="settings__row">
          <span className="settings__label">{t("settings.clearClipboard")}</span>
          {confirming ? (
            <span className="settings__actions">
              <button
                type="button"
                className="settings__button"
                onClick={() => setConfirming(false)}
              >
                {t("settings.cancel")}
              </button>
              <button
                type="button"
                className="settings__button settings__button--danger"
                onClick={handleClear}
              >
                {t("settings.clearConfirm")}
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="settings__button"
              onClick={() => setConfirming(true)}
            >
              {t("settings.clear")}
            </button>
          )}
        </li>

        <li className="settings__row">
          <span className="settings__label">{t("settings.about")}</span>
          <span className="settings__about">
            <span className="settings__value">{version}</span>
            <button
              type="button"
              className="settings__link"
              onClick={openRepository}
            >
              {t("settings.repository")}
            </button>
            <span className="settings__value">{t("settings.license")}</span>
          </span>
        </li>
      </ul>

      <p
        className={`settings__note${failure ? " settings__note--danger" : ""}`}
        role={failure ? "alert" : undefined}
      >
        {failure ?? t("settings.clipboardNote")}
      </p>
    </div>
  );
}
