import { type ReactNode, useId } from "react";
import Icon, { type IconName } from "./Icon.js";

/** One row of the settings sheet whose answer is a short list of choices. */
export default function SegmentedSetting<Value extends string>({
  icon,
  label,
  options,
  value,
  onChange,
  className = "",
}: {
  icon: IconName;
  label: string;
  /** Choices with a picture become large cards. */
  options: readonly { value: Value; label: string; art?: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`settings-row settings-choice ${className}`}>
      <legend>
        <Icon name={icon} size={24} />
        {label}
      </legend>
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
            {option.art}
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
