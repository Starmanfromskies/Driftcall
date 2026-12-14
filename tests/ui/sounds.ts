// Observe real Web Audio nodes in the local fixture. No live call, camera or microphone.
import { LocalAudioTrack, RemoteAudioTrack, Room, ConnectionState, RoomEvent } from 'livekit-client'
import { setInputVolume } from '../../src/microphone'
import { enhance } from '../../src/enhance'
const harness = (window as any).__harness
const starts: AudioBufferSourceNode[] = (harness.starts = [])
harness.ended = 0
const start = AudioBufferSourceNode.prototype.start
AudioBufferSourceNode.prototype.start = function (...args) {
  starts.push(this)
  if (this.loop)
    this.addEventListener('ended', () => {
      harness.ended++
    })
  return start.apply(this, args)
}
async function connect(this: Room) {
  const room = this
  harness.answer = () => {
    const peer = {
      identity: '2',
      sid: 'peer',
      isScreenShareEnabled: false,
      audioTrackPublications: new Map(),
      getTrackPublication: () => undefined,
    }
    room.remoteParticipants.set(peer.identity, peer as any)
    room.emit(RoomEvent.ActiveSpeakersChanged, [])
    harness.stream = (enabled: boolean) => {
      peer.isScreenShareEnabled = enabled
      room.emit(RoomEvent.ActiveSpeakersChanged, [])
    }
  }
  room.emit(RoomEvent.ConnectionStateChanged, ConnectionState.Connected)
}
// LiveKit defines connect on each instance. Replace it before the UI starts that instance.
const listen = Room.prototype.on
Room.prototype.on = function (event, listener) {
  if (event === RoomEvent.ConnectionStateChanged) this.connect = connect
  return listen.call(this, event, listener)
}

harness.audioGraph = async () => {
  const context = new AudioContext({ sampleRate: 48000 })
  const sink = context.createMediaStreamDestination()
  const input = new LocalAudioTrack(sink.stream.getAudioTracks()[0], undefined, true, context)
  const levels = []
  try {
    for (const noiseMode of ['rnnoise', 'gtcrn', 'off']) {
      await setInputVolume(input, 100, { noiseMode, enhancement: 'studio' })
      levels.push(input.getProcessor()?.processedTrack?.readyState)
    }
    const silent = context.createMediaStreamDestination()
    const remote = new RemoteAudioTrack(
      silent.stream.getAudioTracks()[0],
      'fixture',
      {} as RTCRtpReceiver,
      context,
    )
    const el = document.createElement('audio')
    remote.setWebAudioPlugins(enhance(context, 'clarity'))
    remote.attach(el)
    remote.setVolume(2)
    levels.push(remote.getVolume(), el.muted)
    remote.detach(el)
    remote.stop()
    return levels
  } finally {
    input.stop()
    await context.close()
  }
}
