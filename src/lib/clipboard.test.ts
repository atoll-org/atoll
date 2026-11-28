import { describe, expect, it } from "vitest";

import { previewText, relativeTime, summaryText, SUMMARY_LIMIT } from "./clipboard";

describe("relativeTime", () => {
  const now = 1_700_000_000_000;

  it("一分钟以内算刚刚", () => {
    expect(relativeTime(now - 59_000, now)).toEqual({ unit: "now", value: 0 });
  });

  it("按分钟取整", () => {
    expect(relativeTime(now - 60_000, now)).toEqual({ unit: "minute", value: 1 });
    expect(relativeTime(now - 3 * 60_000 - 40_000, now)).toEqual({
      unit: "minute",
      value: 3,
    });
  });

  it("满一小时切到小时", () => {
    expect(relativeTime(now - 59 * 60_000, now).unit).toBe("minute");
    expect(relativeTime(now - 60 * 60_000, now)).toEqual({ unit: "hour", value: 1 });
    expect(relativeTime(now - 5 * 3_600_000, now)).toEqual({ unit: "hour", value: 5 });
  });

  it("满一天切到天", () => {
    expect(relativeTime(now - 24 * 3_600_000, now)).toEqual({ unit: "day", value: 1 });
  });

  it("未来时间按刚刚处理，不出现负数", () => {
    expect(relativeTime(now + 5_000, now)).toEqual({ unit: "now", value: 0 });
    expect(relativeTime(now + 5_000, now).value).toBe(0);
  });
});

describe("summaryText", () => {
  it("短文本原样返回", () => {
    expect(summaryText("一段短文本")).toBe("一段短文本");
  });

  it("超长文本截到上限并补省略号", () => {
    const text = "字".repeat(SUMMARY_LIMIT + 10);

    const summary = summaryText(text);

    // 30 个字符 + 省略号
    expect(Array.from(summary)).toHaveLength(SUMMARY_LIMIT + 1);
    expect(summary.endsWith("…")).toBe(true);
  });

  it("换行与连续空白折成单个空格", () => {
    expect(summaryText("第一行\n第二行\t 第三行")).toBe("第一行 第二行 第三行");
  });

  it("按字符而不是字节截断，中文不会被切半个", () => {
    const summary = summaryText("中".repeat(SUMMARY_LIMIT + 1));

    expect(summary).toBe(`${"中".repeat(SUMMARY_LIMIT)}…`);
  });
});

describe("previewText", () => {
  it("折叠换行以便单行显示", () => {
    expect(previewText("a\n\nb")).toBe("a b");
  });

  it("不截断内容，交给 CSS 处理省略", () => {
    const text = "x".repeat(500);

    expect(previewText(text)).toBe(text);
  });
});
