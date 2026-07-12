import type { PanelApp } from '../../core/types'

const MONO = '"Cascadia Code", Consolas, monospace'

/** PULSE — audio-reactive spectrum fed by the engine's own synth bus. */
export class PulseApp implements PanelApp {
  readonly id = 'pulse'
  readonly title = 'pulse // reactor'
  readonly width = 0.3
  readonly height = 0.17
  readonly animated = true

  private getAnalyser: () => AnalyserNode | null
  private bins: Uint8Array<ArrayBuffer> = new Uint8Array(64)
  private smooth: number[] = new Array(48).fill(0)

  constructor(getAnalyser: () => AnalyserNode | null) {
    this.getAnalyser = getAnalyser
  }

  update(): void {}
  isDirty(): boolean {
    return false
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, time: number): void {
    const u = w / 720
    const analyser = this.getAnalyser()
    const n = this.smooth.length

    let live = false
    if (analyser) {
      if (this.bins.length !== analyser.frequencyBinCount) {
        this.bins = new Uint8Array(analyser.frequencyBinCount)
      }
      analyser.getByteFrequencyData(this.bins)
      let sum = 0
      for (let i = 0; i < this.bins.length; i++) sum += this.bins[i]
      live = sum > 40
      if (live) {
        for (let i = 0; i < n; i++) {
          // Log-ish bin mapping so the low end doesn't dominate.
          const bi = Math.min(Math.floor(Math.pow(i / n, 1.6) * this.bins.length), this.bins.length - 1)
          const v = this.bins[bi] / 255
          this.smooth[i] += (v - this.smooth[i]) * 0.35
        }
      }
    }
    if (!live) {
      // Procedural fallback so the panel is always alive (audio starts muted).
      for (let i = 0; i < n; i++) {
        const v =
          0.3 +
          0.28 * Math.sin(time * 2.2 + i * 0.42) * Math.sin(time * 0.7 + i * 0.13) +
          0.16 * Math.sin(time * 5.1 + i * 1.7)
        this.smooth[i] += (Math.max(v, 0.04) - this.smooth[i]) * 0.25
      }
    }

    // Mirrored bar field.
    const midY = h * 0.46
    const barW = (w - 60 * u) / n
    for (let i = 0; i < n; i++) {
      const v = this.smooth[i]
      const x = 30 * u + i * barW
      const bh = Math.max(v * h * 0.34, 2 * u)
      const t = i / n
      g.fillStyle = `rgba(${Math.round(75 + t * 180)}, ${Math.round(225 - t * 105)}, 255, 0.9)`
      g.beginPath()
      g.roundRect(x + barW * 0.18, midY - bh, barW * 0.64, bh, barW * 0.3)
      g.fill()
      g.globalAlpha = 0.35
      g.beginPath()
      g.roundRect(x + barW * 0.18, midY + 3 * u, barW * 0.64, bh * 0.55, barW * 0.3)
      g.fill()
      g.globalAlpha = 1
    }

    // Baseline.
    const grad = g.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, 'rgba(96,225,255,0)')
    grad.addColorStop(0.5, 'rgba(96,225,255,0.7)')
    grad.addColorStop(1, 'rgba(255,75,216,0)')
    g.fillStyle = grad
    g.fillRect(30 * u, midY, w - 60 * u, 1.6 * u)

    g.font = `400 ${15 * u}px ${MONO}`
    g.fillStyle = 'rgba(140, 190, 230, 0.8)'
    g.fillText(live ? 'SOURCE · ENGINE BUS (LIVE)' : 'SOURCE · STANDBY OSCILLATOR', 30 * u, h - 16 * u)
    const level = this.smooth.reduce((a, b) => a + b, 0) / n
    g.textAlign = 'right'
    g.fillStyle = 'rgba(120, 235, 255, 0.9)'
    g.fillText(`LVL ${(level * 100).toFixed(0).padStart(3, ' ')}%`, w - 30 * u, h - 16 * u)
    g.textAlign = 'left'
  }
}
