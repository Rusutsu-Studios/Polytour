/**
 * How a tray or a strip comes up from the foot of the board. It leaves through
 * the `leave-drop` animation of Tray.css. A caller turns `initial` off for
 * reduced motion.
 */
export const TRAY_MOTION = {
  initial: { opacity: 0, y: 70 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.32, ease: [0.2, 0.9, 0.3, 1.1] },
} as const;
