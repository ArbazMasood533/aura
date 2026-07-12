import type * as THREE from 'three'

/** Position in room space (meters). Screen plane is z = 0, room is -z, viewer +z. */
export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface HeadPose extends Vec3 {
  /** false while the face is lost and the pose is easing home. */
  tracked: boolean
}

export type Handedness = 'left' | 'right'

export interface HandState {
  id: Handedness
  tracked: boolean
  /** Estimated hand position in room space (between viewer and screen). */
  world: Vec3
  /** 0..1 — how closed the thumb-index pinch is (1 = touching). */
  pinchStrength: number
  /** Debounced pinch with hysteresis. */
  pinching: boolean
  /** Estimated distance from webcam, used for push/pull depth. */
  camDistance: number
  /** Raw normalized landmarks (mirrored), for the PiP overlay. 21 points. */
  landmarks: Array<{ x: number; y: number }> | null
}

/** One tracking sample delivered to the engine every animation frame. */
export interface TrackingFrame {
  head: HeadPose
  hands: HandState[]
  /** Face bounding box in mirrored normalized coords, for the PiP overlay. */
  faceBox: { x: number; y: number; w: number; h: number } | null
  /** ms spent in the detectors this frame (0 when reusing a cached result). */
  detectMs: number
}

/** Anything that produces TrackingFrames (webcam, simulation, mouse puppet). */
export interface Tracker {
  start(onStatus: (msg: string) => void): Promise<void>
  /** Called once per rAF with the current time in ms. */
  read(now: number): TrackingFrame
  /** Video element for the PiP view, if this tracker has one. */
  readonly video: HTMLVideoElement | null
  readonly label: string
}

export interface PointerEventInfo {
  /** Panel-content UV: 0..1 across the content area, y down. */
  u: number
  v: number
  hand: Handedness
}

/** Implemented by each floating app. Drawn onto the panel's canvas. */
export interface PanelApp {
  readonly id: string
  readonly title: string
  /** Content size in meters (excludes title bar). */
  readonly width: number
  readonly height: number
  /** Redraw every frame (animated) or only when marked dirty. */
  readonly animated: boolean
  readonly scrollable?: boolean
  /** Optional 3D object mounted in front of the panel plane. */
  object3d?: THREE.Object3D
  init?(ctx: AppContext): void
  update(dt: number, time: number): void
  draw(g: CanvasRenderingContext2D, w: number, h: number, time: number): void
  /** Vertical scroll from pinch-drag, in content-heights. */
  onScroll?(dy: number): void
  /** Free drag inside content (used by the model lab to rotate). */
  onDrag?(dx: number, dy: number): void
  onDragEnd?(): void
  onTap?(info: PointerEventInfo): void
  /** Return true if something changed and a redraw is needed. */
  isDirty(): boolean
}

export interface AppContext {
  requestRedraw(): void
  telemetry: Telemetry
}

/** Shared live stats, displayed by the CORE panel and the HUD. */
export interface Telemetry {
  fps: number
  detectMs: number
  head: HeadPose
  hands: HandState[]
  panelsOpen: number
  bootTime: number
}
