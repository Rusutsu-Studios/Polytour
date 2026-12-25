import { isHandheld, isPhone } from "../display.js";

/** What the device in the player's hands is called in a sentence. */
export const thisDevice = () =>
  isPhone()
    ? ({ fr: "ce téléphone", en: "this phone", icon: "phone" } as const)
    : isHandheld()
      ? ({ fr: "cette tablette", en: "this tablet", icon: "phone" } as const)
      : ({ fr: "ce PC", en: "this PC", icon: "graphics" } as const);
