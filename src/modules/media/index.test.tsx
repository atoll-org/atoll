import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "../../locales/i18n";
import type { MediaSnapshot } from "../../lib/media";
import type { MediaAccess } from "../context";

const mocks = vi.hoisted(() => ({
  media: {
    state: {
      snapshot: null as MediaSnapshot | null,
      cover: null as string | null,
      receivedAt: 0,
      // 显式放宽：字面量类型会让 setState 里的布尔值赋值失败
      ready: true as boolean,
    },
    playPause: vi.fn(),
    next: vi.fn(),
    previous: vi.fn(),
  } satisfies MediaAccess,
}));

vi.mock("../context", () => ({
  useAtollMedia: () => mocks.media,
  useAtollModule: () => ({
    id: "media",
    capabilities: ["media.read", "media.control"],
    can: () => true,
    resize: () => {},
  }),
}));

import { mediaModule } from "./index";

const Panel = mediaModule.component;
const Summary = mediaModule.compactSummary;

const playing: MediaSnapshot = {
  title: "夜航西飞",
  artist: "某歌手",
  album: "某专辑",
  duration_ms: 200_000,
  position_ms: 1_000,
  status: "playing",
  controls: { play: true, pause: true, next: true, previous: true },
  degraded: false,
};

function setState(patch: Partial<MediaAccess["state"]>) {
  mocks.media.state = {
    snapshot: null,
    cover: null,
    receivedAt: performance.now(),
    ready: true,
    ...patch,
  };
}

beforeEach(() => {
  mocks.media.playPause.mockClear();
  mocks.media.next.mockClear();
  mocks.media.previous.mockClear();
  setState({});
});

describe("媒体面板", () => {
  it("无会话时显示空状态", () => {
    render(<Panel />);

    expect(screen.getByText("No media playing")).toBeInTheDocument();
  });

  it("播放中显示曲目信息与时间，主按钮是暂停", () => {
    setState({ snapshot: playing });

    render(<Panel />);

    expect(screen.getByText("夜航西飞")).toBeInTheDocument();
    expect(screen.getByText("某歌手")).toBeInTheDocument();
    expect(screen.getByText("0:01")).toBeInTheDocument();
    expect(screen.getByText("3:20")).toBeInTheDocument();
    // 正在播放时按钮的动作是「暂停」
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
  });

  it("暂停时主按钮变成播放", () => {
    setState({ snapshot: { ...playing, status: "paused" } });

    render(<Panel />);

    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("三个控制按钮分别下发对应动作", () => {
    setState({ snapshot: playing });
    render(<Panel />);

    fireEvent.click(screen.getByRole("button", { name: "Previous track" }));
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    fireEvent.click(screen.getByRole("button", { name: "Next track" }));

    expect(mocks.media.previous).toHaveBeenCalled();
    expect(mocks.media.playPause).toHaveBeenCalled();
    expect(mocks.media.next).toHaveBeenCalled();
  });

  it("会话不支持切歌时按钮禁用", () => {
    setState({
      snapshot: {
        ...playing,
        controls: { play: true, pause: true, next: false, previous: false },
      },
    });

    render(<Panel />);

    expect(screen.getByRole("button", { name: "Next track" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Previous track" })).toBeDisabled();
  });

  it("时长未知时总时间显示为占位而不是 0:00", () => {
    setState({ snapshot: { ...playing, duration_ms: 0 } });

    render(<Panel />);

    expect(screen.getByText("--:--")).toBeInTheDocument();
  });

  it("有封面时渲染图片，没有时用音符占位", () => {
    setState({ snapshot: playing });
    const { container, rerender } = render(<Panel />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector(".media__cover--placeholder")).not.toBeNull();

    setState({ snapshot: playing, cover: "data:image/png;base64,AAAA" });
    rerender(<Panel />);

    const image = container.querySelector("img");
    expect(image).not.toBeNull();
    expect(image?.getAttribute("src")).toBe("data:image/png;base64,AAAA");
  });

  it("降级态不显示歌名歌手，只表态在运行", () => {
    setState({ snapshot: { ...playing, degraded: true, title: "", artist: "" } });

    const { container } = render(<Panel />);

    expect(screen.getByText("NetEase Cloud Music")).toBeInTheDocument();
    expect(screen.getByText("Running")).toBeInTheDocument();
    expect(screen.getByText("Track info unavailable")).toBeInTheDocument();
    // 进度条整段被提示文案替换
    expect(container.querySelector(".media__bar")).toBeNull();
    // 状态未知时主按钮用表面色，不能看起来很确定
    expect(
      container.querySelector(".media__control--unknown"),
    ).not.toBeNull();
  });

  it("降级态即使有封面也不显示——封面同样不可靠", () => {
    setState({ snapshot: { ...playing, degraded: true }, cover: "data:image/jpeg;base64,BB" });

    const { container } = render(<Panel />);

    expect(container.querySelector("img")).toBeNull();
  });
});

describe("媒体紧凑摘要", () => {
  it("无会话时不渲染", () => {
    const { container } = render(<Summary />);

    expect(container.textContent).toBe("");
  });

  it("显示歌名与歌手两段，便于各自截断", () => {
    setState({ snapshot: playing });

    const { container } = render(<Summary />);

    expect(container.querySelector(".capsule__title")?.textContent).toBe("夜航西飞");
    expect(container.querySelector(".capsule__artist")?.textContent).toBe("某歌手");
  });

  it("没有歌手时只显示歌名，不留下孤零零的分隔符", () => {
    setState({ snapshot: { ...playing, artist: "" } });

    const { container } = render(<Summary />);

    expect(container.textContent).toBe("夜航西飞");
    expect(container.querySelector(".capsule__separator")).toBeNull();
  });

  it("降级态显示网易云音乐", () => {
    setState({ snapshot: { ...playing, degraded: true, title: "", artist: "" } });

    const { container } = render(<Summary />);

    expect(container.textContent).toBe("NetEase Cloud Music");
  });
});
