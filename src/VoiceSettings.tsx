import { useCallback, useEffect, useRef, useState } from 'react'
import { MonitorUp, RotateCcw, X } from 'lucide-react'
import { DeviceTests } from './DeviceTests'
import { MicThreshold } from './MicThreshold'
import { pictureBackground } from './cameraBackground'
import { keyName, talkKey, subscribePreferences, type Preferences } from './preferences'

const formFields = [
  'input',
  'output',
  'inputVolume',
  'outputVolume',
  'micThreshold',
  'camera',
  'background',
  'denoise',
  'noiseMode',
  'enhancement',
  'pushToTalk',
] as const
const sameForm = (a: Preferences, b: Preferences) => formFields.every((key) => a[key] === b[key])
const customImage = (background: string) => (background.startsWith('data:') ? background : '')
function saveError(e: unknown) {
  return e instanceof DOMException && e.name === 'QuotaExceededError'
    ? 'Lucid could not save your preferences. Free up disk space and try again.'
    : e instanceof Error
      ? e.message
      : String(e)
}

// Exported for the settings page. `embedded` renders it as a page section instead of a call panel:
// Apply saves without closing and Revert restores the saved values.
export function VoiceSettingsForm({
  values,
  close,
  apply,
  embedded = false,
}: {
  values: Preferences
  close: () => void
  apply: (prefs: Preferences) => Promise<void>
  embedded?: boolean
}) {
  const [prefs, setPrefs] = useState(values)
  const [saved, setSaved] = useState(values)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [custom, setCustom] = useState(customImage(values.background))
  const imagePicker = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [testAnalyser, setTestAnalyser] = useState<AnalyserNode | null>(null)
  const revision = useRef(0)
  const image = customImage(prefs.background) || custom
  const dirty = !sameForm(prefs, saved)
  const load = useCallback(async () => {
    const request = ++revision.current
    try {
      const available = await navigator.mediaDevices.enumerateDevices()
      if (request === revision.current) setDevices(available)
    } catch (e) {
      if (request === revision.current) setError(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => {
      revision.current++
      navigator.mediaDevices.removeEventListener('devicechange', load)
    }
  }, [load])
  // A page stays open while a call or the Keybinds section saves changes. Follow them,
  // except for fields edited here and not yet applied.
  useEffect(() => {
    let before = values
    return subscribePreferences((next) => {
      const previous = before
      before = next
      setSaved(next)
      setPrefs((draft) => {
        const merged = { ...next }
        for (const key of formFields) {
          if (draft[key] !== previous[key]) Object.assign(merged, { [key]: draft[key] })
        }
        return merged
      })
      if (customImage(next.background)) setCustom(next.background)
    })
    // `values` only seeds the form.
  }, [])
  async function submit() {
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (prefs.output && prefs.output !== saved.output) await new Audio().setSinkId(prefs.output)
      await apply(prefs)
      if (embedded) {
        setSaved(prefs)
        setNotice('Changes saved.')
        setPending(false)
      }
    } catch (e) {
      setError(saveError(e))
      setPending(false)
    }
  }
  function revert() {
    setPrefs(saved)
    setCustom(customImage(saved.background))
    setError('')
    setNotice('')
  }
  const menu = (key: 'input' | 'output' | 'camera', kind: MediaDeviceKind, name: string) => (
    <label>
      {name}
      <select
        aria-label={name}
        value={prefs[key]}
        onChange={(e) => setPrefs({ ...prefs, [key]: e.target.value })}
      >
        <option value="">System default</option>
        {prefs[key] && !devices.some((d) => d.deviceId === prefs[key] && d.kind === kind) && (
          <option value={prefs[key]} disabled>
            Saved device unavailable
          </option>
        )}
        {devices
          .filter((d) => d.deviceId && d.kind === kind && d.deviceId !== 'default')
          .map((d, i) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || name + ' ' + (i + 1)}
            </option>
          ))}
      </select>
    </label>
  )
  const level = (key: 'inputVolume' | 'outputVolume', label: string) => (
    <label className="vc-level">
      {label}
      <span>{prefs[key]}%</span>
      <input
        type="range"
        min="0"
        max={key === 'inputVolume' ? 150 : 100}
        value={prefs[key]}
        aria-label={label}
        onChange={(e) => setPrefs({ ...prefs, [key]: Number(e.currentTarget.value) })}
      />
    </label>
  )
  const audio = (
    <>
      <div className="vc-device-grid">
        {menu('input', 'audioinput', 'Microphone')}
        {menu('output', 'audiooutput', 'Speakers')}
        {level('inputVolume', 'Input volume')}
        {level('outputVolume', 'Output volume')}
      </div>
      <MicThreshold
        threshold={prefs.micThreshold}
        onChange={(micThreshold) => setPrefs({ ...prefs, micThreshold })}
        input={prefs.input}
        inputVolume={prefs.inputVolume}
        externalAnalyser={testAnalyser}
      />
      <div className="vc-device-grid">
        <label>
          Noise cancellation
          <select
            value={prefs.noiseMode}
            onChange={(e) =>
              setPrefs({ ...prefs, noiseMode: e.target.value, denoise: e.target.value !== 'off' })
            }
          >
            <option value="off">Off · Original</option>
            <option value="system">System · Low CPU</option>
            <option value="rnnoise">RNNoise · Balanced</option>
            <option value="gtcrn">GTCRN · Neural isolation</option>
            <option value="dfn3">DeepFilterNet 3 · Full band</option>
          </select>
        </label>
        <label>
          Listening enhancement
          <select
            value={prefs.enhancement}
            onChange={(e) => setPrefs({ ...prefs, enhancement: e.target.value })}
          >
            <option value="off">Off · Original</option>
            <option value="clarity">Clarity · Speech EQ</option>
            <option value="studio">Studio · 4× oversampling</option>
          </select>
        </label>
      </div>
      <p className="vc-help">
        Noise cancellation filters your mic. Listening enhancement only affects other voices on this device.
      </p>
      <p className="vc-help">
        Use headphones at low volume. The local test turns off echo cancellation and automatic gain.
      </p>
      <DeviceTests
        input={prefs.input}
        output={prefs.output}
        noiseMode={prefs.noiseMode}
        enhancement={prefs.enhancement}
        inputVolume={prefs.inputVolume}
        outputVolume={prefs.outputVolume}
        micThreshold={prefs.micThreshold}
        refresh={load}
        onAnalyser={setTestAnalyser}
      />
    </>
  )
  const video = (
    <div className="vc-device-grid">
      {menu('camera', 'videoinput', 'Camera')}
      <label>
        Camera background
        <div className="vc-camera-options">
          <select
            aria-label="Camera background"
            value={prefs.background ? (prefs.background === 'blur' ? 'blur' : 'picture') : ''}
            onChange={(e) => {
              if (e.target.value === 'picture' && !image) imagePicker.current?.click()
              else setPrefs({ ...prefs, background: e.target.value === 'picture' ? image : e.target.value })
            }}
          >
            <option value="">None</option>
            <option value="blur">Blur</option>
            <option value="picture">{image ? 'My image' : 'Choose image…'}</option>
          </select>
          <button
            title="Choose background image"
            type="button"
            disabled={pending}
            onClick={() => imagePicker.current?.click()}
          >
            {image ? <img alt="Custom background" src={image} /> : <MonitorUp />}
          </button>
        </div>
      </label>
    </div>
  )
  const picker = (
    <input
      hidden
      ref={imagePicker}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      onChange={async (e) => {
        const file = e.target.files?.[0]
        if (!file) return
        e.target.value = ''
        setPending(true)
        setError('')
        try {
          const picture = await pictureBackground(file)
          setCustom(picture)
          setPrefs((old) => ({ ...old, background: picture }))
        } catch {
          setError('Could not read the selected background image.')
        } finally {
          setPending(false)
        }
      }}
    />
  )
  const talk = (
    <>
      <label className="vc-check">
        <input
          type="checkbox"
          checked={prefs.pushToTalk}
          onChange={(e) => setPrefs({ ...prefs, pushToTalk: e.target.checked })}
        />
        Push to talk
      </label>
      <p className="vc-help">
        Hold {keyName(talkKey(prefs))} to speak while Lucid has focus.
        {embedded && ' Change the key in Keybinds.'}
      </p>
    </>
  )
  const errorLine = error && <p className="vc-error">{error}</p>
  if (embedded)
    return (
      <section className="vc-call vc-embedded" aria-label="Voice and video settings">
        <div className="vc-panel vc-settings vc-page">
          <div className="vc-group">
            <h3>Microphone and speakers</h3>
            {audio}
          </div>
          <div className="vc-group">
            <h3>Camera</h3>
            {video}
          </div>
          <div className="vc-group">
            <h3>Speaking</h3>
            {talk}
          </div>
          {picker}
          {errorLine}
          <div className="vc-page-actions">
            <span className="vc-help" role="status">
              {dirty ? 'You have unsaved changes.' : notice}
            </span>
            <button type="button" disabled={pending || !dirty} onClick={revert}>
              <RotateCcw />
              Revert
            </button>
            <button type="button" className="vc-primary" disabled={pending || !dirty} onClick={submit}>
              {pending ? 'Applying…' : 'Apply changes'}
            </button>
          </div>
        </div>
      </section>
    )
  return (
    <div
      className="vc-shade"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) close()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Voice and video settings"
        className="vc-panel vc-settings"
      >
        <div className="vc-line">
          <h2>Voice &amp; video</h2>
          <button disabled={pending} title="Close" onClick={close}>
            <X />
          </button>
        </div>
        {audio}
        {video}
        {picker}
        {talk}
        {errorLine}
        <button className="vc-primary" disabled={pending} onClick={submit}>
          {pending ? 'Applying…' : 'Apply changes'}
        </button>
      </div>
    </div>
  )
}
