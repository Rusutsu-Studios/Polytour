import { useId } from "react";

/** One row of the settings sheet whose answer is a short list of choices. */
export default function SegmentedSetting<Value extends string>({
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`settings-row settings-choice ${className}`}>
      <legend>{label}</legend>
      <div className="settings-segments toy-segments">
        {options.map((option) => (
          <label
            key={option.value}
            className="toy-segment"
            data-selected={value === option.value}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
