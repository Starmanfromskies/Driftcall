import type { AudioProcessorOptions, LocalAudioTrack } from 'livekit-client'

// LiveKit owns the capture track and AudioContext, including re-acquisition
// after changing inputs. Only the gain graph and its output belong to us.
class InputGain {
  readonly name = 'Driftcall input volume'
  processedTrack?: MediaStreamTrack
  private source?: MediaStreamAudioSourceNode
  private node?: GainNode
  private level = 1

  setVolume(percent: number) {
    this.level = percent / 100
    if (this.node) this.node.gain.setTargetAtTime(this.level, this.node.context.currentTime, 0.01)
  }

  async init({ audioContext, track }: AudioProcessorOptions) {
    this.source = audioContext.createMediaStreamSource(new MediaStream([track]))
    this.node = audioContext.createGain()
    this.node.gain.value = this.level
    const output = audioContext.createMediaStreamDestination()
    output.channelCount = 1
    this.source.connect(this.node).connect(output)
    this.processedTrack = output.stream.getAudioTracks()[0]
  }

  async restart(options: AudioProcessorOptions) {
    await this.destroy()
    await this.init(options)
  }

  async destroy() {
    this.source?.disconnect()
    this.node?.disconnect()
    this.processedTrack?.stop()
  }
}

export async function setInputVolume(track: LocalAudioTrack, percent: number) {
  const current = track.getProcessor()
  if (current instanceof InputGain) current.setVolume(percent)
  else if (percent !== 100) {
    const gain = new InputGain()
    gain.setVolume(percent)
    await track.setProcessor(gain)
  }
}

const keyNames: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  IntlBackslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Escape: 'Esc',
  ContextMenu: 'Menu',
  ArrowUp: 'Up Arrow',
  ArrowDown: 'Down Arrow',
  ArrowLeft: 'Left Arrow',
  ArrowRight: 'Right Arrow',
  NumpadAdd: 'Numpad +',
  NumpadSubtract: 'Numpad -',
  NumpadMultiply: 'Numpad *',
  NumpadDivide: 'Numpad /',
  NumpadDecimal: 'Numpad .',
  NumpadEqual: 'Numpad =',
  NumpadComma: 'Numpad ,',
}
const modifiers: Record<string, string> = { Control: 'Ctrl', Shift: 'Shift', Alt: 'Alt', Meta: 'Windows' }

// Readable name for a push-to-talk key saved as a KeyboardEvent.code, for example
// 'ControlRight' is 'Right Ctrl' and 'KeyV' is 'V'.
export function keyName(code: string) {
  if (keyNames[code]) return keyNames[code]
  const side = /^(Control|Shift|Alt|Meta|OS)(Left|Right)$/.exec(code)
  if (side) return side[2] + ' ' + (modifiers[side[1]] ?? 'Windows')
  const single = /^(?:Key|Digit)(\w)$/.exec(code)
  if (single) return single[1]
  if (/^Numpad./.test(code)) return 'Numpad ' + code.slice(6)
  return code.replace(/([a-z])([A-Z0-9])/g, '$1 $2')
}

export async function setMicBitrate(sender: RTCRtpSender, kbps: number) {
  const params = sender.getParameters()
  const maxBitrate = kbps * 1000
  if (!params.encodings.length || params.encodings.every((e) => e.maxBitrate === maxBitrate)) return
  for (const encoding of params.encodings) encoding.maxBitrate = maxBitrate
  await sender.setParameters(params)
}
