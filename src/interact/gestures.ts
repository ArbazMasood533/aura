import * as THREE from 'three'
import type { HandState, Handedness, TrackingFrame } from '../core/types'
import { clamp } from '../core/filters'
import type { Panel } from '../panels/Panel'
import type { PanelManager } from '../panels/PanelManager'
import type { Sfx } from '../audio/sfx'
import { HandCursor } from './cursor'

type Mode = 'idle' | 'drag' | 'scroll' | 'rotate' | 'dockPress'

interface HandRuntime {
  mode: Mode
  prevPinching: boolean
  panel: Panel | null
  dockIndex: number
  /** Distance along the eye->hand ray where the panel was grabbed. */
  rayDist0: number
  handDist0: number
  grabOffset: THREE.Vector3
  lastU: number
  lastV: number
  hoverKey: string
  cursor: HandCursor
}

interface ResizePair {
  panel: Panel
  dist0: number
  scale0: number
}

/**
 * Turns tracked hands into OS interactions. Each hand casts a ray from the
 * EYE through the hand — you interact with whatever your hand visually
 * covers, which stays intuitive under head parallax.
 */
export class GestureEngine {
  readonly cursorGroup = new THREE.Group()
  private rt: Record<Handedness, HandRuntime>
  private raycaster = new THREE.Raycaster()
  private resize: ResizePair | null = null
  private setHint: (text: string) => void
  private panels: PanelManager
  private sfx: Sfx

  constructor(panels: PanelManager, sfx: Sfx, setHint: (text: string) => void) {
    this.panels = panels
    this.sfx = sfx
    this.setHint = setHint
    const make = (id: Handedness): HandRuntime => {
      const cursor = new HandCursor(id)
      this.cursorGroup.add(cursor.group)
      return {
        mode: 'idle',
        prevPinching: false,
        panel: null,
        dockIndex: -1,
        rayDist0: 0.5,
        handDist0: 0.45,
        grabOffset: new THREE.Vector3(),
        lastU: 0,
        lastV: 0,
        hoverKey: '',
        cursor,
      }
    }
    this.rt = { right: make('right'), left: make('left') }
  }

  update(frame: TrackingFrame, dt: number): void {
    this.primeHands(frame)
    const eye = new THREE.Vector3(frame.head.x, frame.head.y, frame.head.z)
    const targets = this.panels.raycastTargets()

    let hint = ''
    for (const hand of frame.hands) {
      const rt = this.rt[hand.id]
      if (!hand.tracked) {
        rt.dockIndex = -1 // a lost hand must never trigger a dock launch
        if (rt.mode !== 'idle') this.endAction(rt, hand)
        this.clearHover(rt)
        rt.cursor.update(null, eye, 0, false, dt)
        rt.prevPinching = false
        continue
      }

      // Eye-through-hand ray.
      const handPos = new THREE.Vector3(hand.world.x, hand.world.y, hand.world.z)
      const dir = handPos.clone().sub(eye)
      if (dir.z > -1e-3) dir.z = -1e-3 // always aim into the room
      dir.normalize()
      this.raycaster.set(eye, dir)
      this.raycaster.far = 6

      const hits = this.raycaster.intersectObjects(targets, false)
      const hit = hits[0] ?? null

      // Cursor lands on the hit, or floats at mid-room depth.
      const cursorPoint = hit
        ? hit.point.clone()
        : eye.clone().addScaledVector(dir, (eye.z + 0.55) / Math.max(-dir.z, 1e-4))

      // --- Hover (only while not acting) --------------------------------
      if (rt.mode === 'idle' && !hand.pinching) {
        this.updateHover(rt, hit)
      }

      // --- Pinch edges ----------------------------------------------------
      if (hand.pinching && !rt.prevPinching) {
        this.beginAction(rt, hand, hit, eye, dir)
      } else if (hand.pinching && rt.mode !== 'idle') {
        this.updateAction(rt, hand, eye, dir, hit)
      } else if (!hand.pinching && rt.prevPinching && rt.mode !== 'idle') {
        this.endAction(rt, hand, hit)
      }
      rt.prevPinching = hand.pinching

      const hovering = rt.hoverKey !== '' || rt.mode !== 'idle'
      rt.cursor.update(cursorPoint, eye, hand.pinchStrength, hovering, dt)

      hint = this.hintFor(rt, hint)
    }
    this.setHint(hint)
  }

