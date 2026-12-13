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

export async function setMicBitrate(sender: RTCRtpSender, kbps: number) {
  const params = sender.getParameters()
  const maxBitrate = kbps * 1000
  if (!params.encodings.length || params.encodings.every((e) => e.maxBitrate === maxBitrate)) return
  for (const encoding of params.encodings) encoding.maxBitrate = maxBitrate
  await sender.setParameters(params)
}
