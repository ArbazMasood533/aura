import { CONFIG } from '../core/config'

// Minimal pinhole model for the webcam. Everything works in "x-normalized"
// image units (fractions of image width) so the math is resolution-free.
// The webcam is assumed to sit at the screen center looking along +z toward
// the viewer; a one-key recenter (C) absorbs the real offset.

/** Focal length in x-normalized units for the assumed horizontal FOV. */
export const FOCAL = 0.5 / Math.tan(((CONFIG.head.webcamHFovDeg * Math.PI) / 180) / 2)

/**
 * Mirrored normalized image point + estimated camera distance -> room space.
 * @param nx,ny normalized [0..1] coords in the MIRRORED image (y down)
 * @param aspect video width / height
 * @param dist  distance from the camera along the view axis, meters
 */
export function imageToRoom(
  nx: number,
  ny: number,
  aspect: number,
  dist: number,
): { x: number; y: number; z: number } {
  const u = nx - 0.5
  const v = (0.5 - ny) / aspect
  return {
    x: (u * dist) / FOCAL,
    y: (v * dist) / FOCAL,
    z: dist,
  }
}

/**
 * Distance of a feature from the camera given its real length and its
 * apparent length in x-normalized units. z = f * L / s.
 */
export function distanceFromSize(realMeters: number, apparentXNorm: number): number {
  if (apparentXNorm < 1e-4) return CONFIG.head.default.z
  return (FOCAL * realMeters) / apparentXNorm
}

/** Length of a segment between two normalized points, in x-normalized units. */
export function spanXNorm(
  a: { x: number; y: number },
  b: { x: number; y: number },
  aspect: number,
): number {
  const dx = a.x - b.x
  const dy = (a.y - b.y) / aspect
  return Math.hypot(dx, dy)
}
