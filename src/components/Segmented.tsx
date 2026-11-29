export type SegmentedOption<T extends string> = {
  value: T;
  label: string;
};

type Props<T extends string> = {
  value: T;
  options: readonly SegmentedOption<T>[];
  /** 分组名称，读屏用（PRD §7.8）。 */
  label: string;
  onChange: (next: T) => void;
};

/**
 * 分段控件（PRD §7.6）。
 *
 * 用 `aria-pressed` 而不是 tablist：它不切换页面区域，只是在一组互斥取值里选一个，
 * 声明成 tab 会让读屏期待配套的 tabpanel。
 */
export function Segmented<T extends string>({
  value,
  options,
  label,
  onChange,
}: Props<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            className={`segmented__item${active ? " segmented__item--active" : ""}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
