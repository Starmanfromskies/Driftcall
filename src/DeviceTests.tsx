import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Volume2 } from 'lucide-react'

type Props = {
  input: string
  output: string
  inputVolume: number
  outputVolume: number
  noiseMode: string
  enhancement: string
  refresh: () => void
}

export function DeviceTests({
  input,
  output,
  inputVolume,
  outputVolume,
  noiseMode,
  enhancement,
  refresh,
}: Props) {
  const [testing, test] = useState<'input' | 'output' | null>(null)
  const [bypass, setBypass] = useState(false)
  const [error, setError] = useState('')
  const meter = useRef<HTMLDivElement>(null)
  const comparison = useRef<((before: boolean) => void) | undefined>(undefined)
  const levels = useRef({ inputVolume, outputVolume, bypass })
  levels.current = { inputVolume, outputVolume, bypass }
  useEffect(() => {
    comparison.current?.(bypass)
  }, [bypass])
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
  const gain = useRef<GainNode | undefined>(undefined)
  useEffect(() => {
    const n = gain.current
    if (n) n.gain.setTargetAtTime(((inputVolume / 100) * outputVolume) / 100, n.context.currentTime, 0.015)
  }, [inputVolume, outputVolume])

  useEffect(() => {
    if (!testing) return
    let active = true
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let frame = 0
    let graph: { close(): void } | undefined
    setError('')
    async function run() {
      if (testing === 'input') {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: input ? { exact: input } : undefined,
            noiseSuppression: !bypass && noiseMode === 'system',
            echoCancellation: true,
            autoGainControl: true,
          },
        })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        refresh()
        context = new AudioContext({ sampleRate: 48000 })
        const analyser = context.createAnalyser()
        analyser.fftSize = 1024
        if (output)
          await (context as AudioContext & { setSinkId: (id: string) => Promise<void> }).setSinkId(output)
        if (!active) return
        const src = context.createMediaStreamSource(stream)
        const engine = await import('./audioEngine')
        if (!active) return
        const chain = await engine.voiceChain(context, src, { noiseMode, enhancement })
        if (!active) {
          chain.close()
          return
        }
        graph = chain
        const monitor = context.createGain()
        gain.current = monitor
        monitor.gain.value = (levels.current.inputVolume * levels.current.outputVolume) / 10000
        const original = context.createGain(),
          processed = context.createGain()
        src.connect(original).connect(analyser)
        chain.output.connect(processed).connect(analyser)
        const track = stream.getAudioTracks()[0]
        const select = (before: boolean) => {
          // The system filter is a capture constraint. Neural and tone filters run in parallel with dry audio.
          if (noiseMode === 'system')
            void track
              .applyConstraints({ noiseSuppression: !before, autoGainControl: true, echoCancellation: true })
              .catch(() => {
                if (active) setError('Could not switch system noise cancellation.')
              })
          const now = monitor.context.currentTime
          original.gain.setTargetAtTime(before ? 1 : 0, now, 0.008)
          processed.gain.setTargetAtTime(before ? 0 : 1, now, 0.008)
        }
        original.gain.value = levels.current.bypass ? 1 : 0
        processed.gain.value = levels.current.bypass ? 0 : 1
        comparison.current = select
        select(levels.current.bypass)
        analyser.connect(monitor).connect(context.destination)
        await context.resume()
        const data = new Float32Array(analyser.fftSize)
        function measure() {
          if (!active) return
          analyser.getFloatTimeDomainData(data)
          let peak = 0
          for (const sample of data) peak = Math.max(peak, Math.abs(sample))
          const level = Math.min(1, Math.sqrt((peak * levels.current.inputVolume) / 100))
          if (meter.current) meter.current.style.transform = 'scaleX(' + level + ')'
          frame = requestAnimationFrame(measure)
        }
        measure()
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
    run().catch((e) => {
      if (active) {
        setError(e instanceof Error ? e.message : 'Device test failed.')
        test(null)
      }
    })
    return () => {
      active = false
      cancelAnimationFrame(frame)
      comparison.current = undefined
      gain.current = undefined
      graph?.close()
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
    }
  }, [testing, input, noiseMode, enhancement, output, refresh])

  return (
    <>
      <div className="vc-tests">
        <button
          type="button"
          aria-pressed={testing === 'input'}
          onClick={() => {
            setBypass(false)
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
        <div className="vc-tests">
          <button type="button" aria-pressed={bypass} onClick={() => setBypass(true)}>
            Before · Original
          </button>
          <button type="button" aria-pressed={!bypass} onClick={() => setBypass(false)}>
            After · Processed
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="vc-error">
          {error}
        </p>
      )}
    </>
  )
}
