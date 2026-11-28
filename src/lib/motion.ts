/**
 * 面板动画时长（毫秒，PRD §3.5）。
 *
 * 这几个值同时被 CSS 动画与「动画结束超时兜底」使用，必须只有一处定义：
 * 两边各写一份，改了其中一处就会出现「动画还在播，状态已经切完」的撕裂。
 */
export const EXPAND_MS = 220;

export const COLLAPSE_MS = 180;

/** 动画事件丢失时的兜底余量：留几帧，避免和真实动画结束抢先后。 */
export const ANIMATION_FALLBACK_MARGIN_MS = 32;
