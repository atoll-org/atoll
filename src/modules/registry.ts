import { clipboardModule } from "./clipboard";
import { mediaModule } from "./media";
import { todoModule } from "./todo";
import { validateModules, type ModuleDefinition } from "./types";

/**
 * 内置模块注册表（PRD §5.2）。
 *
 * v0.1 全部静态注册、编译进宿主，不做动态加载——先用三个模块把接口跑热，
 * 再抽加载机制。加一个模块只需要改这里加一条 + 写一个组件目录。
 */
export const REGISTRY: readonly ModuleDefinition[] = [
  mediaModule,
  clipboardModule,
  todoModule,
];

// 注册表坏了要在启动时立刻炸掉，而不是等到切到某个 tab 才发现高度是 NaN
const problems = validateModules(REGISTRY);
if (problems.length > 0) {
  throw new Error(`模块注册表校验失败：\n${problems.join("\n")}`);
}
