import * as THREE from 'three'
import type { PanelApp, Telemetry, Vec3 } from '../core/types'
import { Panel } from './Panel'
import { Dock } from './dock'

export interface PanelSpec {
  app: PanelApp
  label: string
  home: Vec3
  /** Open automatically during boot. */
  autoOpen: boolean
}

/** Owns every panel + the dock; drives their per-frame updates. */
export class PanelManager {
  readonly group = new THREE.Group()
  readonly panels: Panel[] = []
  readonly dock: Dock
  private homes = new Map<string, THREE.Vector3>()
  private bootQueue: Array<{ panel: Panel; at: number }> = []
  private onToggleSound: (open: boolean) => void = () => {}

  constructor(specs: PanelSpec[], telemetry: Telemetry) {
    for (const spec of specs) {
      const panel = new Panel(spec.app, telemetry)
      const home = new THREE.Vector3(spec.home.x, spec.home.y, spec.home.z)
      panel.group.position.copy(home)
      panel.target.copy(home)
      this.homes.set(panel.id, home)
      this.panels.push(panel)
      this.group.add(panel.group)
    }
    this.dock = new Dock(specs.map((s) => ({ id: s.app.id, label: s.label })))
    this.group.add(this.dock.group)
  }

  setToggleSound(fn: (open: boolean) => void): void {
    this.onToggleSound = fn
  }

  /** Staggered opening cascade at boot. */
  bootOpen(specs: PanelSpec[], now: number): void {
    let delay = 0
    for (const spec of specs) {
      if (!spec.autoOpen) continue
      const panel = this.byId(spec.app.id)
      if (panel) {
        this.bootQueue.push({ panel, at: now + delay })
        delay += 0.22
      }
    }
  }

  byId(id: string): Panel | null {
    return this.panels.find((p) => p.id === id) ?? null
  }

  toggle(id: string): void {
    const panel = this.byId(id)
    if (!panel) return
    if (panel.isOpen) {
      panel.close()
      this.onToggleSound(false)
    } else {
      const home = this.homes.get(id)!
      panel.open(home)
      this.onToggleSound(true)
    }
  }

  /** Meshes for gesture raycasts (visible panels + dock). */
  raycastTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = this.panels.filter((p) => p.group.visible).map((p) => p.mesh)
    targets.push(this.dock.mesh)
    return targets
  }

  /** Live geometry for the sim script. */
  query(id: string): { pos: Vec3; w: number; h: number } | null {
    const p = this.byId(id)
    if (!p || !p.isOpen) return null
    return {
      pos: { x: p.position.x, y: p.position.y, z: p.position.z },
      w: p.w * p.scale,
      h: p.h * p.scale,
    }
  }

  update(dt: number, time: number, head: THREE.Vector3): void {
    while (this.bootQueue.length && time >= this.bootQueue[0].at) {
      this.bootQueue.shift()!.panel.open()
    }
    for (const panel of this.panels) {
      panel.update(dt, time, head)
      const idx = this.dock.items.findIndex((i) => i.id === panel.id)
      if (idx >= 0) this.dock.setOpen(idx, panel.isOpen)
    }
    this.dock.update()
  }

  openCount(): number {
    return this.panels.filter((p) => p.isOpen).length
  }
}
