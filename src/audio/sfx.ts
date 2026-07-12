// All UI sound is synthesized — zero audio assets. The master bus feeds an
// AnalyserNode that the PULSE panel visualizes, so the interface literally
// watches its own soundtrack.

export class Sfx {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private ambientNodes: OscillatorNode[] = []
  muted = false

  /** Must be called from a user gesture (autoplay policy). Idempotent. */
  enable(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume()
      return
    }
    const ctx = new AudioContext()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = 0.6
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 256
    this.analyser.smoothingTimeConstant = 0.82
    const limiter = ctx.createDynamicsCompressor()
    limiter.threshold.value = -18
    limiter.ratio.value = 8
    this.master.connect(this.analyser)
    this.analyser.connect(limiter)
    limiter.connect(ctx.destination)
    this.startAmbient()
  }

  getAnalyser(): AnalyserNode | null {
    return this.analyser
  }

  toggleMute(): boolean {
    this.muted = !this.muted
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.05)
    }
    return this.muted
  }

  private startAmbient(): void {
    const ctx = this.ctx!
    const pad = ctx.createGain()
    pad.gain.value = 0.05
    // Two barely-detuned low sines beat against each other — a slow shimmer.
    for (const f of [55, 55.4, 110.3]) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = f
      const og = ctx.createGain()
      og.gain.value = f > 100 ? 0.25 : 1
      osc.connect(og)
      og.connect(pad)
      osc.start()
      this.ambientNodes.push(osc)
    }
    // Breathing LFO.
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.08
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 0.02
    lfo.connect(lfoGain)
    lfoGain.connect(pad.gain)
    lfo.start()
    pad.connect(this.master!)
  }

  private blip(
    freq: number,
    dur: number,
    opts: { type?: OscillatorType; gain?: number; sweepTo?: number; delay?: number } = {},
  ): void {
    if (!this.ctx || !this.master || this.muted) return
    const ctx = this.ctx
    const t0 = ctx.currentTime + (opts.delay ?? 0)
    const osc = ctx.createOscillator()
    osc.type = opts.type ?? 'sine'
    osc.frequency.setValueAtTime(freq, t0)
    if (opts.sweepTo) osc.frequency.exponentialRampToValueAtTime(opts.sweepTo, t0 + dur)
    const g = ctx.createGain()
    const peak = opts.gain ?? 0.12
    g.gain.setValueAtTime(0, t0)
    g.gain.linearRampToValueAtTime(peak, t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0004, t0 + dur)
    osc.connect(g)
    g.connect(this.master)
    osc.start(t0)
    osc.stop(t0 + dur + 0.02)
  }

  private noise(dur: number, filterFreq: number, gain: number, sweepTo?: number): void {
    if (!this.ctx || !this.master || this.muted) return
    const ctx = this.ctx
    const t0 = ctx.currentTime
    const len = Math.ceil(ctx.sampleRate * dur)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    const src = ctx.createBufferSource()
    src.buffer = buf
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.1
    filter.frequency.setValueAtTime(filterFreq, t0)
    if (sweepTo) filter.frequency.exponentialRampToValueAtTime(sweepTo, t0 + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(gain, t0)
    g.gain.exponentialRampToValueAtTime(0.0004, t0 + dur)
    src.connect(filter)
    filter.connect(g)
    g.connect(this.master)
    src.start(t0)
  }

  hover(): void {
    this.blip(1250, 0.06, { type: 'sine', gain: 0.05 })
  }

  grab(): void {
    this.blip(190, 0.12, { type: 'triangle', gain: 0.18, sweepTo: 150 })
    this.noise(0.05, 2400, 0.05)
  }

  release(): void {
    this.blip(340, 0.16, { type: 'sine', gain: 0.1, sweepTo: 520 })
    this.noise(0.22, 900, 0.05, 3200)
  }

  toggle(open: boolean): void {
    if (open) {
      this.blip(520, 0.1, { gain: 0.1 })
      this.blip(780, 0.14, { gain: 0.1, delay: 0.07 })
    } else {
      this.blip(780, 0.1, { gain: 0.08 })
      this.blip(520, 0.14, { gain: 0.08, delay: 0.07 })
    }
  }

  boot(): void {
    this.blip(160, 0.9, { type: 'sawtooth', gain: 0.05, sweepTo: 320 })
    this.blip(330, 0.5, { gain: 0.09, delay: 0.25 })
    this.blip(495, 0.5, { gain: 0.09, delay: 0.45 })
    this.blip(660, 0.8, { gain: 0.1, delay: 0.65 })
    this.noise(1.1, 500, 0.04, 6000)
  }
}