  private hintFor(rt: HandRuntime, current: string): string {
    switch (rt.mode) {
      case 'drag':
        return this.resize
          ? 'stretch — pull your hands apart'
          : 'move it · push or pull your hand to send it deeper'
      case 'scroll':
        return 'drag up / down to scroll'
      case 'rotate':
        return 'spin it — flick for momentum'
      case 'dockPress':
        return 'release to launch'
    }
    if (rt.hoverKey.startsWith('title')) return 'pinch to grab this window'
    if (rt.hoverKey.startsWith('scroll')) return 'pinch inside to scroll'
    if (rt.hoverKey.startsWith('rotate')) return 'pinch inside to spin the artifact'
    if (rt.hoverKey.startsWith('dock')) return 'pinch to launch'
    return current
  }

  // --- Hover ---------------------------------------------------------------

  private updateHover(rt: HandRuntime, hit: THREE.Intersection | null): void {
    let key = ''
    if (hit) {
      const panel = (hit.object.userData.panel as Panel | undefined) ?? null
      const dock = hit.object.userData.dock ? this.panels.dock : null
      if (panel && hit.uv) {
        const { region } = panel.regionAt(hit.uv)
        if (region === 'title') {
          key = `title:${panel.id}`
          panel.hover = 'title'
        } else {
          key = panel.app.scrollable
            ? `scroll:${panel.id}`
            : panel.app.onDrag
              ? `rotate:${panel.id}`
              : `content:${panel.id}`
          panel.hover = 'content'
        }
      } else if (dock && hit.uv) {
        const idx = dock.iconAt(hit.uv)
        if (idx >= 0) {
          key = `dock:${idx}`
          dock.setHover(idx)
        }
      }
    }
    if (key !== rt.hoverKey) {
      this.clearHover(rt)
      rt.hoverKey = key
      if (key) this.sfx.hover()
    }
  }

  private clearHover(rt: HandRuntime): void {
    if (rt.hoverKey.startsWith('dock')) this.panels.dock.setHover(-1)
    const m = rt.hoverKey.match(/^(?:title|scroll|rotate|content):(.+)$/)
    if (m) {
      const panel = this.panels.byId(m[1])
      // Don't clear the highlight if the other hand still hovers it.
      const other = Object.values(this.rt).find((o) => o !== rt)
      if (panel && !(other && other.hoverKey.endsWith(`:${panel.id}`))) panel.hover = 'none'
    }
    rt.hoverKey = ''
  }

  // --- Actions ---------------------------------------------------------------

  private beginAction(
    rt: HandRuntime,
    hand: HandState,
    hit: THREE.Intersection | null,
    eye: THREE.Vector3,
    dir: THREE.Vector3,
  ): void {
    if (!hit || !hit.uv) return
    const panel = (hit.object.userData.panel as Panel | undefined) ?? null
    if (panel) {
      const { region, u, v } = panel.regionAt(hit.uv)

      // Second hand pinching a panel the other hand already holds -> resize.
      const other = Object.values(this.rt).find((o) => o !== rt)
      if (other && other.mode === 'drag' && other.panel === panel) {
        this.resize = { panel, dist0: this.handGap(), scale0: panel.scale }
        rt.mode = 'drag'
        rt.panel = panel
        this.anchorDrag(rt, panel, eye, dir, hand)
        this.sfx.grab()
        return
      }

      if (region !== 'title' && panel.app.scrollable) {
        rt.mode = 'scroll'
        rt.panel = panel
        rt.lastV = v
        rt.lastU = u
        this.sfx.grab()
      } else if (region !== 'title' && panel.app.onDrag) {
        rt.mode = 'rotate'
        rt.panel = panel
        rt.lastU = u
        rt.lastV = v
        this.sfx.grab()
      } else {
        // Title bar always grabs; so does the body of a panel with no
        // content interactions of its own.
        panel.app.onTap?.({ u, v, hand: hand.id })
        rt.mode = 'drag'
        rt.panel = panel
        panel.grabbedBy = hand.id
        rt.rayDist0 = hit.distance
        rt.handDist0 = hand.camDistance
        rt.grabOffset.copy(panel.position).sub(hit.point)
        this.sfx.grab()
      }
    } else if (hit.object.userData.dock) {
      const idx = this.panels.dock.iconAt(hit.uv)
      if (idx >= 0) {
        rt.mode = 'dockPress'
        rt.dockIndex = idx
      }
    }
  }

