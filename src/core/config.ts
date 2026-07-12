// Central tunables for AURA. Distances are meters in "room space":
// the physical screen is the window at z = 0, the room extends into -z,
// and the viewer's head sits at +z.

export const CONFIG = {
  screen: {
    // Perceived physical width of the screen/window. Larger = roomier
    // parallax. Height is derived from the canvas aspect ratio.
    width: 0.62,
  },

  head: {
    default: { x: 0, y: 0.02, z: 0.65 },
    // Assumed webcam horizontal FOV used by the pinhole model.
    webcamHFovDeg: 63,
    ipdMeters: 0.063,
    zRange: [0.3, 1.4] as const,
    xyRange: 0.45,
    // Seconds to ease back to the default pose after losing the face.
    recoverTime: 1.2,
  },

  hand: {
    // Wrist -> middle-finger MCP is ~9cm on an adult hand; used to
    // estimate hand distance from its apparent size.
    knuckleSpanMeters: 0.09,
    // Pinch = thumbTip<->indexTip distance / hand span, with hysteresis.
    pinchEnter: 0.34,
    pinchExit: 0.5,
    lostAfterMs: 220,
  },

  room: {
    depth: 2.4,
    width: 2.6,
    height: 1.7,
  },

  panels: {
    minZ: -1.5,
    maxZ: -0.16,
    // Spring/damping for panel motion toward its target.
    stiffness: 14,
    damping: 0.88,
    throwDamping: 0.94,
    scaleRange: [0.55, 2.1] as const,
    titleBarFrac: 0.115,
    pxPerMeter: 2400,
  },

  render: {
    bloomStrength: 0.55,
    bloomRadius: 0.6,
    bloomThreshold: 0.42,
    maxPixelRatio: 2,
  },

  filters: {
    head: { minCutoff: 1.1, beta: 0.6, dCutoff: 1.0 },
    cursor: { minCutoff: 1.6, beta: 0.9, dCutoff: 1.0 },
    handScale: { minCutoff: 0.35, beta: 0.05, dCutoff: 1.0 },
    pinch: { minCutoff: 3.0, beta: 0.4, dCutoff: 1.0 },
  },
} as const

export const PARAMS = new URLSearchParams(location.search)
export const SIM_MODE = PARAMS.has('sim')
export const MOUSE_MODE = PARAMS.has('mouse')
export const NO_BLOOM = PARAMS.has('nobloom')
export const AUTOBOOT = PARAMS.has('autoboot') || SIM_MODE || MOUSE_MODE
