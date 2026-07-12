import './style.css'
import * as THREE from 'three'
import { AUTOBOOT, CONFIG, SIM_MODE } from './core/config'
import type { Telemetry, Tracker, TrackingFrame } from './core/types'
import { lerp } from './core/filters'
import { Stage } from './render/stage'
import { Room } from './render/room'
import { PanelManager, type PanelSpec } from './panels/PanelManager'
import { WelcomeApp } from './panels/apps/welcome'
import { GalleryApp } from './panels/apps/gallery'
import { OrbitApp } from './panels/apps/orbit'
import { PulseApp } from './panels/apps/pulse'
import { SystemApp } from './panels/apps/system'
import { GestureEngine } from './interact/gestures'
import { Sfx } from './audio/sfx'
import { Hud } from './ui/hud'
import { WebcamTracker } from './tracking/webcamTracker'
import { SimTracker } from './sim/simTracker'

const canvas = document.getElementById('stage') as HTMLCanvasElement
const stage = new Stage(canvas)
const hud = new Hud()
const sfx = new Sfx()

const telemetry: Telemetry = {
  fps: 60,
  detectMs: 0,
  head: { ...CONFIG.head.default, tracked: false },
  hands: [],
  panelsOpen: 0,
  bootTime: 0,
}

const room = new Room()
stage.scene.add(room.group)

const specs: PanelSpec[] = [
  { app: new WelcomeApp(), label: 'intro', home: { x: -0.16, y: 0.05, z: -0.42 }, autoOpen: true },
  { app: new GalleryApp(), label: 'atlas', home: { x: 0.24, y: 0.02, z: -0.6 }, autoOpen: true },
  { app: new OrbitApp(), label: 'orbit', home: { x: -0.32, y: -0.08, z: -0.78 }, autoOpen: true },
  { app: new PulseApp(() => sfx.getAnalyser()), label: 'pulse', home: { x: 0.37, y: 0.25, z: -1.05 }, autoOpen: true },
  { app: new SystemApp(), label: 'core', home: { x: -0.1, y: -0.3, z: -1.1 }, autoOpen: true },
]

const panels = new PanelManager(specs, telemetry)
panels.setToggleSound((open) => sfx.toggle(open))
stage.scene.add(panels.group)

const gestures = new GestureEngine(panels, sfx, (t) => hud.setHint(t))
stage.scene.add(gestures.cursorGroup)

// Chrome that hugs the window edges follows the canvas aspect.
function layoutChrome(): void {
  room.layoutFrame(stage.offAxis.halfW, stage.offAxis.halfH)
  panels.dock.group.position.set(0, -stage.offAxis.halfH * 1.32, -0.3)
}
layoutChrome()
addEventListener('resize', layoutChrome)

// --- Trackers ---------------------------------------------------------------

const webcam = SIM_MODE ? null : new WebcamTracker()
const sim = new SimTracker()
sim.queryPanel = (id) => panels.query(id)
let tracker: Tracker = webcam ?? sim
let started = false

const IDLE_FRAME: TrackingFrame = {
  head: { ...CONFIG.head.default, tracked: false },
  hands: [],
  faceBox: null,
  detectMs: 0,
}

async function boot(withTracker: Tracker): Promise<void> {
  tracker = withTracker
  hud.hideBootButton()
  try {
    await tracker.start((msg) => hud.setBootStatus(msg))
  } catch (err) {
    console.error('tracker start failed', err)
    hud.showBootError(
      tracker.label === 'webcam'
        ? 'camera unavailable — allow access and retry'
        : 'failed to start',
    )
    return
  }
  started = true
  telemetry.bootTime = performance.now() / 1000
  hud.setBootStatus('sensors online — welcome')
  sfx.boot()
  panels.bootOpen(specs, performance.now() / 1000 + 0.4)
  setTimeout(() => hud.dismissBoot(), 650)
}

hud.onInitialize(() => {
  sfx.enable()
  void boot(tracker)
})
hud.onSimFallback(() => {
  sfx.enable()
  void boot(sim)
})
if (AUTOBOOT) void boot(tracker)

// Autoplay policy: make sure audio wakes on the first real user gesture.
addEventListener('pointerdown', () => sfx.enable(), { once: true })

// --- Hotkeys ------------------------------------------------------------------

addEventListener('keydown', (e) => {
  switch (e.key.toLowerCase()) {
    case 'c':
      if (tracker instanceof WebcamTracker) {
        tracker.recenter()
        hud.toast('view recentered')
      }
      break
    case 'm':
      sfx.enable()
      hud.toast(sfx.toggleMute() ? 'audio muted' : 'audio live')
      break
    case 'b':
      stage.bloomEnabled = !stage.bloomEnabled
      hud.toast(stage.bloomEnabled ? 'glow on' : 'glow off')
      break
  }
})

// --- Main loop ------------------------------------------------------------------

const eyeVec = new THREE.Vector3()
let last = performance.now()
let pipClock = 0

function frame(now: number): void {
  requestAnimationFrame(frame)
  tick(now)
}

function tick(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.05)
  last = now
  const time = now / 1000

  const tf = started ? tracker.read(now) : IDLE_FRAME

  telemetry.fps = lerp(telemetry.fps, 1 / Math.max(dt, 1e-4), 0.06)
  if (tf.detectMs > 0) telemetry.detectMs = lerp(telemetry.detectMs, tf.detectMs, 0.15)
  telemetry.head = tf.head
  telemetry.hands = tf.hands
  telemetry.panelsOpen = panels.openCount()

  stage.offAxis.update(tf.head)
  eyeVec.set(tf.head.x, tf.head.y, tf.head.z)

  if (started) gestures.update(tf, dt)
  panels.update(dt, time, eyeVec)
  room.update(dt, time)

  hud.update(tf, telemetry.fps, time, tracker.label)
  if (time - pipClock > 1 / 30) {
    pipClock = time
    hud.drawPip(tf, tracker.video, time)
  }

  stage.render()
}
requestAnimationFrame(frame)

// --- Headless verification hook -----------------------------------------------
// Hidden tabs freeze rAF, which makes automated preview testing impossible.
// __aura lets a test harness pump frames with a synthetic clock and read the
// drawing buffer back synchronously (valid because no rAF task has cleared it).
let syntheticNow = performance.now()
;(window as unknown as { __aura: unknown }).__aura = {
  step(ms = 16.7, frames = 1): number {
    for (let i = 0; i < frames; i++) {
      syntheticNow += ms
      tick(syntheticNow)
    }
    return syntheticNow
  },
  snap(width = 640, quality = 0.6): string {
    const src = canvas
    const scale = width / src.width
    const out = document.createElement('canvas')
    out.width = Math.round(src.width * scale)
    out.height = Math.round(src.height * scale)
    out.getContext('2d')!.drawImage(src, 0, 0, out.width, out.height)
    return out.toDataURL('image/jpeg', quality)
  },
  state(): unknown {
    return {
      started,
      fps: Math.round(telemetry.fps),
      head: telemetry.head,
      hands: telemetry.hands.map((h) => ({
        id: h.id,
        tracked: h.tracked,
        pinching: h.pinching,
        world: h.world,
      })),
      panels: panels.panels.map((p) => ({
        id: p.id,
        open: p.isOpen,
        scale: +p.scale.toFixed(3),
        pos: p.position.toArray().map((v) => +v.toFixed(3)),
      })),
      hint: document.getElementById('hint')?.textContent ?? '',
      stats: document.getElementById('stats')?.textContent ?? '',
    }
  },
}
