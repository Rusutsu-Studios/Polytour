import { setConsoleFunction } from "three";

// React Three Fiber 9 keeps its time with the old clock of Three.js, which warns
// at every visit. Nothing in the game can replace that clock, and it works.
// Remove this file once React Three Fiber creates a `THREE.Timer` instead.
const OLD_CLOCK = "THREE.Clock: This module has been deprecated.";

setConsoleFunction((type, message, ...params) => {
  if (type === "warn" && message.startsWith(OLD_CLOCK)) return;
  console[type](message, ...params);
});
