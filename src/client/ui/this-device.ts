import { isHandheld, isPhone } from "../display.js";
import { translate as t } from "../i18n.js";

/** What the device in the player's hands is called after "on". */
export const thisDevice = () =>
  isPhone()
    ? ({ name: t("ce téléphone", "this phone"), icon: "phone" } as const)
    : isHandheld()
      ? ({ name: t("cette tablette", "this tablet"), icon: "phone" } as const)
      : ({ name: t("ce PC", "this PC"), icon: "graphics" } as const);
