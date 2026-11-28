import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// 测试配置与 vite.config.ts 分开：vite 8 的 defineConfig 不认 test 字段，
// 混在一起会让 vite.config.ts 出现类型错误，或者要额外引 reference。
export default defineConfig({
  plugins: [react()],
  test: {
    // Markdown / 未来的富文本渲染需要完整 DOM，不用 happy-dom
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
