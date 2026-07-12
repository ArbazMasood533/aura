import * as THREE from 'three'
import type { Handedness } from '../core/types'
import { damp } from '../core/filters'

const COLORS: Record<Handedness, number> = {
  right: 0x4be1ff,
  left: 0xff4bd8,
}

const TRAIL_N = 22

/** In-scene cursor for one hand: glow ring + dot + comet trail. */
export class HandCursor {
  readonly group = new THREE.Group()
  private ring: THREE.Mesh
  private dot: THREE.Mesh
  private trail: THREE.Line
  private trailPts: THREE.Vector3[] = []
  private ringMat: THREE.MeshBasicMaterial
  private dotMat: THREE.MeshBasicMaterial
  private trailGeo: THREE.BufferGeometry
  private opacity = 0

  constructor(hand: Handedness) {
    const color = COLORS[hand]
    this.ringMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthTest: false,
    })
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.0105, 0.0135, 40), this.ringMat)
    this.ring.renderOrder = 20

    this.dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false })
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.0032, 20), this.dotMat)
    this.dot.renderOrder = 21

    this.trailGeo = new THREE.BufferGeometry()
    const positions = new Float32Array(TRAIL_N * 3)
    const colors = new Float32Array(TRAIL_N * 3)
    const c = new THREE.Color(color)
    for (let i = 0; i < TRAIL_N; i++) {
      const f = i / (TRAIL_N - 1)
      colors[i * 3] = c.r * f
      colors[i * 3 + 1] = c.g * f
      colors[i * 3 + 2] = c.b * f
    }
    this.trailGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    this.trailGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    this.trail = new THREE.Line(
      this.trailGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthTest: false,
      }),
    )
    this.trail.renderOrder = 19
    this.trail.frustumCulled = false

    this.group.add(this.ring, this.dot, this.trail)
  }

  update(
    point: THREE.Vector3 | null,
    head: THREE.Vector3,
    pinch: number,
    hovering: boolean,
    dt: number,
  ): void {
    const targetOpacity = point ? 1 : 0
    this.opacity = damp(this.opacity, targetOpacity, 10, dt)
    this.ringMat.opacity = this.opacity * (hovering ? 1 : 0.75)
    this.dotMat.opacity = this.opacity
    ;(this.trail.material as THREE.LineBasicMaterial).opacity = this.opacity * 0.55

    if (point) {
      this.ring.position.copy(point)
      this.dot.position.copy(point)
      // Ring faces the viewer so it never degenerates to a line.
      this.ring.lookAt(head)
      this.dot.lookAt(head)
      // Pinch tightens the ring onto the dot.
      const s = 1 - pinch * 0.55
      this.ring.scale.setScalar(s * (hovering ? 1.25 : 1))

      this.trailPts.push(point.clone())
      if (this.trailPts.length > TRAIL_N) this.trailPts.shift()
      const attr = this.trailGeo.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < TRAIL_N; i++) {
        const p = this.trailPts[Math.max(this.trailPts.length - TRAIL_N + i, 0)] ?? point
        attr.setXYZ(i, p.x, p.y, p.z)
      }
      attr.needsUpdate = true
    } else {
      this.trailPts.length = 0
    }
  }
}
