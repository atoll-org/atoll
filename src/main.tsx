import React from "react";
import ReactDOM from "react-dom/client";

import App from "./App";
import "./App.css";
import "./locales/i18n";
import "./styles/tokens.css";

/**
 * 胶囊窗口的入口（`index.html`）。
 *
 * 设置窗有自己的页面 `settings.html` 与入口 `settings/main.tsx`，两个窗口不再
 * 共用一个入口再按查询参数分流——参数丢一次就会渲染成错的界面，而且不会有任何
 * 报错，只是「窗口打开了但里面不是设置」。这里是主界面唯一入口，别无分支。
 */
document.documentElement.dataset.window = "main";

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
