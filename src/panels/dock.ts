import * as THREE from 'three'

const FONT = '"Segoe UI", system-ui, sans-serif'

export interface DockItem {
  id: string
  label: string
}

/** Fixed launcher strip pinned just below the window plane. */
export class Dock {
  readonly group = new THREE.Group()
  readonly mesh: THREE.Mesh
  readonly items: DockItem[]
  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private texture: THREE.CanvasTexture
  private hoverIndex = -1
  private openStates: boolean[]
  private dirty = true

  readonly widthM: number
  readonly heightM = 0.052

  constructor(items: DockItem[]) {
    this.items = items
    this.openStates = items.map(() => false)
    this.widthM = items.length * 0.062 + 0.02

    this.canvas = document.createElement('canvas')
    this.canvas.width = Math.round(this.widthM * 2400)
    this.canvas.height = Math.round(this.heightM * 2400)
    this.g = this.canvas.getContext('2d')!
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace

    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(this.widthM, this.heightM),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, alphaTest: 0.05 }),
    )
    this.mesh.userData.dock = this
    this.group.add(this.mesh)
  }

  /** Icon index for a mesh UV hit, or -1. */
  iconAt(uv: THREE.Vector2): number {
    const n = this.items.length
    const pad = 0.01 / this.widthM
    const x = (uv.x - pad) / (1 - 2 * pad)
    if (x < 0 || x > 1) return -1
    return Math.min(Math.floor(x * n), n - 1)
  }

  setHover(i: number): void {
    if (i !== this.hoverIndex) {
      this.hoverIndex = i
      this.dirty = true
    }
  }

  setOpen(index: number, open: boolean): void {
    if (this.openStates[index] !== open) {
      this.openStates[index] = open
      this.dirty = true
    }
  }

  update(): void {
    if (!this.dirty) return
    this.dirty = false
    this.redraw()
  }

  private redraw(): void {
    const g = this.g
    const W = this.canvas.width
    const H = this.canvas.height
    g.clearRect(0, 0, W, H)

    g.beginPath()
    g.roundRect(1, 1, W - 2, H - 2, H * 0.28)
    g.fillStyle = 'rgba(8, 14, 28, 0.85)'
    g.fill()
    g.strokeStyle = 'rgba(96, 180, 255, 0.3)'
    g.lineWidth = 2
    g.stroke()

    const n = this.items.length
    const pad = (0.01 / this.widthM) * W
    const cell = (W - 2 * pad) / n
    for (let i = 0; i < n; i++) {
      const cx = pad + cell * (i + 0.5)
      const cy = H * 0.42
      const hot = i === this.hoverIndex
      const open = this.openStates[i]
      const s = H * 0.2

      if (hot) {
        g.beginPath()
        g.roundRect(pad + cell * i + 4, 4, cell - 8, H - 8, H * 0.22)
        g.fillStyle = 'rgba(75, 225, 255, 0.14)'
        g.fill()
      }

      g.save()
      g.translate(cx, cy)
      g.strokeStyle = hot ? 'rgba(140, 240, 255, 1)' : open ? 'rgba(140, 210, 255, 0.85)' : 'rgba(110, 160, 215, 0.55)'
      g.fillStyle = g.strokeStyle
      g.lineWidth = Math.max(H * 0.035, 2)
      g.lineCap = 'round'
      if (hot) {
        g.shadowColor = 'rgba(75,225,255,0.9)'
        g.shadowBlur = 16
      }
      drawGlyph(g, this.items[i].id, s)
      g.restore()

      // Open indicator dot.
      if (open) {
        g.beginPath()
        g.arc(cx, H * 0.86, H * 0.035, 0, Math.PI * 2)
        g.fillStyle = 'rgba(120, 235, 255, 0.95)'
        g.fill()
      }

      if (hot) {
        g.font = `600 ${H * 0.14}px ${FONT}`
        g.textAlign = 'center'
        g.textBaseline = 'alphabetic'
        g.fillStyle = 'rgba(190, 240, 255, 0.9)'
        g.letterSpacing = `${H * 0.03}px`
        g.fillText(this.items[i].label.toUpperCase(), cx, H * 0.78)
        g.letterSpacing = '0px'
      }
    }
    this.texture.needsUpdate = true
  }
}

function drawGlyph(g: CanvasRenderingContext2D, id: string, s: number): void {
  g.beginPath()
  switch (id) {
    case 'welcome': // diamond
      g.moveTo(0, -s)
      g.lineTo(s * 0.85, 0)
      g.lineTo(0, s)
      g.lineTo(-s * 0.85, 0)
      g.closePath()
      g.stroke()
      break
    case 'gallery': { // 2x2 grid
      const c = s * 0.9
      const gap = s * 0.28
      for (const [x, y] of [
        [-c, -c],
        [gap, -c],
        [-c, gap],
        [gap, gap],
      ]) {
        g.roundRect(x, y, c - gap, c - gap, s * 0.14)
      }
      g.stroke()
      break
    }
    case 'orbit': // planet + ring
      g.arc(0, 0, s * 0.5, 0, Math.PI * 2)
      g.stroke()
      g.beginPath()
      g.ellipse(0, 0, s * 1.05, s * 0.38, -0.5, 0, Math.PI * 2)
      g.stroke()
      break
    case 'pulse': { // waveform
      g.moveTo(-s, 0)
      for (let x = -s; x <= s; x += s / 12) {
        g.lineTo(x, Math.sin((x / s) * Math.PI * 2) * s * 0.55)
      }
      g.stroke()
      break
    }
    case 'system': // bars
      for (let i = 0; i < 3; i++) {
        const x = -s * 0.7 + i * s * 0.7
        g.moveTo(x, s * 0.8)
        g.lineTo(x, s * 0.8 - (i + 1) * s * 0.5)
      }
      g.stroke()
      break
    default:
      g.arc(0, 0, s * 0.6, 0, Math.PI * 2)
      g.stroke()
  }
}
