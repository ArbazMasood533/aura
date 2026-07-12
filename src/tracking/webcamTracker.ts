import {
  FaceLandmarker,
  HandLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision'
import { CONFIG } from '../core/config'
import { OneEuro, OneEuro3, clamp, damp } from '../core/filters'
import type { HandState, Handedness, HeadPose, Tracker, TrackingFrame } from '../core/types'
import { distanceFromSize, imageToRoom, spanXNorm } from './pinhole'

// MediaPipe iris-center landmark indices (478-point face model).
const IRIS_L = 468
const IRIS_R = 473
// Hand landmark indices.
const WRIST = 0
const THUMB_TIP = 4
const INDEX_TIP = 8
const MIDDLE_MCP = 9

class HandSlot {
  state: HandState
  worldFilter = new OneEuro3(CONFIG.filters.cursor)
  distFilter = new OneEuro(CONFIG.filters.handScale)
  pinchFilter = new OneEuro(CONFIG.filters.pinch)
  lastSeen = -Infinity

  constructor(id: Handedness) {
    this.state = {
      id,
      tracked: false,
      world: { x: 0, y: 0, z: 0.4 },
      pinchStrength: 0,
      pinching: false,
      camDistance: 0.45,
      landmarks: null,
    }
  }

  drop(): void {
    if (!this.state.tracked) return
    this.state.tracked = false
    this.state.pinching = false
    this.state.pinchStrength = 0
    this.state.landmarks = null
    this.worldFilter.reset()
    this.distFilter.reset()
    this.pinchFilter.reset()
  }
}

export class WebcamTracker implements Tracker {
  readonly label = 'webcam'
  video: HTMLVideoElement
  private face!: FaceLandmarker
  private hands!: HandLandmarker
  private lastVideoTime = -1
  private headFilter = new OneEuro3(CONFIG.filters.head)
  private head: HeadPose = { ...CONFIG.head.default, tracked: false }
  private headOffset = { x: 0, y: 0, z: 0 }
  private lastFaceSeen = -Infinity
  private slots = [new HandSlot('right'), new HandSlot('left')]
  private faceBox: TrackingFrame['faceBox'] = null
  private lastNow = 0
  private detectMs = 0
  private rawHead: { x: number; y: number; z: number } | null = null

  constructor() {
    this.video = document.createElement('video')
    this.video.playsInline = true
    this.video.muted = true
  }

  async start(onStatus: (msg: string) => void): Promise<void> {
    onStatus('requesting camera')
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    })
    this.video.srcObject = stream
    await this.video.play()

    onStatus('loading vision runtime')
    const fileset = await FilesetResolver.forVisionTasks('wasm')

    onStatus('loading face model')
    this.face = await FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: 'models/face_landmarker.task', delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    })

    onStatus('loading hand model')
    this.hands = await HandLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: 'models/hand_landmarker.task', delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    })
    onStatus('sensors online')
  }

  /** Re-zero the head pose so the current position becomes the default view. */
  recenter(): void {
    if (!this.rawHead) return
    this.headOffset = {
      x: CONFIG.head.default.x - this.rawHead.x,
      y: CONFIG.head.default.y - this.rawHead.y,
      z: CONFIG.head.default.z - this.rawHead.z,
    }
  }

  read(now: number): TrackingFrame {
    const dt = Math.max((now - this.lastNow) / 1000, 1e-3)
    this.lastNow = now

    // Only run the detectors when the camera has produced a new frame.
    if (this.video.currentTime !== this.lastVideoTime && this.video.readyState >= 2) {
      this.lastVideoTime = this.video.currentTime
      const t0 = performance.now()
      const faceRes = this.face.detectForVideo(this.video, now)
      const handRes = this.hands.detectForVideo(this.video, now)
      this.detectMs = performance.now() - t0
      this.ingestFace(faceRes.faceLandmarks[0] ?? null, now, dt)
      this.ingestHands(handRes.landmarks, handRes.handedness, now, dt)
    } else {
      this.detectMs = 0
    }

    // Ease home when the face is lost; drop hands that vanished.
    if (now - this.lastFaceSeen > 400) {
      this.head.tracked = false
      const k = 3 / CONFIG.head.recoverTime
      this.head.x = damp(this.head.x, CONFIG.head.default.x, k, dt)
      this.head.y = damp(this.head.y, CONFIG.head.default.y, k, dt)
      this.head.z = damp(this.head.z, CONFIG.head.default.z, k, dt)
    }
    for (const slot of this.slots) {
      if (now - slot.lastSeen > CONFIG.hand.lostAfterMs) slot.drop()
    }

    return {
      head: { ...this.head },
      hands: this.slots.map((s) => ({ ...s.state, world: { ...s.state.world } })),
      faceBox: this.faceBox,
      detectMs: this.detectMs,
    }
  }

  private aspect(): number {
    return (this.video.videoWidth || 640) / (this.video.videoHeight || 480)
  }

  private ingestFace(lm: NormalizedLandmark[] | null, now: number, dt: number): void {
    if (!lm || lm.length <= IRIS_R) {
      this.faceBox = null
      return
    }
    this.lastFaceSeen = now
    const aspect = this.aspect()

    // Mirror x so everything behaves like a mirror (move right -> +x).
    const li = { x: 1 - lm[IRIS_L].x, y: lm[IRIS_L].y }
    const ri = { x: 1 - lm[IRIS_R].x, y: lm[IRIS_R].y }
    const ipd = spanXNorm(li, ri, aspect)
    const dist = clamp(
      distanceFromSize(CONFIG.head.ipdMeters, ipd),
      CONFIG.head.zRange[0],
      CONFIG.head.zRange[1],
    )
    const mid = { x: (li.x + ri.x) / 2, y: (li.y + ri.y) / 2 }
    const raw = imageToRoom(mid.x, mid.y, aspect, dist)
    this.rawHead = raw

    const filtered = this.headFilter.filter(raw, dt)
    const r = CONFIG.head.xyRange
    this.head = {
      x: clamp(filtered.x + this.headOffset.x, -r, r),
      y: clamp(filtered.y + this.headOffset.y, -r, r),
      z: clamp(filtered.z + this.headOffset.z, CONFIG.head.zRange[0], CONFIG.head.zRange[1]),
      tracked: true,
    }

    // Face bounds for the PiP overlay (mirrored coords).
    let minX = 1, minY = 1, maxX = 0, maxY = 0
    for (let i = 0; i < lm.length; i += 8) {
      const x = 1 - lm[i].x
      const y = lm[i].y
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
    this.faceBox = { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
  }

  private ingestHands(
    allLandmarks: NormalizedLandmark[][],
    handedness: Array<Array<{ categoryName: string }>>,
    now: number,
    dt: number,
  ): void {
    const aspect = this.aspect()
    const claimed = new Set<number>()

    for (let i = 0; i < allLandmarks.length && i < 2; i++) {
      const lm = allLandmarks[i]
      // MediaPipe assumes selfie (pre-mirrored) input; our raw frame is not
      // mirrored, so the reported handedness is flipped relative to the
      // user's physical hand. We mirror landmarks ourselves, so swap labels.
      const reported = handedness[i]?.[0]?.categoryName ?? 'Right'
      const id: Handedness = reported === 'Left' ? 'right' : 'left'
      let slot = this.slots.find((s) => s.state.id === id && !claimed.has(this.slots.indexOf(s)))
      if (!slot) slot = this.slots.find((s) => !claimed.has(this.slots.indexOf(s)))
      if (!slot) continue
      claimed.add(this.slots.indexOf(slot))

      const mirrored = lm.map((p) => ({ x: 1 - p.x, y: p.y }))
      const span = spanXNorm(mirrored[WRIST], mirrored[MIDDLE_MCP], aspect)
      const rawDist = clamp(distanceFromSize(CONFIG.hand.knuckleSpanMeters, span), 0.15, 1.2)
      const dist = slot.distFilter.filter(rawDist, dt)

      // Grab point = pinch centroid (thumb tip / index tip midpoint).
      const gx = (mirrored[THUMB_TIP].x + mirrored[INDEX_TIP].x) / 2
      const gy = (mirrored[THUMB_TIP].y + mirrored[INDEX_TIP].y) / 2
      const world = slot.worldFilter.filter(imageToRoom(gx, gy, aspect, dist), dt)

      // Pinch: thumb-index gap relative to hand span, with hysteresis.
      const gap = spanXNorm(mirrored[THUMB_TIP], mirrored[INDEX_TIP], aspect) / Math.max(span, 1e-4)
      const strength = slot.pinchFilter.filter(clamp(1 - (gap - 0.18) / (0.6 - 0.18), 0, 1), dt)
      const wasPinching = slot.state.pinching
      const pinching = wasPinching
        ? gap < CONFIG.hand.pinchExit
        : gap < CONFIG.hand.pinchEnter

      slot.lastSeen = now
      slot.state.tracked = true
      slot.state.world = world
      slot.state.camDistance = dist
      slot.state.pinchStrength = strength
      slot.state.pinching = pinching
      slot.state.landmarks = mirrored
    }
  }
}
