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
