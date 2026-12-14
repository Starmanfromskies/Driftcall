// Observe real Web Audio nodes in the local fixture. No live call, camera or microphone.
import { Room, ConnectionState, RoomEvent } from 'livekit-client'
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