  /** Re-anchor a drag so the panel does not jump to the ray. */
  private anchorDrag(
    rt: HandRuntime,
    panel: Panel,
    eye: THREE.Vector3,
    dir: THREE.Vector3,
    hand: HandState,
  ): void {
    const toPanel = panel.position.clone().sub(eye)
    const t = Math.max(toPanel.dot(dir), 0.05)
    const onRay = eye.clone().addScaledVector(dir, t)
    rt.rayDist0 = t
    rt.handDist0 = hand.camDistance
    rt.grabOffset.copy(panel.position).sub(onRay)
  }

  private updateAction(
    rt: HandRuntime,
    hand: HandState,
    eye: THREE.Vector3,
    dir: THREE.Vector3,
    hit: THREE.Intersection | null,
  ): void {
    const panel = rt.panel
    switch (rt.mode) {
      case 'drag': {
        if (!panel) return
        // Push / pull: hand moving toward the screen sends the panel deeper.
        const depth = clamp(rt.handDist0 / Math.max(hand.camDistance, 0.1), 0.45, 2.4)
        const d = rt.rayDist0 * Math.pow(depth, 1.5)
        panel.target.copy(eye).addScaledVector(dir, d).add(rt.grabOffset)
        panel.target.z = clamp(panel.target.z, -2.1, -0.12)

        // Two-hand stretch.
        if (this.resize && this.resize.panel === panel) {
          const gap = this.handGap()
          if (gap > 0 && this.resize.dist0 > 0) {
            panel.scale = clamp(
              (this.resize.scale0 * gap) / this.resize.dist0,
              0.55,
              2.1,
            )
          }
        }
        break
      }
      case 'scroll': {
        if (!panel || !hit || !hit.uv || hit.object !== panel.mesh) return
        const { v } = panel.regionAt(hit.uv)
        panel.app.onScroll?.(-(v - rt.lastV))
        rt.lastV = v
        break
      }
      case 'rotate': {
        if (!panel || !hit || !hit.uv || hit.object !== panel.mesh) return
        const { u, v } = panel.regionAt(hit.uv)
        panel.app.onDrag?.(u - rt.lastU, v - rt.lastV)
        rt.lastU = u
        rt.lastV = v
        break
      }
      case 'dockPress':
        break
    }
  }

  private endAction(rt: HandRuntime, _hand: HandState, hit: THREE.Intersection | null = null): void {
    switch (rt.mode) {
      case 'drag': {
        const panel = rt.panel
        if (panel) {
          if (panel.grabbedBy) panel.grabbedBy = null
          panel.velocity.clampLength(0, 1.8)
          this.sfx.release()
        }
        if (this.resize && this.resize.panel === panel) {
          this.resize = null
          // The other hand may still be holding — hand the panel back to it.
          const other = Object.values(this.rt).find((o) => o !== rt)
          if (other && other.mode === 'drag' && other.panel === panel && panel) {
            panel.grabbedBy = other === this.rt.right ? 'right' : 'left'
          }
        }
        break
      }
      case 'scroll':
        rt.panel?.app.onDragEnd?.()
        this.sfx.release()
        break
      case 'rotate':
        rt.panel?.app.onDragEnd?.()
        this.sfx.release()
        break
      case 'dockPress': {
        // Launch if the release still happened over the same icon.
        let overSame = false
        if (hit && hit.object.userData.dock && hit.uv) {
          overSame = this.panels.dock.iconAt(hit.uv) === rt.dockIndex
        }
        if (overSame || hit === null) {
          const item = this.panels.dock.items[rt.dockIndex]
          if (item) this.panels.toggle(item.id)
        }
        break
      }
    }
    rt.mode = 'idle'
    rt.panel = null
    rt.dockIndex = -1
  }

  /** Distance between the two hands' world positions (for resize). */
  private handGap(): number {
    return this.lastGap
  }

  private lastGap = 0.2

  /** Refresh the two-hand gap before processing gestures. */
  private primeHands(frame: TrackingFrame): void {
    const [a, b] = frame.hands
    if (a?.tracked && b?.tracked) {
      this.lastGap = Math.hypot(
        a.world.x - b.world.x,
        a.world.y - b.world.y,
        a.world.z - b.world.z,
      )
    }
  }
}
