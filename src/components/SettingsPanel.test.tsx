import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import i18n from "../locales/i18n";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: unknown) => Promise<unknown>>(),
  clearClipboard: vi.fn<() => Promise<boolean>>(),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("../lib/clipboardStore", () => ({
  clearClipboard: mocks.clearClipboard,
}));

import { CLEAR_CONFIRM_MS, SettingsPanel } from "./SettingsPanel";

const REPOSITORY_URL = "https://github.com/atoll-org/atoll";

function renderPanel() {
  return render(<SettingsPanel accent="--accent-todo" />);
}

const autostartSwitch = () =>
  screen.getByRole("switch", { name: "Launch at login" });
const autoUpdateSwitch = () =>
  screen.getByRole("switch", { name: "Check for updates automatically" });

beforeEach(async () => {
  localStorage.clear();
  await i18n.changeLanguage("en");
  mocks.invoke.mockReset();
  mocks.invoke.mockImplementation((command) => {
    if (command === "autostart_enabled") {
      return Promise.resolve(false);
    }
    if (command === "app_version") {
      return Promise.resolve("0.1.0");
    }
    return Promise.resolve(undefined);
  });
  mocks.clearClipboard.mockReset();
  mocks.clearClipboard.mockResolvedValue(true);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("设置页 · 开机自启", () => {
  it("开关反映系统里的真实状态", async () => {
    mocks.invoke.mockImplementation((command) =>
      Promise.resolve(command === "autostart_enabled" ? true : ""),
    );

    renderPanel();

    await waitFor(() => expect(autostartSwitch()).toHaveAttribute("aria-checked", "true"));
  });

  it("读不到系统状态时开关禁用，而不是显示成关闭", async () => {
    mocks.invoke.mockImplementation((command) => {
      if (command === "autostart_enabled") {
        return Promise.reject(new Error("registry busy"));
      }
      return Promise.resolve("");
    });

    renderPanel();

    await waitFor(() => expect(autostartSwitch()).toBeDisabled());
  });

  it("点开关下发目标值而不是取反后的值", async () => {
    renderPanel();
    await waitFor(() => expect(autostartSwitch()).toBeEnabled());

    fireEvent.click(autostartSwitch());

    expect(mocks.invoke).toHaveBeenCalledWith("set_autostart", { enabled: true });
    await waitFor(() => expect(autostartSwitch()).toHaveAttribute("aria-checked", "true"));
  });

  it("写入失败时开关回滚并给出提示", async () => {
    mocks.invoke.mockImplementation((command) => {
      if (command === "autostart_enabled") {
        return Promise.resolve(false);
      }
      if (command === "set_autostart") {
        return Promise.reject(new Error("blocked by policy"));
      }
      return Promise.resolve("");
    });

    renderPanel();
    await waitFor(() => expect(autostartSwitch()).toBeEnabled());

    fireEvent.click(autostartSwitch());

    await waitFor(() => expect(autostartSwitch()).toHaveAttribute("aria-checked", "false"));
    expect(screen.getByRole("alert")).toHaveTextContent("system policy");
  });
});

describe("设置页 · 语言", () => {
  it("切换后立即生效并持久化，无需重启", async () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "简体中文" }));

    expect(localStorage.getItem("atoll.language")).toBe("zh-CN");
    // 文案当场变中文，说明 changeLanguage 真的走通了
    await waitFor(() => expect(screen.getByText("语言")).toBeInTheDocument());
    expect(i18n.language).toBe("zh-CN");
  });

  it("当前语言所在的分段是选中态", () => {
    renderPanel();

    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "简体中文" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });
});

describe("设置页 · 自动检查更新", () => {
  it("默认开启，点一下关掉并写入偏好", async () => {
    renderPanel();
    await waitFor(() => expect(autoUpdateSwitch()).toHaveAttribute("aria-checked", "true"));

    fireEvent.click(autoUpdateSwitch());

    expect(localStorage.getItem("atoll.autoUpdate")).toBe("0");
    expect(autoUpdateSwitch()).toHaveAttribute("aria-checked", "false");
  });
});

describe("设置页 · 清空剪贴板", () => {
  it("始终显示隐私提示", () => {
    renderPanel();

    expect(screen.getByText(/every text you have copied/)).toBeInTheDocument();
  });

  it("第一次点击只进入确认态，不清空", () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(mocks.clearClipboard).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Clear now" })).toBeInTheDocument();
  });

  it("取消后回到初始态，仍然不清空", () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mocks.clearClipboard).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("确认后才真正清空", async () => {
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    fireEvent.click(screen.getByRole("button", { name: "Clear now" }));

    await waitFor(() => expect(mocks.clearClipboard).toHaveBeenCalledTimes(1));
  });

  it("确认态超时自动取消，不留下一个待执行的删除", () => {
    vi.useFakeTimers();
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    act(() => {
      vi.advanceTimersByTime(CLEAR_CONFIRM_MS);
    });

    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    expect(mocks.clearClipboard).not.toHaveBeenCalled();
  });

  it("清空失败时明确告知历史还在", async () => {
    mocks.clearClipboard.mockResolvedValue(false);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear now" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("still there"),
    );
  });
});

describe("设置页 · 关于", () => {
  it("显示版本号与许可证", async () => {
    renderPanel();

    await waitFor(() => expect(screen.getByText("0.1.0")).toBeInTheDocument());
    expect(screen.getByText("MIT")).toBeInTheDocument();
  });

  it("点 GitHub 走宿主的外链命令，而不是在应用里导航", async () => {
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "GitHub" }));

    expect(mocks.invoke).toHaveBeenCalledWith("open_external", {
      url: REPOSITORY_URL,
    });
  });

  it("打开浏览器失败时给出提示", async () => {
    mocks.invoke.mockImplementation((command) => {
      if (command === "open_external") {
        return Promise.reject(new Error("no handler"));
      }
      return Promise.resolve("");
    });
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "GitHub" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("browser"),
    );
  });
});
