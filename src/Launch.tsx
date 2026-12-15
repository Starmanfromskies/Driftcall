import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Minus, X } from 'lucide-react'
import { Clearwave } from './Clearwave'
import { applyInterfaceScale } from './scale'
import { shufflePhrases } from './launchPhrases'
import './launch.css'

const Ready = createContext<(() => void) | undefined>(undefined)
const holdMs = 5000
type Phase = 'loading' | 'ready' | 'expanding' | 'revealing' | 'done'

// Signal only after the actual first screen has committed, including a usable retry screen.
export function useLaunchReady(ready: boolean) {
  const finish = useContext(Ready)
  useEffect(() => {
    if (ready) finish?.()
  }, [ready, finish])
}

function Splash({ phase }: { phase: Exclude<Phase, 'done'> }) {
  const [lines] = useState(shufflePhrases)
  const [index, setIndex] = useState(0)
  const expanding = phase === 'expanding' || phase === 'revealing'
  useEffect(() => {
    if (expanding) return
    const timer = window.setInterval(() => setIndex((n) => (n + 1) % lines.length), 1700)
    return () => clearInterval(timer)
  }, [expanding, lines])
  useLayoutEffect(() => {
    const root = document.getElementById('root')!
    root.inert = true
    return () => {
      root.inert = false
    }
  }, [])
  return createPortal(
    <div className="launch" data-phase={phase}>
      <div className="launch-tools">
        <button aria-label="Minimize" onClick={() => window.drift.chrome('min')}>
          <Minus size={15} />
        </button>
        <button aria-label="Close" onClick={() => window.drift.chrome('close')}>
          <X size={15} />
        </button>
      </div>
      <div className="launch-center" role="status" aria-label="Opening Lucid">
        <div className="launch-mark" aria-hidden="true">
          <Clearwave size={80} speaking />
        </div>
        <div className="launch-word">
          <strong>lucid</strong>
          <span className="launch-beta">BETA</span>
        </div>
        <div className="launch-phrase">
          <span key={index}>{lines[index]}</span>
        </div>
        <div className="launch-progress" aria-hidden="true">
          <i />
        </div>
      </div>
    </div>,
    document.body,
  )
}

export function Launch({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>(window.drift.expand ? 'loading' : 'done')
  const ready = useCallback(() => {
    window.drift.signalReady?.()
    setPhase((old) => (old === 'loading' ? 'ready' : old))
  }, [])
  useLayoutEffect(() => {
    if (!window.drift.waitForScreen) return
    document.body.style.background = 'transparent'
    document.body.classList.add('intro-layer')
    void window.drift.waitForScreen().then(ready)
  }, [ready])
  useEffect(() => {
    if (phase === 'ready') {
      const timer = window.setTimeout(() => setPhase('expanding'), holdMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'expanding') {
      const reveal = () => setPhase('revealing')
      void window.drift.expand!().then(reveal, reveal)
    }
    if (phase === 'done') applyInterfaceScale()
    if (phase === 'revealing') {
      const timer = window.setTimeout(() => setPhase('done'), 250)
      return () => clearTimeout(timer)
    }
  }, [phase])
  return (
    <Ready.Provider value={phase === 'loading' || window.drift.signalReady ? ready : undefined}>
      {children}
      {phase !== 'done' && <Splash phase={phase} />}
    </Ready.Provider>
  )
}
