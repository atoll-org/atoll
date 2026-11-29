/** 图标统一用 currentColor 着色，尺寸由使用处决定。 */

type IconProps = {
  className?: string;
  size?: number;
};

/** 媒体暂停符号：两个圆角竖条（对齐参考图折叠态的媒体指示）。 */
export function MediaIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="3.5" y="3" width="3.2" height="10" rx="1.6" />
      <rect x="9.3" y="3" width="3.2" height="10" rx="1.6" />
    </svg>
  );
}

/** 返回：左向角标。模块切换的左箭头与设置页的返回共用。 */
export function BackIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M10.2 3.4L5.6 8l4.6 4.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 前进：右向角标。 */
export function ForwardIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M5.8 3.4L10.4 8l-4.6 4.6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 设置入口：八齿齿轮。
 *
 * 齿形是按 8 个梯形齿算出来的闭合路径，加上 `evenodd` 挖出的轴孔——不是
 * 「圆 + 八条射线」：后者在 16px 下读起来是一个小太阳，一眼认不出是设置。
 * 轴孔是路径的一部分而不是盖一块底色，悬停换背景时洞才不会露馅。
 */
export function SettingsIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6.63.93h2.74l-.1 2.65.96.4 1.8-1.95 1.94 1.94-1.95 1.8.4.96 2.65-.1v2.74l-2.65-.1-.4.96 1.95 1.8-1.94 1.94-1.8-1.95-.96.4.1 2.65H6.63l.1-2.65-.96-.4-1.8 1.95-1.94-1.94 1.95-1.8-.4-.96-2.65.1V6.63l2.65.1.4-.96-1.95-1.8 1.94-1.94 1.8 1.95.96-.4zM10 8a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z"
      />
    </svg>
  );
}

/** 播放：实心三角形，右侧留 1px 视觉补偿（三角几何重心偏左）。 */
export function PlayIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M5.2 3.3a.6.6 0 0 1 .9-.5l6.2 4.2a.6.6 0 0 1 0 1l-6.2 4.2a.6.6 0 0 1-.9-.5z" />
    </svg>
  );
}

/** 暂停：与 MediaIcon 同形，但用在控制区，尺寸不同。 */
export function PauseIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="4" y="3" width="2.8" height="10" rx="1.4" />
      <rect x="9.2" y="3" width="2.8" height="10" rx="1.4" />
    </svg>
  );
}

/** 上一首：竖线 + 左向三角。 */
export function PreviousIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <rect x="3" y="3.5" width="1.6" height="9" rx="0.8" />
      <path d="M12.6 3.6v8.8a.5.5 0 0 1-.78.42L5.9 8.42a.5.5 0 0 1 0-.84l5.92-4.4a.5.5 0 0 1 .78.42z" />
    </svg>
  );
}

/** 下一首：右向三角 + 竖线。 */
export function NextIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M3.4 3.6v8.8a.5.5 0 0 0 .78.42l5.92-4.4a.5.5 0 0 0 0-.84L4.18 3.18a.5.5 0 0 0-.78.42z" />
      <rect x="11.4" y="3.5" width="1.6" height="9" rx="0.8" />
    </svg>
  );
}

/** 音符：无封面时的占位（PRD §7.5.3）。 */
export function NoteIcon({ className, size = 20 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M15.4 2.3a.7.7 0 0 0-.86-.68l-6.6 1.5a.7.7 0 0 0-.54.68v8.06a2.9 2.9 0 1 0 1.4 2.5V6.1l5.2-1.18v5.05a2.9 2.9 0 1 0 1.4 2.5z" />
    </svg>
  );
}

/** 剪贴板：夹板 + 顶部卡扣。模块图标与空状态共用。 */
export function ClipboardIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3.2"
        y="2.8"
        width="9.6"
        height="11"
        rx="1.8"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M6 2.8V2.2a.9.9 0 0 1 .9-.9h2.2a.9.9 0 0 1 .9.9v.6z"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path
        d="M6 7h4M6 9.6h4"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 文本类型标记：三条横线，用于列表项左侧的类型图标。 */
export function TextIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M3 4.5h10M3 8h7M3 11.5h9"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 待办：方框内一个对勾。模块图标与空状态共用。 */
export function TodoIcon({ className, size = 14 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="2.6"
        y="2.6"
        width="10.8"
        height="10.8"
        rx="2.6"
        stroke="currentColor"
        strokeWidth="1.3"
      />
      <path
        d="M5.4 8.2l1.9 1.9 3.5-3.7"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 已完成的对勾：放在强调色方块里，取 currentColor（由 CSS 定为白色）。 */
export function CheckIcon({ className, size = 12 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.4 6.3l2.4 2.4 4.8-5.2"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 删除：交叉的两笔。悬停待办行时出现。 */
export function CloseIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M4.4 4.4l7.2 7.2M11.6 4.4l-7.2 7.2"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
