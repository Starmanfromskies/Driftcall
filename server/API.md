# Driftcall v1

Send JSON POST `/api/<action>` with `Authorization: Bearer <token>` after login. Returns JSON, {} by default, or {error:string} for HTTP errors. HTTP 401 means session expired. IDs are positive numbers and timestamps are Unix milliseconds.

```ts
type Look = Partial<Record<'displayName'|'status'|'bio'|'pronouns'|'avatar'|'banner'|'background'|'accent'|'color'|'nameStyle'|'decoration'|'effect',string>>
type User = Look & {id:number, username:string, displayName:string, status:string, vip:boolean, joined?:number, online:boolean, voiceId:number|null, streaming:boolean, muted:boolean, deafened:boolean}
type Role = 'owner'|'admin'|'member'
type Channel = {id:number, name:string, type:'text'|'voice'|'dm', topic?:string, audioBitrate?:number}
type Server = {id:number,name:string,invite:string,channels:Channel[],members:{userId:number,role:Role,look?:Look}[],boosts:number[]}
type Message = {id:number,channelId:number,userId:number,text:string,createdAt:number,editedAt:number|null,pinned:boolean,replyTo:number|null,reactions:{emoji:string,userIds:number[]}[],file:{name:string,size:number}|null}
type State = {me:number,ownerId:number,canShare:boolean,passes:{userId:number,expires:number}[],passUntil?:number,users:User[],servers:Server[],dms:{userId:number,channelId:number}[],friends:number[],incoming:number[],outgoing:number[]}
```

| Action | Body | Result |
|---|---|---|
| register | {username,password,invite} | {token:string} |
| login | {username,password} | {token:string} |
| logout | {} | |
| state | {} | State |
| profile | Look plus optional scope, serverId, reset | Global by default. Set scope to server with a serverId for a member-specific override. reset true removes that override. |
| uploadPicture | {data} | {id} for an image data URL up to 8 MiB decoded. Use the ID in avatar, banner or background. |
| picture | {id} | {data} for an accessible profile picture. |
| vip | {userId,vip} | The original server owner grants or removes permanent VIP. |
| pass | {userId,revoke?} | Permanent VIPs can lend up to three friends a 14-day VIP pass each. |
| boost | {serverId,remove?} | Apply or remove one of two boosts. Server.boosts lists one user ID per boost. |
| createServer | {name} | {serverId} |
| join | {invite} | {serverId} |
| createChannel | {serverId,name,type} | {channelId} |
| editChannel | {channelId,name,topic,audioBitrate?} | Existing server owner or admin. Topic up to 240 characters. Voice bitrate in kbps (32, 48, 64, 96 or 128, plus 192 and 256 with one and two boosts). Broadcasts a state refresh. |
| role | {serverId,userId,role} | owner changes admin or member |
| kick | {serverId,userId} | admin can kick members, owner can kick admins. Rotates the invite |
| friend | {username} | sends or accepts request |
| unfriend | {userId} | declines, cancels or removes |
| dm | {userId} | {channelId} for friend or shared server member |
| messages | {channelId,before?,after?,search?,pinned?} | {messages:Message[]} 100 ascending, before or after an exclusive message ID. Returns newest by default, oldest matching when after is given |
| send | {channelId,text,replyTo?,file?:{name,data}} | {message:Message} data raw base64, max 8 MiB decoded |
| file | {messageId} | {name,data} raw base64 |
| upload | Binary body | Stream files over 8 MiB up to 1,000,000,000 bytes. Use Content-Length and X-Drift-Meta containing base64 UTF-8 JSON {channelId,name,text,replyTo?}. Returns {message}. |
| download | {messageId} | Binary stream of a large attachment. Requires current channel access. |
| edit | {messageId,text} | |
| delete | {messageId} | own messages or an administrator in that server |
| pin | {messageId} | toggle by any participant |
| react | {messageId,emoji} | Toggle up to 32 UTF-16 code units. An exclamation mark prefix selects a super reaction. |
| voice | {channelId} | {token:string} LiveKit, use same wss host root, identity = String(user.id) |

Username 2–32 ASCII letters/digits or dot, dash, underscore. Password 8–256 characters. Text and search max 4000 characters. File-only messages may use an empty text string. Names max 48, status 100. Invite codes are reusable and allow registration into the named server. First registration with INVITE owns The Hangout. Subsequent startups load its current invite from SQLite. New servers have #general and Lounge. The state includes all users known to you (friends, requests, DMs and shared server members).

WebSocket /ws sends JSON strings. Authenticate by sending {type:"auth",token} first. Server responds {type:"ready"}, then {type:"state"} to refetch state, {type:"messages",channelId,userId,messageId,action} to refetch messages on send / edit / delete / pin / react, or {type:"typing",channelId,userId}. Typing is echoed to the sender. Reconnect and refetch after a disconnect. 4001 means invalid auth.

Client sends {type:"typing",channelId} per typing burst or {type:"voice",channelId:number|null,muted:boolean,streaming:boolean,deafened:boolean} on voice connection, change, reconnect and departure (null).
