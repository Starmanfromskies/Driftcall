import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Volume2 } from 'lucide-react'

type Props = {
  input: string
  output: string
  inputVolume: number
  outputVolume: number
  denoise: boolean
  refresh: () => void
}

export function DeviceTests({ input, output, inputVolume, outputVolume, denoise, refresh }: Props) {
  const [testing, test] = useState<'input' | 'output' | null>(null)
  const [error, setError] = useState('')
  const meter = useRef<HTMLDivElement>(null)
  const gain = useRef(inputVolume)
  gain.current = inputVolume

  useEffect(() => {
    if (!testing) return
    let active = true
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let frame = 0
    setError('')
    async function run() {
      if (testing === 'input') {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: input ? { exact: input } : undefined,
            noiseSuppression: denoise,
            echoCancellation: true,
            autoGainControl: true,
          },
        })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        refresh()
        context = new AudioContext()
        const analyser = context.createAnalyser()
        analyser.fftSize = 1024
        // The meter has no connection to the system speakers or the call.
        context.createMediaStreamSource(stream).connect(analyser)
        const data = new Float32Array(analyser.fftSize)
        function measure() {
          if (!active) return
          analyser.getFloatTimeDomainData(data)
          let peak = 0
          for (const sample of data) peak = Math.max(peak, Math.abs(sample))
          const level = Math.min(1, Math.sqrt((peak * gain.current) / 100))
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
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
    }
  }, [testing, input, denoise, output, refresh])

  return (
    <>
      <div className="vc-tests">
        <button
          type="button"
          aria-pressed={testing === 'input'}
          onClick={() => test(testing === 'input' ? null : 'input')}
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
      {error && (
        <p role="alert" className="vc-error">
          {error}
        </p>
      )}
    </>
  )
}
