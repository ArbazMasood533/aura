import type { AppContext, PanelApp } from '../../core/types'
import { clamp } from '../../core/filters'

const FONT = '"Segoe UI", system-ui, sans-serif'
const MONO = '"Cascadia Code", Consolas, monospace'

// Mulberry32 — tiny seeded PRNG so the artwork is stable across sessions.
function rng(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PALETTES = [
  ['#0b1e3a', '#4be1ff', '#a0f0ff'],
  ['#1a0b2e', '#ff4bd8', '#ffb3ef'],
  ['#08222b', '#3affc3', '#b8ffe9'],
  ['#241105', '#ffb14b', '#ffe3b8'],
  ['#101226', '#8a7bff', '#d4cdff'],
  ['#220d14', '#ff6d7f', '#ffc2ca'],
]

/** ATLAS — scrollable wall of generative artworks (air-scroll me). */
export class GalleryApp implements PanelApp {
  readonly id = 'gallery'
  readonly title = 'atlas // gallery'
  readonly width = 0.26
  readonly height = 0.34
  readonly animated = false
  readonly scrollable = true

  private cards: HTMLCanvasElement[] = []
  private scroll = 0
  private vel = 0
  private dragging = false
  private dirty = true
  private contentH = 1200
  private viewH = 800
  private ctx: AppContext | null = null

  init(ctx: AppContext): void {
    this.ctx = ctx
    for (let i = 0; i < 14; i++) this.cards.push(makeArtwork(i))
  }

  private maxScroll(): number {
    return Math.max(this.contentH - this.viewH, 0)
  }

  onScroll(dy: number): void {
    this.dragging = true
    const px = dy * this.viewH // content-heights -> canvas px
    this.scroll += px
    this.vel = this.vel * 0.5 + px * 30
    // Rubber-band past the edges.
    if (this.scroll < 0) this.scroll *= 0.5
    const max = this.maxScroll()
    if (this.scroll > max) this.scroll = max + (this.scroll - max) * 0.5
    this.dirty = true
  }

  onDragEnd(): void {
    this.dragging = false
  }

  update(dt: number): void {
    if (this.dragging) return
    const max = this.maxScroll()
    const out = this.scroll < 0 || this.scroll > max
    if (Math.abs(this.vel) > 4 || out) {
      this.scroll += this.vel * dt
      this.vel *= Math.exp(-(out ? 9 : 3.2) * dt)
      if (out) {
        const edge = this.scroll < 0 ? 0 : max
        this.scroll += (edge - this.scroll) * (1 - Math.exp(-10 * dt))
        if (Math.abs(this.scroll - edge) < 0.5 && Math.abs(this.vel) <= 4) {
          this.scroll = edge
          this.vel = 0
        }
      }
      this.dirty = true
      this.ctx?.requestRedraw()
    } else {
      this.vel = 0
    }
  }

  isDirty(): boolean {
    const d = this.dirty
    this.dirty = false
    return d
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number): void {
    const u = w / 624
    const pad = 20 * u
    const cols = 2
    const cardW = (w - pad * (cols + 1)) / cols
    const cardH = cardW * 0.78
    const rows = Math.ceil(this.cards.length / cols)
    this.viewH = h
    this.contentH = 46 * u + rows * (cardH + pad) + 30 * u

    g.save()
    g.translate(0, -this.scroll)

    g.font = `400 ${15 * u}px ${MONO}`
    g.fillStyle = 'rgba(110, 170, 215, 0.7)'
    g.fillText(`${this.cards.length} WORKS · GENERATIVE SERIES 01`, pad, 30 * u)

    this.cards.forEach((card, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = pad + col * (cardW + pad)
      const y = 46 * u + row * (cardH + pad)

      g.save()
      g.beginPath()
      g.roundRect(x, y, cardW, cardH, 10 * u)
      g.clip()
      g.drawImage(card, x, y, cardW, cardH)
      g.restore()

      g.strokeStyle = 'rgba(96, 180, 255, 0.25)'
      g.lineWidth = 1.5 * u
      g.beginPath()
      g.roundRect(x, y, cardW, cardH, 10 * u)
      g.stroke()

      g.font = `600 ${14 * u}px ${FONT}`
      g.fillStyle = 'rgba(180, 225, 255, 0.85)'
      g.fillText(`FIELD ${String(i + 1).padStart(2, '0')}`, x + 2 * u, y + cardH + 18 * u)
    })
    g.restore()

    // Scrollbar.
    if (this.contentH > this.viewH) {
      const frac = this.viewH / this.contentH
      const yFrac = clamp(this.scroll / this.maxScroll(), 0, 1)
      const barH = Math.max(h * frac, 30 * u)
      const y = yFrac * (h - barH - 8 * u) + 4 * u
      g.fillStyle = 'rgba(96, 210, 255, 0.5)'
      g.beginPath()
      g.roundRect(w - 8 * u, y, 4 * u, barH, 2 * u)
      g.fill()
    }
  }
}

function makeArtwork(seed: number): HTMLCanvasElement {
  const cv = document.createElement('canvas')
  cv.width = 300
  cv.height = 234
  const g = cv.getContext('2d')!
  const r = rng(seed * 7919 + 17)
  const [bg, main, accent] = PALETTES[seed % PALETTES.length]

  const grad = g.createLinearGradient(0, 0, 300, 234)
  grad.addColorStop(0, bg)
  grad.addColorStop(1, '#05070d')
  g.fillStyle = grad
  g.fillRect(0, 0, 300, 234)

  const kind = seed % 4
  if (kind === 0) {
    // Orbital arcs.
    for (let i = 0; i < 14; i++) {
      g.beginPath()
      g.arc(150 + (r() - 0.5) * 60, 117 + (r() - 0.5) * 40, 15 + r() * 95, r() * Math.PI * 2, r() * Math.PI * 2 + 1 + r() * 3)
      g.strokeStyle = r() > 0.35 ? main : accent
      g.globalAlpha = 0.25 + r() * 0.6
      g.lineWidth = 0.6 + r() * 2.4
      g.stroke()
    }
  } else if (kind === 1) {
    // Scatter constellation with links.
    const pts = Array.from({ length: 22 }, () => ({ x: r() * 300, y: r() * 234 }))
    g.strokeStyle = main
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y)
        if (d < 70) {
          g.globalAlpha = (1 - d / 70) * 0.5
          g.beginPath()
          g.moveTo(pts[i].x, pts[i].y)
          g.lineTo(pts[j].x, pts[j].y)
          g.lineWidth = 0.8
          g.stroke()
        }
      }
    }
    g.fillStyle = accent
    for (const p of pts) {
      g.globalAlpha = 0.5 + r() * 0.5
      g.beginPath()
      g.arc(p.x, p.y, 1 + r() * 2.5, 0, Math.PI * 2)
      g.fill()
    }
  } else if (kind === 2) {
    // Flow ribbons.
    for (let i = 0; i < 26; i++) {
      g.beginPath()
      let x = -10
      let y = r() * 234
      g.moveTo(x, y)
      while (x < 310) {
        x += 12
        y += Math.sin(x * 0.02 + seed + i * 0.4) * 9 + (r() - 0.5) * 5
        g.lineTo(x, y)
      }
      g.strokeStyle = i % 3 === 0 ? accent : main
      g.globalAlpha = 0.14 + r() * 0.35
      g.lineWidth = 0.7 + r() * 1.6
      g.stroke()
    }
  } else {
    // Bar-code city.
    for (let x = 8; x < 292; x += 6 + r() * 10) {
      const bh = 20 + r() * 170
      g.fillStyle = r() > 0.7 ? accent : main
      g.globalAlpha = 0.2 + r() * 0.65
      g.fillRect(x, 234 - bh - 12, 3 + r() * 5, bh)
    }
  }
  g.globalAlpha = 1
  return cv
}
