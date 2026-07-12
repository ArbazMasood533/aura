import * as THREE from 'three'
import { CONFIG } from '../core/config'
import type { Vec3 } from '../core/types'

// Off-axis (asymmetric-frustum) projection — Kooima, "Generalized Perspective
// Projection". Because our screen rectangle is axis-aligned at z = 0 with
// +X right and +Y up, the general form collapses to: put the camera at the
// eye with identity rotation and build a frustum whose near-plane window is
// the screen rectangle scaled back to the near distance.
//
// This is the whole illusion: the rendered image is exactly what a viewer at
// `eye` would see through a hole in the wall the size of the screen.

export class OffAxisCamera {
  readonly camera: THREE.PerspectiveCamera
  /** Screen half-extents in meters; height follows the canvas aspect. */
  halfW: number
  halfH: number
  private near = 0.03
  private far = 30

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera()
    this.camera.matrixAutoUpdate = true
    this.halfW = CONFIG.screen.width / 2
    this.halfH = this.halfW / aspect
    this.update(CONFIG.head.default)
  }

  setAspect(aspect: number): void {
    this.halfH = this.halfW / aspect
  }

  /** Recompute position + frustum for the given eye position (room space). */
  update(eye: Vec3): void {
    const cam = this.camera
    cam.position.set(eye.x, eye.y, eye.z)
    cam.quaternion.identity()
    cam.updateMatrixWorld()

    // Eye distance to the screen plane. Guard against degenerate poses.
    const d = Math.max(eye.z, 0.05)
    const s = this.near / d
    const left = (-this.halfW - eye.x) * s
    const right = (this.halfW - eye.x) * s
    const bottom = (-this.halfH - eye.y) * s
    const top = (this.halfH - eye.y) * s

    cam.projectionMatrix.makePerspective(left, right, top, bottom, this.near, this.far)
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  }
}
