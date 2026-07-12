import * as THREE from 'three'
import type { PanelApp } from '../../core/types'

const MONO = '"Cascadia Code", Consolas, monospace'
const FONT = '"Segoe UI", system-ui, sans-serif'

/** ORBIT — a crystal artifact that floats OUTSIDE the glass. Pinch to spin. */
export class OrbitApp implements PanelApp {
  readonly id = 'orbit'
  readonly title = 'orbit // model lab'
  readonly width = 0.26
  readonly height = 0.2
  readonly animated = true
  readonly object3d: THREE.Group

  private crystal: THREE.Mesh
  private wire: THREE.LineSegments
  private rings: THREE.Mesh[]
  private avx = 0 // angular velocity from drags
  private avy = 0.25 // idle auto-spin
  private rotX = 0.3
  private rotY = 0
  private pendDx = 0
  private pendDy = 0
  private hadDrag = false

  constructor() {
    this.object3d = new THREE.Group()

    const geo = new THREE.IcosahedronGeometry(0.052, 0)
    this.crystal = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        color: 0x2a6a8f,
        metalness: 0.85,
        roughness: 0.18,
        emissive: 0x0a2a3f,
        flatShading: true,
        transparent: true,
        opacity: 0.95,
      }),
    )
    this.wire = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: 0x7defff, transparent: true, opacity: 0.85 }),
    )
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xbdf6ff }),
    )
    this.rings = [0.085, 0.105].map((rad, i) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(rad, 0.0016, 8, 64),
        new THREE.MeshBasicMaterial({
          color: i === 0 ? 0x4be1ff : 0xff4bd8,
          transparent: true,
          opacity: 0.7,
        }),
      )
      ring.rotation.x = 1.1 + i * 0.5
      return ring
    })
    this.object3d.add(this.crystal, this.wire, core, ...this.rings)
    // Sit above the panel center so it clears the readout text.
    this.object3d.position.y = 0.018
  }

  onDrag(dx: number, dy: number): void {
    this.pendDx += dx
    this.pendDy += dy
    this.hadDrag = true
  }

  onDragEnd(): void {}

  update(dt: number, time: number): void {
    if (this.hadDrag) {
      // Direct 1:1 spin while pinched; remember the speed for inertia.
      this.rotY += this.pendDx * 5
      this.rotX += this.pendDy * 5
      this.avy = (this.pendDx * 5) / Math.max(dt, 1e-3)
      this.avx = (this.pendDy * 5) / Math.max(dt, 1e-3)
      this.pendDx = this.pendDy = 0
      this.hadDrag = false
    } else {
      this.rotY += this.avy * dt
      this.rotX += this.avx * dt
      // Inertia decays toward a slow idle spin.
      this.avy += (0.25 - this.avy) * (1 - Math.exp(-0.8 * dt))
      this.avx += (0 - this.avx) * (1 - Math.exp(-0.8 * dt))
    }

    this.crystal.rotation.set(this.rotX, this.rotY, 0)
    this.wire.rotation.copy(this.crystal.rotation)
    this.rings[0].rotation.z = time * 0.4
    this.rings[1].rotation.z = -time * 0.3
    const s = 1 + Math.sin(time * 2.1) * 0.02
    this.crystal.scale.setScalar(s)
    this.wire.scale.setScalar(s * 1.001)
  }

  isDirty(): boolean {
    return false
  }

  draw(g: CanvasRenderingContext2D, w: number, h: number, time: number): void {
    const u = w / 624

    // Backdrop target reticle behind the floating model.
    const cx = w / 2
    const cy = h * 0.44
    g.strokeStyle = 'rgba(70, 140, 200, 0.3)'
    g.lineWidth = 1.5 * u
    for (const rad of [60, 100, 140]) {
      g.beginPath()
      g.arc(cx, cy, rad * u, 0, Math.PI * 2)
      g.stroke()
    }
    g.beginPath()
    g.moveTo(cx - 160 * u, cy)
    g.lineTo(cx + 160 * u, cy)
    g.moveTo(cx, cy - 130 * u)
    g.lineTo(cx, cy + 130 * u)
    g.strokeStyle = 'rgba(70, 140, 200, 0.18)'
    g.stroke()

    // Sweeping radar line.
    const a = time * 0.9
    g.beginPath()
    g.moveTo(cx, cy)
    g.lineTo(cx + Math.cos(a) * 140 * u, cy + Math.sin(a) * 140 * u)
    g.strokeStyle = 'rgba(96, 225, 255, 0.35)'
    g.lineWidth = 2 * u
    g.stroke()

    // Readout.
    g.font = `400 ${16 * u}px ${MONO}`
    g.fillStyle = 'rgba(120, 235, 255, 0.9)'
    g.textAlign = 'left'
    g.fillText('ARTIFACT · KEPLER-9 SHARD', 20 * u, h - 46 * u)
    g.fillStyle = 'rgba(140, 190, 230, 0.75)'
    g.fillText(
      `YAW ${deg(this.rotY)}  PITCH ${deg(this.rotX)}  SPIN ${this.avy.toFixed(2)} rad/s`,
      20 * u,
      h - 22 * u,
    )
    g.font = `600 ${15 * u}px ${FONT}`
    g.textAlign = 'right'
    g.fillStyle = 'rgba(255, 120, 226, 0.85)'
    g.fillText('FLOATS OUTSIDE THE GLASS', w - 20 * u, 30 * u)
    g.fillText('LEAN TO SEE ⟡ PINCH TO SPIN', w - 20 * u, 52 * u)
    g.textAlign = 'left'
  }
}

function deg(rad: number): string {
  return `${(((rad * 180) / Math.PI) % 360 | 0).toString().padStart(3, ' ')}°`
}
