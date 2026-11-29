import React from "react";
import ReactDOM from "react-dom/client";

import "../App.css";
import "../locales/i18n";
import "../styles/tokens.css";
import { SettingsWindow } from "./SettingsWindow";

/**
 * 设置窗口的独立入口（`settings.html`）。
 *
 * 两个窗口仍然是同一个前端工程，但**入口分成两个页面**，而不是同一个
 * `index.html` 靠 `?window=settings` 分流：查询参数在任何一层被丢掉
 * （路径归一化、协议处理器、开发代理），设置窗口就会静默渲染成主界面——
 * 一个透明窗口里只有一颗胶囊，看起来正是「设置窗口打不开」。
 * 现在窗口形态由加载了哪个页面决定，不存在传错的可能。
 */
document.documentElement.dataset.window = "settings";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <SettingsWindow />
  </React.StrictMode>,
);
