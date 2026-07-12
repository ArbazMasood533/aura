import type { HandState, Handedness, Tracker, TrackingFrame, Vec3 } from '../core/types'
import { clamp, lerp } from '../core/filters'
import { FOCAL } from '../tracking/pinhole'

// Deterministic scripted tracker: a fake viewer orbits their head while fake
// hands hover, pinch, drag, scroll, rotate and two-hand-resize the panels.
// Drives the exact same engine paths as the webcam — used for automated
// verification and as a no-camera fallback demo (?sim=1).

/** Room-space point a hand is "aiming" at (the eye->hand ray passes through it). */
type Aim = { x: number; y: number; z: number }

/** Live panel geometry injected by main.ts so the script can find targets. */
export type PanelQuery = (id: string) => { pos: Vec3; w: number; h: number } | null

interface Key {
  t: number
  aim: (q: PanelQuery) => Aim
  pinch: boolean
  tracked: boolean
  /** Hand distance from camera — scripted push/pull depth. */
  dist: number
}

const at =
  (x: number, y: number, z: number) =>
  (): Aim => ({ x, y, z })

/** Aim relative to a live panel: offsets in fractions of panel width/height. */
const panel =
  (id: string, fx: number, fy: number, fallback: Aim) =>
  (q: PanelQuery): Aim => {
    const p = q(id)
    if (!p) return fallback
    return { x: p.pos.x + fx * p.w, y: p.pos.y + fy * p.h, z: p.pos.z }
  }

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

const LOOP = 27

// Title bar sits at the top ~11% of a panel; fy 0.44 targets it.
const RIGHT_SCRIPT: Key[] = [
  { t: 0.0, aim: at(0.25, -0.2, -0.4), pinch: false, tracked: false, dist: 0.5 },
  { t: 2.0, aim: at(0.2, -0.12, -0.4), pinch: false, tracked: true, dist: 0.5 },
  { t: 3.2, aim: panel('welcome', 0, 0.44, { x: -0.16, y: 0.14, z: -0.42 }), pinch: false, tracked: true, dist: 0.46 },
  { t: 3.6, aim: panel('welcome', 0, 0.44, { x: -0.16, y: 0.14, z: -0.42 }), pinch: true, tracked: true, dist: 0.46 },
  { t: 5.2, aim: at(-0.24, 0.16, -0.6), pinch: true, tracked: true, dist: 0.4 },
  { t: 6.5, aim: at(-0.18, 0.1, -0.55), pinch: false, tracked: true, dist: 0.44 },
  { t: 8.0, aim: panel('gallery', 0, -0.05, { x: 0.2, y: 0, z: -0.6 }), pinch: false, tracked: true, dist: 0.46 },
  { t: 8.4, aim: panel('gallery', 0, -0.05, { x: 0.2, y: 0, z: -0.6 }), pinch: true, tracked: true, dist: 0.46 },
  { t: 10.0, aim: panel('gallery', 0, 0.3, { x: 0.2, y: 0.1, z: -0.6 }), pinch: true, tracked: true, dist: 0.46 },
  { t: 10.3, aim: panel('gallery', 0, 0.3, { x: 0.2, y: 0.1, z: -0.6 }), pinch: false, tracked: true, dist: 0.46 },
  { t: 11.5, aim: panel('orbit', 0, -0.08, { x: -0.33, y: -0.02, z: -0.75 }), pinch: false, tracked: true, dist: 0.45 },
  { t: 12.0, aim: panel('orbit', -0.15, -0.08, { x: -0.36, y: -0.02, z: -0.75 }), pinch: true, tracked: true, dist: 0.45 },
  { t: 13.2, aim: panel('orbit', 0.2, 0.1, { x: -0.28, y: 0.01, z: -0.75 }), pinch: true, tracked: true, dist: 0.45 },
  { t: 14.4, aim: panel('orbit', -0.2, 0.05, { x: -0.38, y: 0, z: -0.75 }), pinch: true, tracked: true, dist: 0.45 },
  { t: 14.8, aim: panel('orbit', 0, 0, { x: -0.33, y: 0, z: -0.75 }), pinch: false, tracked: true, dist: 0.45 },
  { t: 16.0, aim: at(0.05, -0.24, -0.35), pinch: false, tracked: true, dist: 0.45 },
  { t: 16.6, aim: at(0.05, -0.24, -0.35), pinch: true, tracked: true, dist: 0.45 },
  { t: 16.9, aim: at(0.05, -0.24, -0.35), pinch: false, tracked: true, dist: 0.45 },
  { t: 19.0, aim: panel('welcome', 0.35, 0, { x: -0.07, y: 0.1, z: -0.55 }), pinch: false, tracked: true, dist: 0.46 },
  { t: 20.0, aim: panel('welcome', 0.35, 0, { x: -0.07, y: 0.1, z: -0.55 }), pinch: true, tracked: true, dist: 0.46 },
  { t: 23.0, aim: at(0.04, 0.05, -0.55), pinch: true, tracked: true, dist: 0.46 },
  { t: 23.5, aim: at(0.04, 0.05, -0.55), pinch: false, tracked: true, dist: 0.46 },
  { t: 25.0, aim: at(0.15, -0.1, -0.45), pinch: false, tracked: true, dist: 0.48 },
  { t: 26.0, aim: at(0.2, -0.15, -0.45), pinch: false, tracked: false, dist: 0.5 },
  { t: LOOP, aim: at(0.25, -0.2, -0.4), pinch: false, tracked: false, dist: 0.5 },
]

