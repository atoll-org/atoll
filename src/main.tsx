import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import "./App.css";
import "./locales/i18n";
import { SettingsWindow } from "./settings/SettingsWindow";
import "./styles/tokens.css";

/**
 * 两个窗口共用一个 bundle，靠 URL 上的 `window` 参数分流（PRD §7.6）。
 *
 * 独立窗口而不是面板内切页：设置项会随版本变多，塞进 456 宽的面板里既放不下，
 * 也会把「看信息」的主界面挤成设置页。
 */
const windowKind =
  new URLSearchParams(window.location.search).get("window") ?? "main";
const isSettings = windowKind === "settings";

// CSS 靠这个标记区分两个窗口的布局（胶囊窗口要留 10px 给阴影，设置窗口不要）
document.documentElement.dataset.window = windowKind;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{isSettings ? <SettingsWindow /> : <App />}</React.StrictMode>,
);
