import type { TrackingFrame } from '../core/types'

// MediaPipe hand skeleton edges (21-landmark topology).
const HAND_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
]

const TIPS = [
  'lean left and right — you are looking through a window',
  'pinch a title bar to grab a window',
  'push your pinched hand forward to send it deeper',
  'pinch inside atlas and drag to scroll',
  'grab a window with both hands and stretch',
  'press C to recenter · M for sound · B toggles glow',
]

/** Screen-space chrome: boot overlay, hint bar, stats and the sensor PiP. */
export class Hud {
  private boot = document.getElementById('boot')!
  private bootStatus = document.getElementById('boot-status')!
  private bootBtn = document.getElementById('boot-btn') as HTMLButtonElement
  private bootAlt = document.getElementById('boot-alt')!
  private hintEl = document.getElementById('hint')!
  private statsEl = document.getElementById('stats')!
  private toastEl = document.getElementById('toast')!
  private pipCanvas = document.getElementById('pip-canvas') as HTMLCanvasElement
  private pipLabel = document.getElementById('pip-label')!
  private pip = this.pipCanvas.getContext('2d')!
  private hintOverride = ''
  private tipIndex = 0
  private tipShownAt = 0
  private statsClock = 0
  private toastTimer = 0

  constructor() {
    this.pipCanvas.width = 320
    this.pipCanvas.height = 240
  }

  // --- Boot overlay ----------------------------------------------------------

  onInitialize(fn: () => void): void {
    this.bootBtn.addEventListener('click', fn, { once: true })
  }

  onSimFallback(fn: () => void): void {
    this.bootAlt.addEventListener('click', (e) => {
      e.preventDefault()
      fn()
    })
  }

  setBootStatus(msg: string): void {
    this.bootStatus.textContent = msg.toUpperCase()
  }

  showBootError(msg: string): void {
    this.bootStatus.textContent = msg
    this.bootStatus.classList.add('error')
    this.bootBtn.textContent = 'RETRY'
    this.bootBtn.style.display = ''
    this.bootAlt.style.display = ''
  }

  hideBootButton(): void {
    this.bootBtn.style.display = 'none'
    this.bootAlt.style.display = 'none'
  }

  dismissBoot(): void {
    this.boot.classList.add('done')
    setTimeout(() => this.boot.remove(), 1400)
  }

  // --- Hints / stats -----------------------------------------------------------

  setHint(text: string): void {
    this.hintOverride = text
  }

  toast(text: string): void {
    this.toastEl.textContent = text.toUpperCase()
    this.toastEl.classList.add('show')
    clearTimeout(this.toastTimer)
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 1600)
  }

  update(frame: TrackingFrame, fps: number, time: number, sourceLabel: string): void {
    // Hint bar: gesture-context hint wins; otherwise rotate tips.
    if (this.hintOverride) {
      this.showHint(this.hintOverride, true)
    } else {
      if (time - this.tipShownAt > 7) {
        this.tipShownAt = time
        this.tipIndex = (this.tipIndex + 1) % TIPS.length
      }
      this.showHint(TIPS[this.tipIndex], false)
    }

    if (time - this.statsClock > 0.25) {
      this.statsClock = time
      const handCount = frame.hands.filter((h) => h.tracked).length
      this.statsEl.textContent =
        `${fps.toFixed(0).padStart(3, ' ')} FPS · ` +
        `HEAD ${frame.head.tracked ? 'LOCK' : 'SEEK'} · HANDS ${handCount}`
    }
    this.pipLabel.textContent = `SENSOR FEED · ${sourceLabel.toUpperCase()}`
  }

  private lastHintText = ''
  private showHint(text: string, active: boolean): void {
    if (text !== this.lastHintText) {
      this.lastHintText = text
      this.hintEl.textContent = text.toUpperCase()
    }
    this.hintEl.classList.toggle('active', active)
  }

  // --- Sensor PiP ------------------------------------------------------------

  drawPip(frame: TrackingFrame, video: HTMLVideoElement | null, time: number): void {
    const g = this.pip
    const W = this.pipCanvas.width
    const H = this.pipCanvas.height

    if (video && video.readyState >= 2) {
      g.save()
      g.translate(W, 0)
      g.scale(-1, 1) // mirror
      g.drawImage(video, 0, 0, W, H)
      g.restore()
      g.fillStyle = 'rgba(4, 8, 16, 0.45)'
      g.fillRect(0, 0, W, H)
    } else {
      // Synthetic backdrop for sim mode.
      g.fillStyle = '#050a14'
      g.fillRect(0, 0, W, H)
      g.strokeStyle = 'rgba(60, 120, 180, 0.25)'
      g.lineWidth = 1
      for (let x = 0; x < W; x += 20) {
        g.beginPath()
        g.moveTo(x, 0)
        g.lineTo(x, H)
        g.stroke()
      }
      for (let y = 0; y < H; y += 20) {
        g.beginPath()
        g.moveTo(0, y)
        g.lineTo(W, y)
        g.stroke()
      }
    }

    // Face box.
    if (frame.faceBox) {
      const b = frame.faceBox
      g.strokeStyle = frame.head.tracked ? 'rgba(120, 255, 210, 0.9)' : 'rgba(255, 170, 80, 0.9)'
      g.lineWidth = 1.5
      const x = b.x * W
      const y = b.y * H
      const w = b.w * W
      const h = b.h * H
      const c = 12
      g.beginPath()
      for (const [cx, cy, dx, dy] of [
        [x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1],
      ]) {
        g.moveTo(cx + dx * c, cy)
        g.lineTo(cx, cy)
        g.lineTo(cx, cy + dy * c)
      }
      g.stroke()
      g.font = '600 10px Consolas, monospace'
      g.fillStyle = 'rgba(120, 255, 210, 0.85)'
      g.fillText('HEAD', x, y - 5)
    }

    // Hand skeletons.
    for (const hand of frame.hands) {
      if (!hand.tracked || !hand.landmarks) continue
      const color = hand.id === 'right' ? 'rgba(75, 225, 255,' : 'rgba(255, 75, 216,'
      g.strokeStyle = `${color}0.85)`
      g.lineWidth = 1.5
      g.beginPath()
      for (const [a, b] of HAND_EDGES) {
        const pa = hand.landmarks[a]
        const pb = hand.landmarks[b]
        if (!pa || !pb) continue
        g.moveTo(pa.x * W, pa.y * H)
        g.lineTo(pb.x * W, pb.y * H)
      }
      g.stroke()
      g.fillStyle = `${color}0.95)`
      for (const p of hand.landmarks) {
        g.beginPath()
        g.arc(p.x * W, p.y * H, 2, 0, Math.PI * 2)
        g.fill()
      }
      if (hand.pinching) {
        const tip = hand.landmarks[8]
        if (tip) {
          g.strokeStyle = '#ffffff'
          g.lineWidth = 2
          g.beginPath()
          g.arc(tip.x * W, tip.y * H, 9 + Math.sin(time * 10) * 2, 0, Math.PI * 2)
          g.stroke()
        }
      }
    }

    // Scanline sweep.
    const sy = (time * 40) % H
    g.fillStyle = 'rgba(96, 225, 255, 0.06)'
    g.fillRect(0, sy, W, 2)
  }
}
