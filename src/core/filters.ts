// One-Euro filter (Casiez et al. 2012) — the standard for smoothing noisy
// human-motion signals without the lag of a plain low-pass. Low speeds get
// heavy smoothing (no jitter), fast motion gets light smoothing (no lag).

export interface OneEuroParams {
  minCutoff: number
  beta: number
  dCutoff: number
}

function smoothingFactor(cutoff: number, dt: number): number {
  const r = 2 * Math.PI * cutoff * dt
  return r / (r + 1)
}

export class OneEuro {
  private p: OneEuroParams
  private x: number | null = null
  private dx = 0

  constructor(p: OneEuroParams) {
    this.p = p
  }

  reset(): void {
    this.x = null
    this.dx = 0
  }

  filter(value: number, dt: number): number {
    if (this.x === null || dt <= 0) {
      this.x = value
      this.dx = 0
      return value
    }
    const rawDx = (value - this.x) / dt
    const aD = smoothingFactor(this.p.dCutoff, dt)
    this.dx = aD * rawDx + (1 - aD) * this.dx
    const cutoff = this.p.minCutoff + this.p.beta * Math.abs(this.dx)
    const a = smoothingFactor(cutoff, dt)
    this.x = a * value + (1 - a) * this.x
    return this.x
  }
}

/** Independent One-Euro filters over x/y/z. */
export class OneEuro3 {
  private fx: OneEuro
  private fy: OneEuro
  private fz: OneEuro

  constructor(p: OneEuroParams) {
    this.fx = new OneEuro(p)
    this.fy = new OneEuro(p)
    this.fz = new OneEuro(p)
  }

  reset(): void {
    this.fx.reset()
    this.fy.reset()
    this.fz.reset()
  }

  filter(v: { x: number; y: number; z: number }, dt: number): { x: number; y: number; z: number } {
    return {
      x: this.fx.filter(v.x, dt),
      y: this.fy.filter(v.y, dt),
      z: this.fz.filter(v.z, dt),
    }
  }
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

/** Framerate-independent exponential approach: returns new value of `a` moving toward `b`. */
export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt))
}
