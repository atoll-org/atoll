import { describe, expect, it } from "vitest";

import indexHtml from "../../index.html?raw";
import settingsHtml from "../../settings.html?raw";

/**
 * 两个窗口 = 两个 HTML 入口。
 *
 * 这条约束是「设置窗口打不开」的根因修复：早先两个窗口共用 `index.html`，靠
 * `?window=settings` 分流，参数丢一次就静默渲染成主界面。现在只要入口文件接错，
 * 设置窗口里就会是胶囊，所以把「哪个页面加载哪个入口」钉在这里。
 */
describe("窗口入口", () => {
  it("设置窗口加载自己的入口", () => {
    expect(settingsHtml).toContain("/src/settings/main.tsx");
    expect(settingsHtml).not.toContain("/src/main.tsx");
  });

  it("主窗口不加载设置入口", () => {
    expect(indexHtml).toContain("/src/main.tsx");
    expect(indexHtml).not.toContain("settings");
  });

  it("两个入口各有一个挂载点", () => {
    expect(indexHtml).toContain('id="root"');
    expect(settingsHtml).toContain('id="root"');
  });
});