const LEFT_SCRIPT: Key[] = [
  { t: 0.0, aim: at(-0.3, -0.2, -0.4), pinch: false, tracked: false, dist: 0.5 },
  { t: 19.0, aim: at(-0.3, -0.18, -0.4), pinch: false, tracked: false, dist: 0.48 },
  { t: 19.8, aim: panel('welcome', -0.35, 0, { x: -0.29, y: 0.1, z: -0.55 }), pinch: false, tracked: true, dist: 0.46 },
  { t: 20.2, aim: panel('welcome', -0.35, 0, { x: -0.29, y: 0.1, z: -0.55 }), pinch: true, tracked: true, dist: 0.46 },
  { t: 23.0, aim: at(-0.4, 0.15, -0.55), pinch: true, tracked: true, dist: 0.46 },
  { t: 23.5, aim: at(-0.4, 0.15, -0.55), pinch: false, tracked: true, dist: 0.46 },
  { t: 24.5, aim: at(-0.3, -0.2, -0.4), pinch: false, tracked: false, dist: 0.5 },
  { t: LOOP, aim: at(-0.3, -0.2, -0.4), pinch: false, tracked: false, dist: 0.5 },
]

export class SimTracker implements Tracker {
  readonly label = 'simulation'
  readonly video = null
  queryPanel: PanelQuery = () => null
  private t0 = -1

  async start(onStatus: (msg: string) => void): Promise<void> {
    onStatus('simulation online')
  }

  read(now: number): TrackingFrame {
    if (this.t0 < 0) this.t0 = now
    const t = ((now - this.t0) / 1000) % LOOP
    const absT = (now - this.t0) / 1000

    // Head: an obvious parallax sweep for the first bars, then a gentle orbit.
    const sweep = clamp(1 - absT / 6, 0, 1)
    const head = {
      x: Math.sin(absT * 0.9) * (0.1 + 0.16 * sweep),
      y: 0.02 + Math.sin(absT * 0.6 + 1.2) * 0.05,
      z: 0.65 + Math.sin(absT * 0.34) * 0.09,
      tracked: true,
    }

    const hands = [
      this.evalHand('right', RIGHT_SCRIPT, t, head),
      this.evalHand('left', LEFT_SCRIPT, t, head),
    ]

    return {
      head,
      hands,
      faceBox: { x: 0.36, y: 0.22 + Math.sin(absT * 0.6 + 1.2) * 0.04, w: 0.28, h: 0.42 },
      detectMs: 0,
    }
  }

  private evalHand(id: Handedness, script: Key[], t: number, head: Vec3): HandState {
    let a = script[0]
    let b = script[script.length - 1]
    for (let i = 0; i < script.length - 1; i++) {
      if (t >= script[i].t && t <= script[i + 1].t) {
        a = script[i]
        b = script[i + 1]
        break
      }
    }
    const span = Math.max(b.t - a.t, 1e-4)
    const k = smooth(clamp((t - a.t) / span, 0, 1))
    const aimA = a.aim(this.queryPanel)
    const aimB = b.aim(this.queryPanel)
    const aim = {
      x: lerp(aimA.x, aimB.x, k),
      y: lerp(aimA.y, aimB.y, k),
      z: lerp(aimA.z, aimB.z, k),
    }
    const dist = lerp(a.dist, b.dist, k)
    const tracked = k < 0.5 ? a.tracked : b.tracked
    // Pinch transitions snap at the keyframe boundary (hysteresis-free here;
    // the gesture layer treats `pinching` as authoritative).
    const pinch = (k < 0.15 ? a.pinch : b.pinch) && tracked

    // Place the hand on the eye->aim ray at camera distance `dist` (hand z
    // is measured from the camera at z=0 looking toward the viewer).
    const denom = Math.max(head.z - aim.z, 1e-4)
    const s = (head.z - dist) / denom
    const world = {
      x: lerp(head.x, aim.x, s),
      y: lerp(head.y, aim.y, s),
      z: dist,
    }

    return {
      id,
      tracked,
      world,
      pinchStrength: pinch ? 1 : 0,
      pinching: pinch,
      camDistance: dist,
      landmarks: tracked ? syntheticLandmarks(world, id, pinch) : null,
    }
  }
}

/** Rough 21-point hand silhouette projected back into image space for the PiP. */
function syntheticLandmarks(world: Vec3, id: Handedness, pinch: boolean): Array<{ x: number; y: number }> {
  const aspect = 4 / 3
  const nx = (FOCAL * world.x) / world.z + 0.5
  const ny = 0.5 - (FOCAL * world.y * aspect) / world.z
  const s = 0.09 * (0.45 / world.z)
  const dir = id === 'right' ? 1 : -1
  const pts: Array<{ x: number; y: number }> = []
  // wrist + palm
  pts.push({ x: nx, y: ny + s * 1.4 })
  // thumb chain (4)
  for (let i = 1; i <= 4; i++) {
    const sp = pinch ? 0.25 : 0.75
    pts.push({ x: nx - dir * s * sp * (i / 4), y: ny + s * (1.0 - i * 0.28) })
  }
  // four fingers x 4 joints
  for (let f = 0; f < 4; f++) {
    const fx = nx + dir * s * (f - 1.5) * 0.42
    for (let j = 1; j <= 4; j++) {
      const curl = f === 0 && pinch ? 0.5 : 1
      pts.push({ x: fx, y: ny + s * (0.55 - j * 0.42 * curl) })
    }
  }
  return pts
}
