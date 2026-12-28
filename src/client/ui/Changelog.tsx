import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { APP_VERSION } from "../../shared/version.js";
import { en, useLocale } from "../i18n.js";
import Icon from "./Icon.js";
import "./Changelog.css";

/** The release notes, in the languages they are written in, fetched when opened. */
const NOTES = {
  fr: {
    file: "CHANGELOG.fr.md",
    load: () => import("../../../CHANGELOG.fr.md?raw"),
  },
  en: { file: "CHANGELOG.md", load: () => import("../../../CHANGELOG.md?raw") },
};

function releases(source: string) {
  return [
    ...source.matchAll(
      /^## \[([^\]]+)\](?: - (\d{4}-\d{2}-\d{2}))?\r?\n([\s\S]*?)(?=^## \[|$(?![\s\S]))/gm,
    ),
  ]
    .filter((match) => match[3].trim())
    .map((match) => ({ version: match[1], date: match[2], body: match[3] }));
}

function inlineNote(text: string) {
  // French puts a space before these signs and inside numbers: no line ends there.
  const unbroken = text
    .replace(/ (?=[:;!?%»])/g, "\u00a0")
    .replace(/(\d) (?=\d{3}\b)/g, "$1\u00a0");
  return unbroken.split(/(`[^`]+`)/g).map((part, index) =>
    part.startsWith("`") ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: Static source tokens never reorder independently.
      <code key={index}>{part.slice(1, -1)}</code>
    ) : (
      part
    ),
  );
}

export default function Changelog() {
  const { t, locale } = useLocale();
  const written = locale === "fr" ? "fr" : "en";
  const id = useId();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<{
    written: keyof typeof NOTES;
    text: string;
  }>();
  const [failed, setFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const element = dialog.current;
    element?.showModal();
    heading.current?.focus();
    return () => {
      element?.close();
      trigger.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setFailed(false);
    NOTES[written].load().then(
      ({ default: text }) => {
        if (!cancelled) setNotes({ written, text });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [open, written]);

  const category = (label: string) => {
    if (label === "Added") return t("Ajouts", "Added");
    if (label === "Changed") return t("Modifications", "Changed");
    if (label === "Fixed") return t("Corrections", "Fixed");
    return label;
  };

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="version-trigger"
        aria-label={t(
          `Version ${APP_VERSION} : voir les nouveautés`,
          en`Version ${APP_VERSION}: view changelog`,
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(true)}
      >
        v{APP_VERSION}
        <Icon name="journal" size={13} />
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            id={id}
            className="changelog-dialog"
            aria-labelledby={`${id}-title`}
            aria-describedby={`${id}-note`}
            onCancel={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setOpen(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
              }
            }}
            onClose={() => setOpen(false)}
          >
            <header className="toy-plate">
              <div>
                <h2
                  ref={heading}
                  tabIndex={-1}
                  id={`${id}-title`}
                  className="stroked"
                >
                  {t("Nouveautés", "What's new")}
                </h2>
                <p id={`${id}-note`}>
                  {t(
                    "Le journal des versions de Polytour",
                    "Polytour release history",
                  )}
                </p>
              </div>
              <button
                type="button"
                className="icon-button"
                aria-label={t("Fermer les nouveautés", "Close changelog")}
                onClick={() => setOpen(false)}
              >
                <Icon name="close" size={22} />
              </button>
            </header>
            <section
              className="changelog-scroll"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users need to scroll the release history independently of the fixed header.
              tabIndex={0}
              aria-label={t("Historique des versions", "Release history")}
            >
              {failed ? (
                <p role="alert">
                  {t(
                    "Impossible de charger les notes. Fermez puis rouvrez cette fenêtre pour réessayer.",
                    "Could not load release notes. Close and reopen this window to try again.",
                  )}
                </p>
              ) : notes?.written !== written ? (
                <p role="status">
                  {t("Chargement des notes…", "Loading release notes…")}
                </p>
              ) : (
                <>
                  {locale !== "fr" && locale !== "en" && (
                    <p>
                      {t(
                        "Ces notes sont écrites en français et en anglais.",
                        "These notes are written in English and in French.",
                      )}
                    </p>
                  )}
                  {releases(notes.text).map((release) => (
                    <section
                      key={release.version}
                      className="changelog-release"
                      data-current={release.version === APP_VERSION}
                    >
                      <div className="changelog-release-heading">
                        <h3>
                          {release.date
                            ? `v${release.version}`
                            : t("À venir", "Upcoming")}
                        </h3>
                        {release.date && (
                          <time dateTime={release.date}>
                            {new Intl.DateTimeFormat(locale, {
                              dateStyle: "long",
                              timeZone: "UTC",
                            }).format(new Date(`${release.date}T00:00:00Z`))}
                          </time>
                        )}
                        {release.version === APP_VERSION && (
                          <span className="changelog-current">
                            {t("Version actuelle", "Current version")}
                          </span>
                        )}
                      </div>
                      <div lang={written}>
                        {release.body
                          .trim()
                          .split(/\r?\n\s*\r?\n/)
                          .map((block) => {
                            if (block.startsWith("### "))
                              return (
                                <h4
                                  key={block}
                                  lang={locale}
                                  data-kind={block.slice(4).trim()}
                                >
                                  {category(block.slice(4).trim())}
                                </h4>
                              );
                            if (block.startsWith("- "))
                              return (
                                <ul key={block}>
                                  {block.split(/\r?\n(?=- )/).map((item) => (
                                    <li key={item}>
                                      {inlineNote(
                                        item.slice(2).replace(/\r?\n\s*/g, " "),
                                      )}
                                    </li>
                                  ))}
                                </ul>
                              );
                            return (
                              <p key={block}>
                                {inlineNote(block.replace(/\r?\n/g, " "))}
                              </p>
                            );
                          })}
                      </div>
                    </section>
                  ))}
                </>
              )}
            </section>
            <footer className="changelog-footer">
              <span>
                {t("Notes issues de", "Notes from")} {NOTES[written].file}
              </span>
              <a
                href={`https://github.com/Rusutsu-Studios/Polytour/blob/main/${NOTES[written].file}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Voir sur GitHub", "View on GitHub")}
              </a>
            </footer>
          </dialog>,
          document.body,
        )}
    </>
  );
}
