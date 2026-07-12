import type { AppContext, PanelApp, Telemetry } from '../../core/types'

const MONO = '"Cascadia Code", Consolas, monospace'

/** CORE — live engine telemetry: FPS, tracker latency, head radar, pinch meters. */
export class SystemApp implements PanelApp {
  readonly id = 'system'
  readonly title = 'core // telemetry'
  readonly width = 0.28
  readonly height = 0.18
  readonly animated = true

  private t: Telemetry | null = null
  private fpsHistory: number[] = new Array(90).fill(60)

  init(ctx: AppContext): void {
    this.t = ctx.telemetry
  }

  update(): void {
    if (this.t) {
      this.fpsHistory.push(this.t.fps)
      this.fpsHistory.shift()
    }
  }

  isDirty(): boolean {
    return false
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, time: number): void {
    const u = w / 672
    const t = this.t
    if (!t) return

    g.font = `400 ${15 * u}px ${MONO}`

    // --- FPS sparkline (left half) -----------------------------------------
    const gx = 24 * u
    const gy = 30 * u
    const gw = w * 0.52
    const gh = h * 0.4
    g.strokeStyle = 'rgba(70, 140, 200, 0.35)'
    g.lineWidth = 1.5 * u
    g.strokeRect(gx, gy, gw, gh)
    g.beginPath()
    this.fpsHistory.forEach((f, i) => {
      const x = gx + (i / (this.fpsHistory.length - 1)) * gw
      const y = gy + gh - Math.min(f / 90, 1) * gh
      i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)
    })
    g.strokeStyle = 'rgba(96, 225, 255, 0.9)'
    g.lineWidth = 2 * u
    g.stroke()
    g.fillStyle = 'rgba(120, 235, 255, 0.95)'
    g.fillText(`${t.fps.toFixed(0)} FPS`, gx, gy - 9 * u)
    g.fillStyle = 'rgba(140, 190, 230, 0.75)'
    g.textAlign = 'right'
    g.fillText(`VISION ${t.detectMs.toFixed(1)}ms`, gx + gw, gy - 9 * u)
    g.textAlign = 'left'

    // --- Head radar: top-down x/z plot (right half) -------------------------
    const rx = w * 0.62
    const ry = gy
    const rw = w * 0.34
    const rh = h * 0.4
    g.strokeStyle = 'rgba(70, 140, 200, 0.35)'
    g.lineWidth = 1.5 * u
    g.strokeRect(rx, ry, rw, rh)
    // Screen line at bottom of the radar.
    g.fillStyle = 'rgba(96, 225, 255, 0.5)'
    g.fillRect(rx + rw * 0.25, ry + rh - 3 * u, rw * 0.5, 3 * u)
    const hx = rx + rw / 2 + (t.head.x / 0.5) * rw * 0.5
    const hz = ry + rh - (t.head.z / 1.4) * rh
    const blip = t.head.tracked ? 'rgba(120, 255, 210, 1)' : 'rgba(255, 170, 80, 0.9)'
    g.fillStyle = blip
    g.beginPath()
    g.arc(hx, hz, 5 * u, 0, Math.PI * 2)
    g.fill()
    g.strokeStyle = blip
    g.globalAlpha = 0.4 + 0.3 * Math.sin(time * 4)
    g.beginPath()
    g.arc(hx, hz, 10 * u, 0, Math.PI * 2)
    g.stroke()
    g.globalAlpha = 1
    g.fillStyle = 'rgba(140, 190, 230, 0.75)'
    g.fillText('HEAD', rx, ry - 9 * u)

    // --- Readout row ---------------------------------------------------------
    const y2 = gy + gh + 34 * u
    g.fillStyle = 'rgba(120, 235, 255, 0.9)'
    g.fillText(
      `HEAD  x${fmt(t.head.x)}  y${fmt(t.head.y)}  z${fmt(t.head.z)}  ${t.head.tracked ? 'LOCK' : 'SEEK'}`,
      24 * u,
      y2,
    )

    // --- Pinch meters --------------------------------------------------------
    const y3 = y2 + 30 * u
    t.hands.forEach((hand, i) => {
      const x = 24 * u + i * (w * 0.48)
      const label = hand.id.toUpperCase().padEnd(5, ' ')
      g.fillStyle = hand.tracked ? 'rgba(140, 190, 230, 0.9)' : 'rgba(100, 130, 160, 0.45)'
      g.fillText(`${label}`, x, y3)
      const mw = w * 0.3
      g.strokeStyle = 'rgba(70, 140, 200, 0.4)'
      g.strokeRect(x + 70 * u, y3 - 13 * u, mw, 14 * u)
      if (hand.tracked) {
        g.fillStyle = hand.pinching ? 'rgba(255, 100, 226, 0.95)' : 'rgba(96, 225, 255, 0.8)'
        g.fillRect(x + 70 * u, y3 - 13 * u, mw * hand.pinchStrength, 14 * u)
      }
    })

    // --- Footer --------------------------------------------------------------
    const up = time - this.tBoot()
    g.fillStyle = 'rgba(140, 190, 230, 0.6)'
    g.fillText(
      `UPTIME ${Math.floor(up / 60)}:${String(Math.floor(up % 60)).padStart(2, '0')} · PANELS ${t.panelsOpen} · ALL LOCAL / ZERO CLOUD`,
      24 * u,
      h - 14 * u,
    )
  }

  private tBoot(): number {
    return this.t?.bootTime ?? 0
  }
}

function fmt(v: number): string {
  return (v >= 0 ? '+' : '') + v.toFixed(2)
}
