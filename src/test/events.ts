import { act } from "react";

/**
 * 派发一次 `animationend`。
 *
 * jsdom 没有 AnimationEvent 构造函数，Testing Library 的 `fireEvent.animationEnd`
 * 会退化成普通 Event，React 19 在某些组合下收不到；直接 dispatch 一个冒泡的
 * Event 是最稳的写法。
 */
export function endAnimation(element: Element) {
  act(() => {
    element.dispatchEvent(new Event("animationend", { bubbles: true }));
  });
}
