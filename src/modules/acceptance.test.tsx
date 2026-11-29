import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "../locales/i18n";
import { Capsule } from "../components/Capsule";
import { Panel } from "../components/Panel";
import { useAtollModule } from "./context";
import { REGISTRY } from "./registry";
import { validateModules, type ModuleDefinition } from "./types";

/**
 * PRD §5.2 的验收：加一个模块 = 一条注册表条目 + 一个组件文件，宿主不改。
 *
 * 下面的示例模块只用了公开契约（`ModuleDefinition` 与 `useAtollModule`）：
 * 它通过校验、被胶囊与面板正常渲染，就说明宿主没有对具体模块做任何假设。
 * 示例只存在于测试里，不进注册表——真模块要能这样写才算契约成立。
 */
function HelloIcon({ size = 16 }: { size?: number }) {
  return <svg width={size} height={size} aria-hidden="true" />;
}

function HelloPanel() {
  const api = useAtollModule();
  return (
    <div>
      <span>Hello World</span>
      <span>{api.can("media.read") ? "可读媒体" : "不可读媒体"}</span>
      <button type="button" onClick={() => api.resize(120)}>
        调整高度
      </button>
    </div>
  );
}

const helloModule: ModuleDefinition = {
  id: "hello",
  name: { zh: "示例", en: "Hello" },
  icon: HelloIcon,
  accent: "--accent-todo",
  compactSummary: () => <span>示例摘要</span>,
  component: HelloPanel,
  capabilities: ["todo.read", "window.resize"],
  expandedHeight: 200,
};

const modules = [...REGISTRY, helloModule];

/** 与模块无关的宿主 props：设置入口、左右切换与高度由宿主管，示例模块不关心。 */
const hostProps = {
  onStep: () => {},
  onOpenSettings: () => {},
  compactWidth: 200,
  contentHeight: 200,
};

describe("Hello World 验收", () => {
  it("新增模块只靠契约就能通过注册表校验", () => {
    expect(validateModules(modules)).toEqual([]);
  });

  it("面板按注册表渲染新模块的圆点与内容，宿主无需改动", () => {
    render(
      <Panel
        modules={modules}
        activeId="hello"
        onSelect={() => {}}
        phase="open"
        onAnimationEnd={() => {}}
        onResize={() => {}}
        {...hostProps}
      />,
    );

    expect(screen.getByRole("button", { name: "Hello" })).toBeInTheDocument();
    expect(screen.getByText("Hello World")).toBeInTheDocument();
  });

  it("胶囊渲染新模块的摘要", () => {
    render(<Capsule module={helloModule} />);

    expect(screen.getByText("示例摘要")).toBeInTheDocument();
  });

  it("模块通过能力代理拿到的是自己声明的权限", () => {
    render(
      <Panel
        modules={modules}
        activeId="hello"
        onSelect={() => {}}
        phase="open"
        onAnimationEnd={() => {}}
        onResize={() => {}}
        {...hostProps}
      />,
    );

    // 只声明了 todo.read，够不着 media.read
    expect(screen.getByText("不可读媒体")).toBeInTheDocument();
  });

  it("模块请求的高度经代理钳在自己声明的范围内", () => {
    const onResize = vi.fn();
    render(
      <Panel
        modules={modules}
        activeId="hello"
        onSelect={() => {}}
        phase="open"
        onAnimationEnd={() => {}}
        onResize={onResize}
        {...hostProps}
      />,
    );

    fireEvent.click(screen.getByText("调整高度"));

    expect(onResize).toHaveBeenCalledWith(120);
  });
});
