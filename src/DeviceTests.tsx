import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Volume2 } from 'lucide-react'
import { createMonitor, openMonitorInput } from './micMonitor'

type Props = {
  input: string
  output: string
  inputVolume: number
  outputVolume: number
  micThreshold: number
  noiseMode: string
  enhancement: string
  refresh: () => void
  onAnalyser?: (analyser: AnalyserNode | null) => void
}

export function DeviceTests({
  input,
  output,
  inputVolume,
  outputVolume,
  micThreshold,
  noiseMode: selectedNoise,
  enhancement: selectedEnhancement,
  refresh,
  onAnalyser,
}: Props) {
  const [testing, test] = useState<'input' | 'output' | null>(null)
  const [bypass, setBypass] = useState(false)
  const [listening, setListening] = useState(false)
  const [loading, setLoading] = useState(false)
  const noiseMode = listening ? 'off' : selectedNoise
  const enhancement = listening ? selectedEnhancement : 'off'
  const gateThreshold = listening ? 0 : micThreshold
  const [error, setError] = useState('')
  const meter = useRef<HTMLDivElement>(null)
  const monitor = useRef<ReturnType<typeof createMonitor> | undefined>(undefined)
  const analyserCb = useRef(onAnalyser)
  analyserCb.current = onAnalyser
  const system = noiseMode === 'system' && !bypass
  const settings = useRef({
    inputVolume,
    outputVolume,
    bypass,
    noiseMode,
    enhancement,
    micThreshold: gateThreshold,
  })
  settings.current = {
    inputVolume,
    outputVolume,
    bypass,
    noiseMode,
    enhancement,
    micThreshold: gateThreshold,
  }
  useEffect(() => {
    monitor.current?.select(bypass)
  }, [bypass])
  useEffect(() => {
    void monitor.current?.configure({ noiseMode, enhancement, micThreshold: gateThreshold })
  }, [noiseMode, enhancement, gateThreshold])
  useEffect(() => {
    monitor.current?.setVolume(inputVolume, outputVolume)
  }, [inputVolume, outputVolume])
  useEffect(() => {
    const hidden = () => {
      if (document.hidden || document.documentElement.hasAttribute('data-art-paused')) test(null)
    }
    const obs = new MutationObserver(hidden)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-art-paused'] })
    document.addEventListener('visibilitychange', hidden)
    return () => {
      obs.disconnect()
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])

  useEffect(() => {
    if (!testing) return
    let active = true
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let frame = 0
    function fail(e: unknown) {
      if (!active) return
      setError(e instanceof Error ? e.message : 'Device test failed.')
      test(null)
    }
    setError('')
    async function run() {
      if (testing === 'input') {
        setLoading(true)
        stream = await openMonitorInput(input, system)
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        refresh()
        const track = stream.getAudioTracks()[0]
        track.onended = () =>
          fail(new Error('Microphone disconnected. Select an available input and try again.'))
        context = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
        if (output)
          await (context as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(output)
        if (!active) return
        const preview = createMonitor(context, stream, fail, setLoading)
        monitor.current = preview
        const latest = settings.current
        preview.setVolume(latest.inputVolume, latest.outputVolume)
        preview.select(latest.bypass)
        void preview.configure(latest)
        const { analyser, inputAnalyser } = preview
        analyserCb.current?.(inputAnalyser)
        await context.resume()
        if (!active) return
        const data = new Float32Array(analyser.fftSize)
        let lastPaint = 0
        function measure(now: number) {
          if (!active) return
          if (now - lastPaint >= 32) {
            lastPaint = now
            analyser.getFloatTimeDomainData(data)
            let peak = 0
            for (let i = 0; i < data.length; i++) {
              const abs = Math.abs(data[i])
              if (abs > peak) peak = abs
            }
            const level = Math.min(1, Math.sqrt((peak * settings.current.inputVolume) / 100))
            if (meter.current) meter.current.style.transform = 'scaleX(' + level + ')'
          }
          frame = requestAnimationFrame(measure)
        }
        frame = requestAnimationFrame(measure)
      } else {
        context = new AudioContext()
        if (output)
          await (context as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(output)
        if (!active) return
        const tone = context.createOscillator()
        const envelope = context.createGain()
        const now = context.currentTime
        tone.frequency.value = 440
        tone.frequency.setValueAtTime(660, now + 0.22)
        envelope.gain.setValueAtTime(0, now)
        envelope.gain.linearRampToValueAtTime((0.14 * outputVolume) / 100, now + 0.03)
        envelope.gain.linearRampToValueAtTime(0, now + 0.62)
        tone.connect(envelope).connect(context.destination)
        tone.onended = () => {
          if (active) test(null)
        }
        tone.start()
        tone.stop(now + 0.65)
      }
    }
    run().catch(fail)
    return () => {
      active = false
      cancelAnimationFrame(frame)
      analyserCb.current?.(null)
      monitor.current?.close()
      monitor.current = undefined
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
    }
  }, [testing, input, system, output, refresh])

  return (
    <>
      <div className="vc-tests">
        <button
          type="button"
          aria-pressed={testing === 'input'}
          onClick={() => {
            setBypass(false)
            setListening(false)
            test(testing === 'input' ? null : 'input')
          }}
        >
          {testing === 'input' ? (
            <>
              <Square />
              Stop test
            </>
          ) : (
            <>
              <Mic />
              Test mic
            </>
          )}
        </button>
        <div className="vc-meter" aria-label="Microphone test level">
          {testing === 'input' && <div ref={meter} />}
        </div>
        <button type="button" disabled={testing === 'output'} onClick={() => test('output')}>
          <Volume2 />
          {testing === 'output' ? 'Playing…' : 'Test speakers'}
        </button>
      </div>
      {testing === 'input' && (
        <>
          <div className="vc-tests">
            <select
              aria-label="Test path"
              value={listening ? 'playback' : 'mic'}
              onChange={(event) => {
                setListening(event.target.value === 'playback')
                setBypass(false)
              }}
            >
              <option value="mic">Mic · Noise cancellation</option>
              <option value="playback">Playback · Enhancement</option>
            </select>
          </div>
          <div className="vc-tests">
            <button type="button" aria-pressed={bypass} onClick={() => setBypass(true)}>
              Before · Original
            </button>
            <button type="button" aria-pressed={!bypass} onClick={() => setBypass(false)}>
              After · Processed
            </button>
          </div>
          <p className="vc-help" role="status">
            {loading
              ? 'Preparing audio…'
              : listening
                ? 'Preview the listening effect on your voice. Noise cancellation is off.'
                : 'Compare your microphone with and without noise cancellation.'}
          </p>
        </>
      )}
      {error && (
        <p role="alert" className="vc-error">
          {error}
        </p>
      )}
    </>
  )
}
