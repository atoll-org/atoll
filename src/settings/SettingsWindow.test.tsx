import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  invoke: vi.fn((_name: string, _args?: unknown): Promise<unknown> => Promise.resolve(null)),
}));

vi.mock("@tauri-apps/api/core", () => ({ invoke: mocks.invoke }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: () => Promise.resolve(() => {}),
}));

import "../locales/i18n";
import { resetSettingsStoreForTests } from "../lib/settingsStore";
import { CLEAR_CONFIRM_MS, SettingsWindow } from "./SettingsWindow";

const CURRENT = {
  language: "en",
  autoUpdate: true,
  showClock: true,
  animations: true,
};

function installRuntime(overrides: Record<string, unknown> = {}) {
  mocks.invoke.mockImplementation((name) => {
    if (name in overrides) {
      return Promise.resolve(overrides[name]);
    }
    switch (name) {
      case "settings_get":
        return Promise.resolve(CURRENT);
      case "autostart_enabled":
        return Promise.resolve(true);
      case "app_version":
        return Promise.resolve("0.1.0");
      default:
        return Promise.resolve(null);
    }
  });
}

/** 等首帧的两条查询落地，之后的断言才不会被「还在加载」干扰。 */
async function renderWindow() {
  const view = render(<SettingsWindow />);
  await waitFor(() =>
    expect(
      screen.getByRole("switch", { name: "Launch at login" }),
    ).toBeEnabled(),
  );
  return view;
}

describe("设置窗口", () => {
  beforeEach(() => {
    localStorage.clear();
    resetSettingsStoreForTests();
    mocks.invoke.mockClear();
    installRuntime();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("默认停在通用分区", async () => {
    await renderWindow();

    expect(screen.getByRole("button", { name: "General" })).toHaveAttribute(
      "aria-current",
      "true",
    );
    expect(screen.getByRole("switch", { name: "Launch at login" })).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Check for updates automatically" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("切到外观分区只显示外观项", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "Appearance" }));

    expect(screen.getByRole("switch", { name: "Show clock" })).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "Interface animations" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear" })).toBeNull();
  });

  it("自启状态未知前开关禁用，问到了才开放", async () => {
    let resolveAutostart: (value: boolean) => void = () => {};
    mocks.invoke.mockImplementation((name) => {
      if (name === "autostart_enabled") {
        return new Promise<boolean>((resolve) => {
          resolveAutostart = resolve;
        });
      }
      return Promise.resolve(name === "app_version" ? "0.1.0" : CURRENT);
    });
    render(<SettingsWindow />);

    const toggle = screen.getByRole("switch", { name: "Launch at login" });
    expect(toggle).toBeDisabled();

    resolveAutostart(false);
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toHaveAttribute("aria-checked", "false");
  });

  it("自启写失败时回滚开关并给出提示", async () => {
    await renderWindow();
    mocks.invoke.mockImplementation((name) =>
      name === "set_autostart"
        ? Promise.reject(new Error("注册表被拦"))
        : Promise.resolve(null),
    );

    fireEvent.click(screen.getByRole("switch", { name: "Launch at login" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not change the startup entry",
      ),
    );
    expect(
      screen.getByRole("switch", { name: "Launch at login" }),
    ).toHaveAttribute("aria-checked", "true");
  });

  it("切换语言下发设置命令", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "简体中文" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("settings_set_language", {
        language: "zh-CN",
      }),
    );
  });

  it("清空剪贴板要先确认，确认后才真清", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(mocks.invoke).not.toHaveBeenCalledWith("clipboard_clear");
    fireEvent.click(screen.getByRole("button", { name: "Clear now" }));

    await waitFor(() =>
      expect(mocks.invoke).toHaveBeenCalledWith("clipboard_clear"),
    );
  });

  it("取消后不动剪贴板", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(mocks.invoke).not.toHaveBeenCalledWith("clipboard_clear");
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("确认按钮停留超时后自动收回，不留一个一点就删的按钮", async () => {
    await renderWindow();
    vi.useFakeTimers();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("button", { name: "Clear now" })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(CLEAR_CONFIRM_MS);
    });

    expect(screen.queryByRole("button", { name: "Clear now" })).toBeNull();
    expect(screen.getByRole("button", { name: "Clear" })).toBeInTheDocument();
  });

  it("清空失败时保留提示而不是假装成功", async () => {
    await renderWindow();
    mocks.invoke.mockImplementation((name) =>
      name === "clipboard_clear"
        ? Promise.reject(new Error("剪贴板被占用"))
        : Promise.resolve(null),
    );
    const silence = vi.spyOn(console, "error").mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear now" }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Clearing failed"),
    );
    silence.mockRestore();
  });

  it("Esc 关闭窗口", async () => {
    await renderWindow();

    fireEvent.keyDown(window, { key: "Escape" });

    expect(mocks.invoke).toHaveBeenCalledWith("close_settings");
  });

  it("右上角关闭按钮关闭窗口", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "Close settings" }));

    expect(mocks.invoke).toHaveBeenCalledWith("close_settings");
  });

  it("关于分区显示版本与仓库入口", async () => {
    await renderWindow();

    fireEvent.click(screen.getByRole("button", { name: "About" }));

    expect(screen.getByText("0.1.0")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open on GitHub" }));

    expect(mocks.invoke).toHaveBeenCalledWith("open_external", {
      url: "https://github.com/atoll-org/atoll",
    });
  });
});
