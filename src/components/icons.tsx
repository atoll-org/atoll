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

/** 设置入口：圆形加八向齿。 */
export function SettingsIcon({ className, size = 16 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="2.2" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="M8 1v1.8M8 13.2V15M1 8h1.8M13.2 8H15M3.05 3.05l1.28 1.28M11.67 11.67l1.28 1.28M12.95 3.05l-1.28 1.28M4.33 11.67l-1.28 1.28"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}
