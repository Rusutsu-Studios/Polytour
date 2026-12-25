import { translate as t } from "../../i18n.js";
import Icon from "../Icon.js";
import "./TvLink.css";

/** From the first page to `/tv`, for whoever opens it on a television. */
export default function TvLink() {
  return (
    <a className="text-button tv-link" href="/tv">
      <Icon name="tv" size={21} />
      <span>{t("Mode TV", "TV mode")}</span>
    </a>
  );
}
