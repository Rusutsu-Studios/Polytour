import { setLocale, useLanguageLost, useLocale } from "../i18n.js";
import { isLocale, LOCALE_LIST, LOCALES } from "../locales.js";
import { useSettings } from "../settings/store.js";

/** Every language under its own name, for the player who reads no other. */
export default function LanguagePicker({ id }: { id?: string }) {
  const { t } = useLocale();
  // The choice itself: the page follows as soon as its words have come.
  const { locale } = useSettings();
  const lost = useLanguageLost();
  return (
    <>
      <select
        id={id}
        aria-label={t("Langue", "Language")}
        value={locale}
        onChange={(event) => {
          if (isLocale(event.target.value)) setLocale(event.target.value);
        }}
      >
        {LOCALE_LIST.map((each) => (
          <option key={each} value={each} lang={each}>
            {LOCALES[each].name}
          </option>
        ))}
      </select>
      {lost && (
        <p className="language-lost" role="alert">
          {t(
            "Cette langue n’a pas pu être chargée. Rechargez la page pour réessayer.",
            "This language could not be loaded. Reload the page to try again.",
          )}
        </p>
      )}
    </>
  );
}
