export type User = {
  id: number
  username: string
  displayName: string
  status: string
  online: boolean
  voiceId: number | null
  streaming: boolean
  muted: boolean
  deafened: boolean
}
export type Role = 'owner' | 'admin' | 'member'
export type Channel = {
  id: number
  name: string
  type: 'text' | 'voice' | 'dm'
  topic?: string
  audioBitrate?: number
}
export type Server = {
  id: number
  name: string
  invite: string
  channels: Channel[]
  members: { userId: number; role: Role }[]
}
export type State = {
  me: number
  users: User[]
  servers: Server[]
  dms: { userId: number; channelId: number }[]
  friends: number[]
  incoming: number[]
  outgoing: number[]
}
export type Status = { muted: boolean; deafened: boolean; sharing: boolean; connected: boolean }
export type Panel =
  | 'new'
  | 'join'
  | 'invite'
  | 'createChannel'
  | 'editChannel'
  | 'profile'
  | 'friend'
  | 'user'
  | 'kick'
  | 'logout'
