import * as THREE from 'three'
import { CONFIG } from '../core/config'

const CYAN = 0x4be1ff
const MAGENTA = 0xff4bd8
const GRID = 0x16334d

// The room behind the screen. Parallax only reads if there is geometry at
// many depths, so this is layered deliberately: corner brackets hugging the
// window plane, drifting dust just behind it, glowing columns mid-room, and
// a gridded back wall with the AURA glyph far away.
export class Room {
  readonly group = new THREE.Group()
  private frame = new THREE.Group()
  private dust: THREE.Points
  private dustVel: Float32Array
  private columns: THREE.Mesh[] = []

  constructor() {
    const { depth, width, height } = CONFIG.room
    const hw = width / 2
    const hh = height / 2

    // --- Wireframe shell: floor, ceiling, walls as grid lines -------------
    const lines: number[] = []
    const step = 0.2
    for (let x = -hw; x <= hw + 1e-6; x += step) {
      lines.push(x, -hh, 0, x, -hh, -depth) // floor, going back
      lines.push(x, hh, 0, x, hh, -depth) // ceiling
      lines.push(x, -hh, -depth, x, hh, -depth) // back wall verticals
    }
    for (let z = 0; z >= -depth - 1e-6; z -= step) {
      lines.push(-hw, -hh, z, hw, -hh, z)
      lines.push(-hw, hh, z, hw, hh, z)
      lines.push(-hw, -hh, z, -hw, hh, z) // left wall verticals
      lines.push(hw, -hh, z, hw, hh, z) // right wall verticals
    }
    for (let y = -hh; y <= hh + 1e-6; y += step) {
      lines.push(-hw, y, -depth, hw, y, -depth) // back wall horizontals
      lines.push(-hw, y, 0, -hw, y, -depth) // left wall depth lines
      lines.push(hw, y, 0, hw, y, -depth)
    }
    const gridGeo = new THREE.BufferGeometry()
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
    const gridMat = new THREE.LineBasicMaterial({
      color: GRID,
      transparent: true,
      opacity: 0.55,
      fog: true,
    })
    this.group.add(new THREE.LineSegments(gridGeo, gridMat))

    // --- Solid dark walls just outside the grid so the void reads as a room
    const wallMat = new THREE.MeshBasicMaterial({ color: 0x05080f, side: THREE.BackSide, fog: true })
    const shell = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, height + 0.02, depth * 2), wallMat)
    shell.position.z = 0
    this.group.add(shell)

    // --- Glow columns along the side walls (the lean-around reveals) ------
    const columnGeo = new THREE.CylinderGeometry(0.012, 0.012, height - 0.08, 10)
    for (const [x, z, color] of [
      [-hw + 0.09, -0.5, CYAN],
      [hw - 0.09, -0.75, MAGENTA],
      [-hw + 0.09, -1.35, MAGENTA],
      [hw - 0.09, -1.7, CYAN],
      [-hw + 0.09, -2.1, CYAN],
      [hw - 0.09, -2.2, CYAN],
    ] as const) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, fog: true })
      const col = new THREE.Mesh(columnGeo, mat)
      col.position.set(x, 0, z)
      this.columns.push(col)
      this.group.add(col)
    }

    // --- Floating rings mid-room: strong parallax anchors ------------------
    const ringGeo = new THREE.TorusGeometry(0.09, 0.004, 8, 48)
    for (const [x, y, z, color] of [
      [-0.42, 0.28, -0.9, CYAN],
      [0.46, -0.22, -1.25, MAGENTA],
      [0.32, 0.3, -1.9, CYAN],
    ] as const) {
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, fog: true }),
      )
      ring.position.set(x, y, z)
      ring.rotation.set(Math.random() * 0.8, Math.random() * 2, 0)
      this.group.add(ring)
    }

    // --- Back wall glyph ----------------------------------------------------
    const glyph = makeGlyphPlane()
    glyph.position.set(0, 0.05, -depth + 0.01)
    this.group.add(glyph)

    // --- Dust motes just behind the window plane ---------------------------
    const N = 420
    const pos = new Float32Array(N * 3)
    this.dustVel = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * width
      pos[i * 3 + 1] = (Math.random() - 0.5) * height
      pos[i * 3 + 2] = -Math.random() * depth
      this.dustVel[i * 3] = (Math.random() - 0.5) * 0.01
      this.dustVel[i * 3 + 1] = (Math.random() - 0.5) * 0.008
      this.dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.01
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.dust = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({
        color: 0x9adfff,
        size: 0.006,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        fog: true,
      }),
    )
    this.group.add(this.dust)

    // --- Lights (only the 3D pop-out models are lit) ------------------------
    this.group.add(new THREE.AmbientLight(0xbfd8ff, 0.5))
    const key = new THREE.PointLight(0x9adfff, 2.2, 3, 1.4)
    key.position.set(0.3, 0.5, 0.25)
    this.group.add(key)
    const rim = new THREE.PointLight(0xff4bd8, 1.2, 3, 1.6)
    rim.position.set(-0.45, -0.3, -0.6)
    this.group.add(rim)

    this.group.add(this.frame)
  }

  /** Bright corner brackets just behind the screen edges — they anchor the
   *  "window" so the eye reads everything else as depth. Aspect-dependent. */
  layoutFrame(halfW: number, halfH: number): void {
    this.frame.clear()
    const z = -0.012
    const arm = 0.055
    const mat = new THREE.LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.9 })
    const pts: number[] = []
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const cx = sx * (halfW - 0.012)
      const cy = sy * (halfH - 0.012)
      pts.push(cx, cy, z, cx - sx * arm, cy, z)
      pts.push(cx, cy, z, cx, cy - sy * arm, z)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
    this.frame.add(new THREE.LineSegments(geo, mat))
  }

  update(dt: number, time: number): void {
    // Dust drift with wraparound.
    const { depth, width, height } = CONFIG.room
    const attr = this.dust.geometry.getAttribute('position') as THREE.BufferAttribute
    const arr = attr.array as Float32Array
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] += this.dustVel[i] * dt
      arr[i + 1] += this.dustVel[i + 1] * dt
      arr[i + 2] += this.dustVel[i + 2] * dt
      if (arr[i] > width / 2) arr[i] = -width / 2
      if (arr[i] < -width / 2) arr[i] = width / 2
      if (arr[i + 1] > height / 2) arr[i + 1] = -height / 2
      if (arr[i + 1] < -height / 2) arr[i + 1] = height / 2
      if (arr[i + 2] > 0) arr[i + 2] = -depth
      if (arr[i + 2] < -depth) arr[i + 2] = 0
    }
    attr.needsUpdate = true

    // Columns breathe slightly.
    this.columns.forEach((c, i) => {
      const m = c.material as THREE.MeshBasicMaterial
      m.opacity = 0.65 + 0.25 * Math.sin(time * 1.3 + i * 1.7)
    })
  }
}

function makeGlyphPlane(): THREE.Mesh {
  const cv = document.createElement('canvas')
  cv.width = 1024
  cv.height = 512
  const g = cv.getContext('2d')!
  g.fillStyle = '#05080f'
  g.fillRect(0, 0, cv.width, cv.height)
  g.font = '600 190px "Segoe UI", system-ui, sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.letterSpacing = '52px'
  g.shadowColor = '#4be1ff'
  g.shadowBlur = 42
  g.fillStyle = 'rgba(130, 220, 255, 0.6)'
  g.fillText('AURA', cv.width / 2 + 26, cv.height / 2 - 30)
  g.shadowBlur = 0
  g.font = '300 40px "Segoe UI", system-ui, sans-serif'
  g.letterSpacing = '18px'
  g.fillStyle = 'rgba(130, 220, 255, 0.35)'
  g.fillText('SPATIAL RUNTIME', cv.width / 2 + 9, cv.height / 2 + 110)
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.575),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.9, fog: true }),
  )
  return mesh
}
