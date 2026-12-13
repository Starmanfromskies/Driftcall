import type { Room } from 'livekit-client'

// Use the ICE path selected for this voice session, including calls with no published mic.
export function selectedPing(stats: RTCStatsReport | undefined): number | null {
  if (!stats) return null
  for (const transport of stats.values()) {
    if (transport.type !== 'transport' || !transport.selectedCandidatePairId) continue
    const pair = stats.get(transport.selectedCandidatePairId)
    if (pair?.type !== 'candidate-pair' || pair.state !== 'succeeded') continue
    const seconds = pair.currentRoundTripTime
    if (Number.isFinite(seconds) && seconds >= 0) return Math.round(seconds * 1000)
  }
  return null
}

export async function voicePing(room: Room): Promise<number | null> {
  const manager = room.engine.pcManager
  for (const transport of [manager?.publisher, manager?.subscriber]) {
    if (transport?.getConnectionState() !== 'connected') continue
    const ms = selectedPing(await transport.getStats()?.catch(() => undefined))
    if (ms !== null) return ms
  }
  return null
}
