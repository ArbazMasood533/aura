import * as THREE from 'three'
import { CONFIG } from '../core/config'
import { clamp } from '../core/filters'
import type { AppContext, Handedness, PanelApp, Telemetry } from '../core/types'

const TITLE_M = 0.03 // title bar height in meters
const RADIUS_M = 0.014
const FONT = '"Segoe UI", system-ui, sans-serif'

export type PanelRegion = 'title' | 'content' | 'none'
export type HoverState = 'none' | 'title' | 'content'

/** One floating window: rounded glass mesh + canvas UI + its app. */
export class Panel {
  readonly group = new THREE.Group()
  readonly mesh: THREE.Mesh
  readonly app: PanelApp
  readonly id: string

  /** Content size in meters (title bar excluded). */
  readonly w: number
  readonly h: number
  readonly totalH: number

  target = new THREE.Vector3()
  velocity = new THREE.Vector3()
  scale = 1
  grabbedBy: Handedness | null = null
  hover: HoverState = 'none'

  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  private texture: THREE.CanvasTexture
  private material: THREE.MeshBasicMaterial
  private visualDirty = true
  private lastAnimDraw = 0
  private openT = 0
  private openState: 'closed' | 'opening' | 'open' | 'closing' = 'closed'
  private tiltQ = new THREE.Quaternion()

