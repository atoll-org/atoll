import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// 不开 globals 时 RTL 不会自动注册 cleanup，每个 render 都会留在 document 里，
// 下一个用例的查询会命中多个同名元素而报「Found multiple elements」。
afterEach(() => {
  cleanup();
});
