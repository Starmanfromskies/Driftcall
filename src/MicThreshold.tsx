import { useEffect, useRef, useState } from 'react'
import { Activity, MicOff } from 'lucide-react'
import { rmsToPercent, subscribeLiveMic, thresholdToDb, type LiveMicReading } from './micGate'

type Props = {
  threshold: number
  onChange: (value: number) => void
  input: string
  inputVolume: number
  externalAnalyser?: AnalyserNode | null
}

const BANDS = 32
const SCALE_TICKS = ['-60', '-48', '-36', '-24', '-12', '0 dB']

export function MicThreshold({ threshold, onChange, input, inputVolume, externalAnalyser }: Props) {
  const [liveLocal, setLiveLocal] = useState(false)
  const [hasCallSignal, setHasCallSignal] = useState(false)
  const [error, setError] = useState('')
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const statusRef = useRef<HTMLSpanElement>(null)
  const thresholdRef = useRef(threshold)
  thresholdRef.current = threshold
  const volumeRef = useRef(inputVolume)
  volumeRef.current = inputVolume

  const stateRef = useRef({
    level: 0,
    peakHold: 0,
    peakDecay: 0,
    open: true,
    active: false,
    bands: new Float32Array(BANDS),
    lastSignal: 0,
  })

  // Draw the level meter, 32-band live equalizer, shaded noise-floor zone and threshold line.
  function draw() {
    const canvas = canvasRef.current
    if (!canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = canvas.clientWidth || 440
    const height = canvas.clientHeight || 58
    const targetW = Math.round(width * dpr)
    const targetH = Math.round(height * dpr)
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW
      canvas.height = targetH
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.save()
    ctx.scale(dpr, dpr)
    ctx.clearRect(0, 0, width, height)

    const s = stateRef.current
    const thr = Math.max(0, Math.min(100, thresholdRef.current))
    const thrX = (thr / 100) * width
    const levelW = (Math.max(0, Math.min(100, s.level)) / 100) * width
    const peakX = (Math.max(0, Math.min(100, s.peakHold)) / 100) * width
    const passing = thr <= 0 || s.open

    // Background track
    ctx.fillStyle = '#111217'
    ctx.fillRect(0, 0, width, height)

    // Shaded gated / ambient noise zone on the left of the threshold
    if (thr > 0) {
      ctx.fillStyle = 'rgba(255, 168, 92, 0.08)'
      ctx.fillRect(0, 0, thrX, height)
    }

    // Subtle vertical grid lines at each 20% (-12 dB) division
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)'
    for (let i = 1; i < 5; i++) {
      ctx.fillRect(Math.round((width * i) / 5), 0, 1, height)
    }

    // Top RMS level strip (height 10px)
    const barY = 5
    const barH = 10
    ctx.fillStyle = '#1a1c24'
    ctx.fillRect(0, barY, width, barH)

    if (levelW > 0.5) {
      const grad = ctx.createLinearGradient(0, 0, width, 0)
      if (passing) {
        grad.addColorStop(0, '#78cc52')
        grad.addColorStop(0.68, '#b5f369')
        grad.addColorStop(0.88, '#f6d365')
        grad.addColorStop(1, '#ff7d89')
      } else {
        grad.addColorStop(0, '#555966')
        grad.addColorStop(1, '#d69756')
      }
      ctx.fillStyle = grad
      ctx.fillRect(0, barY, levelW, barH)
    }

    if (s.peakHold > 1) {
      ctx.fillStyle = passing ? '#e8ffc7' : '#e0a96d'
      ctx.fillRect(Math.max(0, Math.min(width - 2, peakX - 1)), barY, 2, barH)
    }

    // Live 32-band audio equalizer underneath the level strip
    const eqTop = 20
    const eqBottom = height - 4
    const eqH = Math.max(8, eqBottom - eqTop)
    const gap = 3
    const barW = Math.max(2, (width - gap * (BANDS + 1)) / BANDS)
    for (let i = 0; i < BANDS; i++) {
      const v = Math.max(0.06, Math.min(1, s.bands[i]))
      const h = v * eqH
      const x = gap + i * (barW + gap)
      const y = eqBottom - h
      const barCenterPct = ((x + barW * 0.5) / width) * 100
      const activeBar = thr <= 0 || (passing && barCenterPct >= thr * 0.25)
      if (s.active && v > 0.08) {
        ctx.fillStyle = passing
          ? activeBar
            ? '#b5f369'
            : 'rgba(181, 243, 105, 0.52)'
          : 'rgba(214, 151, 86, 0.45)'
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.11)'
      }
      ctx.beginPath()
      ctx.roundRect(x, y, barW, h, 2)
      ctx.fill()
    }

    // Precision vertical threshold boundary line
    if (thr > 0) {
      ctx.fillStyle = passing ? '#b5f369' : '#f5a962'
      const lineX = Math.max(1, Math.min(width - 2, Math.round(thrX)))
      ctx.fillRect(lineX - 1, 0, 2, height)
      // Top marker triangle
      ctx.beginPath()
      ctx.moveTo(lineX - 5, 0)
      ctx.lineTo(lineX + 5, 0)
      ctx.lineTo(lineX, 6)
      ctx.closePath()
      ctx.fill()
    }

    ctx.restore()

    if (statusRef.current) {
      if (thr <= 0) {
        statusRef.current.textContent = 'Off'
        statusRef.current.dataset.gate = 'off'
      } else if (!s.active) {
        statusRef.current.textContent = thresholdToDb(thr) + ' dB'
        statusRef.current.dataset.gate = 'idle'
      } else {
        statusRef.current.textContent = (s.open ? 'Open · ' : 'Gated · ') + thresholdToDb(thr) + ' dB'
        statusRef.current.dataset.gate = s.open ? 'open' : 'closed'
      }
    }
  }

  function ingest(percent: number, open: boolean, freq?: Uint8Array) {
    const s = stateRef.current
    s.active = true
    s.lastSignal = performance.now()
    s.level = percent > s.level ? s.level * 0.35 + percent * 0.65 : s.level * 0.72 + percent * 0.28
    if (percent >= s.peakHold) {
      s.peakHold = percent
      s.peakDecay = 22
    } else if (s.peakDecay > 0) {
      s.peakDecay--
    } else {
      s.peakHold = Math.max(s.level, s.peakHold - 1.6)
    }
    s.open = open
    if (freq && freq.length > 0) {
      // Logarithmic bin grouping across speech spectrum (80 Hz .. 10 kHz)
      const usable = Math.min(freq.length, 160)
      for (let b = 0; b < BANDS; b++) {
        const start = Math.floor(Math.pow(usable, b / BANDS)) - 1
        const end = Math.max(start + 1, Math.floor(Math.pow(usable, (b + 1) / BANDS)))
        let peak = 0
        for (let i = Math.max(1, start); i < Math.min(usable, end); i++) {
          if (freq[i] > peak) peak = freq[i]
        }
        const norm = Math.min(1, (peak / 255) * (0.75 + (volumeRef.current / 100) * 0.45))
        s.bands[b] = norm > s.bands[b] ? s.bands[b] * 0.25 + norm * 0.75 : s.bands[b] * 0.76 + norm * 0.24
      }
    } else {
      // Fallback smooth shape if only RMS is available
      const base = percent / 100
      for (let b = 0; b < BANDS; b++) {
        const shape = Math.sin(((b + 1) / (BANDS + 1)) * Math.PI)
        const target = Math.min(1, base * (0.4 + 0.75 * shape))
        s.bands[b] = s.bands[b] * 0.6 + target * 0.4
      }
    }
    draw()
  }

  // Redraw immediately when threshold slider moves even if meter is idle.
  useEffect(() => {
    const s = stateRef.current
    const thr = Math.max(0, Math.min(100, threshold))
    if (!s.active) s.open = thr <= 0
    draw()
  }, [threshold])

  // Stop local live meter if Test mic takes over or window hides.
  useEffect(() => {
    if (externalAnalyser && liveLocal) setLiveLocal(false)
  }, [externalAnalyser, liveLocal])

  useEffect(() => {
    const onHidden = () => {
      if (document.hidden || document.documentElement.hasAttribute('data-art-paused')) setLiveLocal(false)
    }
    document.addEventListener('visibilitychange', onHidden)
    return () => document.removeEventListener('visibilitychange', onHidden)
  }, [])

  // Subscribe to active call microphone meter when available and no local analyser is active.
  useEffect(() => {
    if (externalAnalyser || liveLocal) return
    let staleTimer = 0
    const unsub = subscribeLiveMic((reading: LiveMicReading) => {
      setHasCallSignal(true)
      const thr = thresholdRef.current
      ingest(reading.percent, thr <= 0 || reading.percent >= thr, reading.bands)
      window.clearTimeout(staleTimer)
      staleTimer = window.setTimeout(() => {
        setHasCallSignal(false)
        stateRef.current.active = false
        stateRef.current.level = 0
        stateRef.current.peakHold = 0
        stateRef.current.bands.fill(0)
        draw()
      }, 450)
    })
    return () => {
      window.clearTimeout(staleTimer)
      unsub()
    }
  }, [externalAnalyser, liveLocal])

  // Drive equalizer from Test mic's external AnalyserNode (zero extra getUserMedia calls).
  useEffect(() => {
    if (!externalAnalyser) return
    let active = true
    let timer = 0
    const time = new Float32Array(externalAnalyser.fftSize)
    const freq = new Uint8Array(externalAnalyser.frequencyBinCount)
    timer = window.setInterval(() => {
      if (!active || document.hidden) return
      externalAnalyser.getFloatTimeDomainData(time)
      externalAnalyser.getByteFrequencyData(freq)
      let sum = 0
      for (let i = 0; i < time.length; i++) sum += time[i] * time[i]
      const rms = (Math.sqrt(sum / time.length) * volumeRef.current) / 100
      const pct = rmsToPercent(rms)
      const thr = thresholdRef.current
      ingest(pct, thr <= 0 || pct >= thr, freq)
    }, 33)
    return () => {
      active = false
      window.clearInterval(timer)
      stateRef.current.active = false
      stateRef.current.level = 0
      stateRef.current.peakHold = 0
      stateRef.current.bands.fill(0)
      draw()
    }
  }, [externalAnalyser])

  // Silent local live meter (when user clicks "Live meter" without Test mic audio loopback).
  useEffect(() => {
    if (!liveLocal || externalAnalyser) return
    let active = true
    let stream: MediaStream | undefined
    let ctx: AudioContext | undefined
    let timer = 0
    setError('')
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: input ? { exact: input } : undefined,
          echoCancellation: false,
          autoGainControl: false,
          noiseSuppression: false,
          channelCount: 1,
        },
      })
      if (!active) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      ctx = new AudioContext()
      const src = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      analyser.smoothingTimeConstant = 0.65
      src.connect(analyser)
      await ctx.resume()
      if (!active) return
      const time = new Float32Array(analyser.fftSize)
      const freq = new Uint8Array(analyser.frequencyBinCount)
      timer = window.setInterval(() => {
        if (!active || document.hidden) return
        analyser.getFloatTimeDomainData(time)
        analyser.getByteFrequencyData(freq)
        let sum = 0
        for (let i = 0; i < time.length; i++) sum += time[i] * time[i]
        const rms = (Math.sqrt(sum / time.length) * volumeRef.current) / 100
        const pct = rmsToPercent(rms)
        const thr = thresholdRef.current
        ingest(pct, thr <= 0 || pct >= thr, freq)
      }, 33)
    }
    start().catch((e) => {
      if (!active) return
      setError(e instanceof Error ? e.message : 'Could not access microphone for live meter.')
      setLiveLocal(false)
    })
    return () => {
      active = false
      window.clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      void ctx?.close()
      stateRef.current.active = false
      stateRef.current.level = 0
      stateRef.current.peakHold = 0
      stateRef.current.bands.fill(0)
      draw()
    }
  }, [liveLocal, externalAnalyser, input])

  const meterLive = !!externalAnalyser || liveLocal || hasCallSignal

  return (
    <div className="vc-threshold">
      <div className="vc-threshold-head">
        <label htmlFor="vc-mic-threshold">Microphone threshold</label>
        <span ref={statusRef} className="vc-gate-badge" data-gate={threshold <= 0 ? 'off' : 'idle'}>
          {threshold <= 0 ? 'Off' : thresholdToDb(threshold) + ' dB'}
        </span>
        {!externalAnalyser && (
          <button
            type="button"
            className="vc-meter-toggle"
            aria-pressed={liveLocal}
            onClick={() => setLiveLocal((v) => !v)}
            title={liveLocal ? 'Stop live equalizer' : 'Start live mic equalizer without speaker playback'}
          >
            {liveLocal ? <MicOff size={14} /> : <Activity size={14} />}
            {liveLocal ? 'Stop meter' : hasCallSignal ? 'Call live' : 'Live meter'}
          </button>
        )}
      </div>
      <input
        id="vc-mic-threshold"
        className="vc-threshold-slider"
        type="range"
        min="0"
        max="100"
        step="1"
        value={threshold}
        aria-label="Microphone threshold"
        onChange={(e) => onChange(Number(e.currentTarget.value))}
      />
      <div
        className={'vc-eq-wrap' + (meterLive ? ' live' : '')}
        aria-label="Live microphone equalizer"
        role="img"
      >
        <canvas ref={canvasRef} className="vc-eq-canvas" />
      </div>
      <div className="vc-eq-scale" aria-hidden="true">
        {SCALE_TICKS.map((tick) => (
          <span key={tick}>{tick}</span>
        ))}
      </div>
      <p className="vc-help">
        Set the boundary just above your ambient noise floor. Sounds below the line stay muted; set to 0 for
        always open.
      </p>
      {error && (
        <p role="alert" className="vc-error">
          {error}
        </p>
      )}
    </div>
  )
}
