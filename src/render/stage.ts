import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { CONFIG, NO_BLOOM } from '../core/config'
import { OffAxisCamera } from './offAxis'

/** Owns the WebGL renderer, scene graph root, off-axis camera and bloom chain. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene: THREE.Scene
  readonly offAxis: OffAxisCamera
  private composer: EffectComposer
  private bloomPass: UnrealBloomPass
  bloomEnabled = !NO_BLOOM

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    })
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05

    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(0x04060c)
    this.scene.fog = new THREE.Fog(0x04060c, 1.4, CONFIG.room.depth + 1.6)

    this.offAxis = new OffAxisCamera(innerWidth / innerHeight)

    this.composer = new EffectComposer(this.renderer)
    this.composer.addPass(new RenderPass(this.scene, this.offAxis.camera))
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(innerWidth, innerHeight),
      CONFIG.render.bloomStrength,
      CONFIG.render.bloomRadius,
      CONFIG.render.bloomThreshold,
    )
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(new OutputPass())

    this.resize()
    addEventListener('resize', () => this.resize())
  }

  resize(): void {
    const w = innerWidth
    const h = innerHeight
    const pr = Math.min(devicePixelRatio || 1, CONFIG.render.maxPixelRatio)
    this.renderer.setPixelRatio(pr)
    this.renderer.setSize(w, h)
    this.composer.setPixelRatio(pr)
    this.composer.setSize(w, h)
    this.bloomPass.resolution.set(w, h)
    this.offAxis.setAspect(w / h)
  }

  render(): void {
    if (this.bloomEnabled) {
      this.composer.render()
    } else {
      this.renderer.render(this.scene, this.offAxis.camera)
    }
  }
}