  constructor(app: PanelApp, telemetry: Telemetry) {
    this.app = app
    this.id = app.id
    this.w = app.width
    this.h = app.height
    this.totalH = app.height + TITLE_M

    const px = CONFIG.panels.pxPerMeter
    this.canvas = document.createElement('canvas')
    this.canvas.width = Math.round(this.w * px)
    this.canvas.height = Math.round(this.totalH * px)
    this.g = this.canvas.getContext('2d')!

    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 4

    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      alphaTest: 0.08,
      side: THREE.DoubleSide,
    })

    this.mesh = new THREE.Mesh(roundedRectGeometry(this.w, this.totalH, RADIUS_M), this.material)
    this.mesh.userData.panel = this
    this.group.add(this.mesh)
    this.group.visible = false

    const ctx: AppContext = {
      requestRedraw: () => {
        this.visualDirty = true
      },
      telemetry,
    }
    app.init?.(ctx)

    if (app.object3d) {
      // Pop-out content floats in front of the glass.
      app.object3d.position.z = 0.07
      this.group.add(app.object3d)
    }
  }

  get position(): THREE.Vector3 {
    return this.group.position
  }

  get isOpen(): boolean {
    return this.openState === 'open' || this.openState === 'opening'
  }

  open(at?: THREE.Vector3): void {
    if (at) {
      this.group.position.copy(at)
      this.target.copy(at)
    }
    this.velocity.set(0, 0, 0)
    this.openState = 'opening'
    this.group.visible = true
    this.visualDirty = true
  }

  close(): void {
    if (this.openState === 'closed') return
    this.openState = 'closing'
    this.grabbedBy = null
  }

  /** Map a mesh UV hit to a region + content-local UV (y down). */
  regionAt(uv: THREE.Vector2): { region: PanelRegion; u: number; v: number } {
    // Geometry UVs: (0,0) bottom-left -> (1,1) top-right.
    const yTopDown = 1 - uv.y
    const titleFrac = TITLE_M / this.totalH
    if (yTopDown <= titleFrac) {
      return { region: 'title', u: uv.x, v: yTopDown / titleFrac }
    }
    return {
      region: 'content',
      u: uv.x,
      v: (yTopDown - titleFrac) / (1 - titleFrac),
    }
  }

  update(dt: number, time: number, head: THREE.Vector3): void {
    if (!this.group.visible) return

    // Open/close animation.
    if (this.openState === 'opening') {
      this.openT = Math.min(this.openT + dt / 0.5, 1)
      if (this.openT >= 1) this.openState = 'open'
    } else if (this.openState === 'closing') {
      this.openT = Math.max(this.openT - dt / 0.28, 0)
      if (this.openT <= 0) {
        this.openState = 'closed'
        this.group.visible = false
        return
      }
    }

    // Physics: spring toward target while grabbed, inertia + soft bounds after.
    if (this.grabbedBy) {
      const k = 1 - Math.exp(-CONFIG.panels.stiffness * dt)
      const delta = this.target.clone().sub(this.group.position)
      this.velocity.copy(delta.multiplyScalar(k / Math.max(dt, 1e-4)))
      this.group.position.add(this.velocity.clone().multiplyScalar(dt))
    } else {
      this.group.position.addScaledVector(this.velocity, dt)
      this.velocity.multiplyScalar(Math.exp(-2.6 * dt))
      // Soft box bounds.
      const bx = CONFIG.room.width / 2 - 0.2
      const by = CONFIG.room.height / 2 - 0.14
      const p = this.group.position
      const push = (v: number, lo: number, hi: number) =>
        v < lo ? (lo - v) * 10 * dt : v > hi ? (hi - v) * 10 * dt : 0
      this.velocity.x += push(p.x, -bx, bx)
      this.velocity.y += push(p.y, -by, by)
      this.velocity.z += push(p.z, CONFIG.panels.minZ, CONFIG.panels.maxZ)
    }

    // Gentle tilt toward the viewer + lean into motion.
    const toHead = head.clone().sub(this.group.position).normalize()
    const face = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), toHead)
    this.tiltQ.slerp(face, 1 - Math.exp(-4 * dt))
    const lean = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        clamp(this.velocity.y * 0.25, -0.2, 0.2),
        clamp(-this.velocity.x * 0.25, -0.2, 0.2),
        0,
      ),
    )
    this.group.quaternion.copy(this.tiltQ).multiply(lean)
    // Only apply a fraction of the full billboard so panels keep a shared plane feel.
    this.group.quaternion.slerp(new THREE.Quaternion(), 0.55)

    const pop = easeOutBack(this.openT)
    this.group.scale.setScalar(Math.max(pop * this.scale, 1e-4))
    this.material.opacity = Math.min(this.openT * 1.6, 1)

    // Redraw the canvas when needed (animated apps throttled to 30 Hz).
    this.app.update(dt, time)
    const animDue = this.app.animated && time - this.lastAnimDraw > 1 / 30
    if (this.visualDirty || animDue || this.app.isDirty()) {
      this.lastAnimDraw = time
      this.visualDirty = false
      this.redraw(time)
    }
  }

  private redraw(time: number): void {
    const g = this.g
    const W = this.canvas.width
    const H = this.canvas.height
    const px = CONFIG.panels.pxPerMeter
    const r = RADIUS_M * px
    const titleH = TITLE_M * px

    g.clearRect(0, 0, W, H)

    // Glass body.
    g.save()
    g.beginPath()
    g.roundRect(1.5, 1.5, W - 3, H - 3, r)
    const bg = g.createLinearGradient(0, 0, 0, H)
    bg.addColorStop(0, 'rgba(13, 24, 44, 0.92)')
    bg.addColorStop(0.12, 'rgba(9, 16, 30, 0.88)')
    bg.addColorStop(1, 'rgba(7, 12, 24, 0.86)')
    g.fillStyle = bg
    g.fill()

    // Border: state-tinted glow.
    const grabbed = this.grabbedBy !== null
    const border = grabbed
      ? 'rgba(255, 100, 226, 0.95)'
      : this.hover !== 'none'
        ? 'rgba(96, 231, 255, 0.95)'
        : 'rgba(96, 180, 255, 0.32)'
    g.shadowColor = border
    g.shadowBlur = grabbed || this.hover !== 'none' ? 26 : 10
    g.strokeStyle = border
    g.lineWidth = grabbed || this.hover !== 'none' ? 3 : 2
    g.stroke()
    g.shadowBlur = 0

    // Title bar.
    g.beginPath()
    g.roundRect(1.5, 1.5, W - 3, titleH, [r, r, 0, 0])
    g.fillStyle =
      this.hover === 'title' || grabbed ? 'rgba(70, 140, 220, 0.30)' : 'rgba(50, 100, 180, 0.16)'
    g.fill()

    const em = titleH * 0.42
    g.font = `600 ${em}px ${FONT}`
    g.textBaseline = 'middle'
    g.textAlign = 'left'
    g.letterSpacing = `${em * 0.32}px`
    g.fillStyle = 'rgba(190, 235, 255, 0.92)'
    g.fillText(this.app.title.toUpperCase(), titleH * 0.55, titleH * 0.54)
    g.letterSpacing = '0px'

    // Grab-handle dots on the right of the title bar.
    g.fillStyle = this.hover === 'title' ? 'rgba(120, 230, 255, 0.95)' : 'rgba(120, 180, 230, 0.4)'
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 2; j++) {
        g.beginPath()
        g.arc(W - titleH * (0.55 + j * 0.28), titleH * (0.32 + i * 0.2), em * 0.09, 0, Math.PI * 2)
        g.fill()
      }
    }

    // Separator.
    const sep = g.createLinearGradient(0, 0, W, 0)
    sep.addColorStop(0, 'rgba(96, 200, 255, 0)')
    sep.addColorStop(0.5, 'rgba(96, 200, 255, 0.55)')
    sep.addColorStop(1, 'rgba(96, 200, 255, 0)')
    g.fillStyle = sep
    g.fillRect(0, titleH, W, 2)

    // App content, clipped below the title bar.
    g.save()
    g.beginPath()
    g.roundRect(3, titleH + 2, W - 6, H - titleH - 5, [0, 0, r, r])
    g.clip()
    g.translate(0, titleH + 2)
    this.app.draw(g, W, H - titleH - 5, time)
    g.restore()
    g.restore()

    this.texture.needsUpdate = true
  }
}

function easeOutBack(t: number): number {
  const c1 = 1.70158
  const c3 = c1 + 1
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
}

/** Centered rounded-rect ShapeGeometry with UVs remapped to 0..1. */
function roundedRectGeometry(w: number, h: number, r: number): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  const hw = w / 2
  const hh = h / 2
  shape.moveTo(-hw + r, -hh)
  shape.lineTo(hw - r, -hh)
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r)
  shape.lineTo(hw, hh - r)
  shape.quadraticCurveTo(hw, hh, hw - r, hh)
  shape.lineTo(-hw + r, hh)
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r)
  shape.lineTo(-hw, -hh + r)
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh)
  const geo = new THREE.ShapeGeometry(shape, 10)
  const pos = geo.getAttribute('position')
  const uv = geo.getAttribute('uv')
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + hw) / w, (pos.getY(i) + hh) / h)
  }
  uv.needsUpdate = true
  return geo
}
