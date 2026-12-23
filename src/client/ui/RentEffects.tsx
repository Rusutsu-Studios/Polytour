import { useLocale } from "../i18n.js";
import Icon, { type IconName } from "./Icon.js";
import type { RentEffect } from "./rent-effects.js";
import "./RentEffects.css";

const ICONS: Record<RentEffect["source"], IconName> = {
  country: "crown",
  festival: "flag",
  championship: "trophy",
};

/** What multiplies a rent, one small tag each. */
export default function RentEffects({
  effects,
}: {
  effects: readonly RentEffect[];
}) {
  const { t } = useLocale();
  if (effects.length === 0) return null;
  const names: Record<RentEffect["source"], string> = {
    country: t("Monopole", "Full country"),
    festival: t("Festival", "Festival"),
    championship: t("Championnat", "Championship"),
  };
  return (
    <ul
      className="rent-effects"
      aria-label={t("Bonus sur le loyer", "Rent bonuses")}
    >
      {effects.map(({ source, multiplier }) => (
        <li key={source} className="toy-tag" data-source={source}>
          <Icon name={ICONS[source]} size={17} />
          <span className="rent-effect-name">{names[source]}</span> ×
          {multiplier}
        </li>
      ))}
    </ul>
  );
}
