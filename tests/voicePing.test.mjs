import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectedPing, voicePing } from '../src/voicePing.ts'

function stats(seconds, state = 'succeeded') {
  return new Map([
    ['other', { type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.8 }],
    ['active', { type: 'candidate-pair', state, currentRoundTripTime: seconds }],
    ['transport', { type: 'transport', selectedCandidatePairId: 'active' }],
  ])
}

test('uses the selected path, converts seconds to ms and accepts a measured zero', () => {
  assert.equal(selectedPing(stats(0.0478)), 48)
  assert.equal(selectedPing(stats(0)), 0)
})

test('missing, failed or invalid readings never display as a valid ping', () => {
  for (const n of [undefined, null, NaN, Infinity, -1]) assert.equal(selectedPing(stats(n)), null)
  assert.equal(selectedPing(stats(0.3, 'failed')), null)
  const report = stats(0.2)
  report.delete('transport')
  assert.equal(selectedPing(report), null)
})

test('a listener can use the subscribed connection and disconnects clear the reading', async () => {
  const publisher = { getConnectionState: () => 'connected', getStats: async () => stats(0.014) }
  const subscriber = { getConnectionState: () => 'connected', getStats: async () => stats(0.035) }
  const room = { engine: { pcManager: { publisher, subscriber } } }
  assert.equal(await voicePing(room), 14)
  publisher.getStats = async () => {
    throw Error('Transport closed')
  }
  assert.equal(await voicePing(room), 35)
  publisher.getConnectionState = () => 'disconnected'
  subscriber.getConnectionState = () => 'disconnected'
  assert.equal(await voicePing(room), null)
})
