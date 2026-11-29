type Props = {
  checked: boolean;
  /** 无障碍名称，由调用处的文案提供（PRD §7.8）。 */
  label: string;
  disabled?: boolean;
  onChange: (next: boolean) => void;
};

/**
 * 开关（PRD §7.6）。
 *
 * 用 `role="switch"` 直接反映状态，读屏会说「开/关」，而不是「按钮」。
 * 圆点位置由 CSS 的 `left` 控制：绝对定位元素的 `translate` 依赖静态位置，
 * 在 `text-align: center` 下会先算到轨道中间再溢出。
 */
export function Toggle({ checked, label, disabled = false, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`toggle${checked ? " toggle--on" : ""}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle__knob" />
    </button>
  );
}
