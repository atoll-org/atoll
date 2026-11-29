/**
 * 键盘输入的宿主判定（PRD §3.4）。
 *
 * 窗口常态带 `WS_EX_NOACTIVATE`：点它不抢前台应用的键盘，这是「不打断当前应用」
 * 的前提。待办输入框却需要真实输入，所以只有当焦点落在会吃键盘的元素上时，
 * 宿主才临时撤销该样式，失焦后恢复。
 *
 * 判定放在宿主侧、按元素类型自动识别，而不是让模块自己申请撤销：哪个模块能
 * 把窗口变成可激活态，就等于能绕开「不打断当前应用」这条底线。
 */

/** 这些标签天然需要键盘输入。 */
const TEXT_TAGS = new Set(["textarea", "select"]);

/**
 * 不接收文本的 input 类型。
 *
 * `<input type="checkbox">` 也会触发 focusin，但它只需要空格键；为它接管前台
 * 会让窗口白白抢一次焦点，用户正在别处打字时就会丢字。
 */
const NON_TEXT_INPUT_TYPES = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

type MaybeElement = {
  tagName?: unknown;
  type?: unknown;
  isContentEditable?: unknown;
};

/** 焦点落在这个节点上时，是否应该让窗口接管键盘。 */
export function takesKeyboardInput(node: unknown): boolean {
  if (typeof node !== "object" || node === null) {
    return false;
  }

  const element = node as MaybeElement;
  if (element.isContentEditable === true) {
    return true;
  }
  if (typeof element.tagName !== "string") {
    return false;
  }

  const tag = element.tagName.toLowerCase();
  if (tag === "input") {
    const type = typeof element.type === "string" ? element.type.toLowerCase() : "text";
    return !NON_TEXT_INPUT_TYPES.has(type);
  }
  return TEXT_TAGS.has(tag);
}
