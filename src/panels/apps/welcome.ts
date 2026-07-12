import type { PanelApp } from '../../core/types'

const FONT = '"Segoe UI", system-ui, sans-serif'
const MONO = '"Cascadia Code", Consolas, monospace'

/** Intro card: what AURA is + an animated gesture legend. */
export class WelcomeApp implements PanelApp {
  readonly id = 'welcome'
  readonly title = 'aura // welcome'
  readonly width = 0.3
  readonly height = 0.21
  readonly animated = true

  update(): void {}
  isDirty(): boolean {
    return false
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, time: number): void {
    const u = w / 720 // scale unit so layout survives resolution changes

    g.font = `700 ${34 * u}px ${FONT}`
    g.textAlign = 'left'
    g.textBaseline = 'alphabetic'
    g.letterSpacing = `${3 * u}px`
    g.fillStyle = 'rgba(225, 245, 255, 0.95)'
    g.fillText('THE SCREEN IS A WINDOW', 28 * u, 52 * u)
    g.letterSpacing = '0px'

    g.font = `400 ${20 * u}px ${FONT}`
    g.fillStyle = 'rgba(140, 190, 230, 0.85)'
    g.fillText('Move your head — the room moves with you.', 28 * u, 86 * u)
    g.fillText('Your hands reach inside. No headset.', 28 * u, 114 * u)

    // Gesture legend.
    const rows: Array<[string, string]> = [
      ['PINCH TITLE BAR', 'grab a window · push / pull for depth'],
      ['PINCH CONTENT', 'scroll the gallery · spin the model'],
      ['TWO HANDS', 'pinch a window with both — stretch it'],
      ['DOCK BELOW', 'pinch an icon to launch apps'],
    ]
    const y0 = 158 * u
    const rowH = 62 * u
    rows.forEach(([k, v], i) => {
      const y = y0 + i * rowH
      const phase = (time * 1.4 + i * 0.8) % (Math.PI * 2)
      const pulse = 0.5 + 0.5 * Math.sin(phase)

      // Animated pinch glyph: two dots closing together.
      const cx = 46 * u
      const gap = (7 + 8 * (1 - pulse)) * u
      g.strokeStyle = `rgba(96, 225, 255, ${0.5 + 0.5 * pulse})`
      g.lineWidth = 3 * u
      g.beginPath()
      g.arc(cx - gap, y - 7 * u, 6 * u, 0, Math.PI * 2)
      g.stroke()
      g.beginPath()
      g.arc(cx + gap, y - 7 * u, 6 * u, 0, Math.PI * 2)
      g.stroke()

      g.font = `700 ${19 * u}px ${MONO}`
      g.fillStyle = 'rgba(120, 235, 255, 0.95)'
      g.fillText(k, 84 * u, y - 12 * u)
      g.font = `400 ${18 * u}px ${FONT}`
      g.fillStyle = 'rgba(150, 195, 235, 0.8)'
      g.fillText(v, 84 * u, y + 12 * u)
    })

    // Footer scanline.
    const sy = h - 16 * u
    const grad = g.createLinearGradient(0, 0, w, 0)
    grad.addColorStop(0, 'rgba(96,225,255,0)')
    grad.addColorStop((time * 0.13) % 1, 'rgba(96,225,255,0.8)')
    grad.addColorStop(Math.min((time * 0.13) % 1 + 0.08, 1), 'rgba(96,225,255,0)')
    g.fillStyle = grad
    g.fillRect(24 * u, sy, w - 48 * u, 2 * u)
  }
}
