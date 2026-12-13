# Driftcall v1

Send JSON POST `/api/<action>` with `Authorization: Bearer <token>` after login. Returns JSON, {} by default, or {error:string} for HTTP errors. HTTP 401 means session expired. IDs are positive numbers and timestamps are Unix milliseconds.

```ts
type User = {id:number, username:string, displayName:string, status:string, online:boolean, voiceId:number|null, streaming:boolean, muted:boolean, deafened:boolean}
type Role = 'owner'|'admin'|'member'
type Channel = {id:number, name:string, type:'text'|'voice'|'dm', topic?:string, audioBitrate?:number}
type Server = {id:number,name:string,invite:string,channels:Channel[],members:{userId:number,role:Role}[]}
type Message = {id:number,channelId:number,userId:number,text:string,createdAt:number,editedAt:number|null,pinned:boolean,replyTo:number|null,reactions:{emoji:string,userIds:number[]}[],file:{name:string,size:number}|null}
type State = {me:number,users:User[],servers:Server[],dms:{userId:number,channelId:number}[],friends:number[],incoming:number[],outgoing:number[]}
```

| Action | Body | Result |
|---|---|---|
| register | {username,password,invite} | {token:string} |
| login | {username,password} | {token:string} |
| logout | {} | |
| state | {} | State |
| profile | {displayName,status} | |
| createServer | {name} | {serverId} |
| join | {invite} | {serverId} |
| createChannel | {serverId,name,type} | {channelId} |
| editChannel | {channelId,name,topic,audioBitrate?} | Existing server owner or admin. Topic up to 240 characters. Voice bitrate in kbps (32, 48, 64, 96 or 128). Broadcasts a state refresh. |
| role | {serverId,userId,role} | owner changes admin or member |
| kick | {serverId,userId} | admin can kick members, owner can kick admins. Rotates the invite |
| friend | {username} | sends or accepts request |
| unfriend | {userId} | declines, cancels or removes |
| dm | {userId} | {channelId} for friend or shared server member |
| messages | {channelId,before?,after?,search?,pinned?} | {messages:Message[]} 100 ascending, before or after an exclusive message ID. Returns newest by default, oldest matching when after is given |
| send | {channelId,text,replyTo?,file?:{name,data}} | {message:Message} data raw base64, max 8 MiB decoded |
| file | {messageId} | {name,data} raw base64 |
| edit | {messageId,text} | |
| delete | {messageId} | own messages or an administrator in that server |
| pin | {messageId} | toggle by any participant |
| react | {messageId,emoji} | toggle. Up to 16 UTF-16 code units |
| voice | {channelId} | {token:string} LiveKit, use same wss host root, identity = String(user.id) |

Username 2–32 ASCII letters/digits or dot, dash, underscore. Password 8–256 characters. Text and search max 4000 characters. File-only messages may use an empty text string. Names max 48, status 100. Invite codes are reusable and allow registration into the named server. First registration with INVITE owns The Hangout. Subsequent startups load its current invite from SQLite. New servers have #general and Lounge. The state includes all users known to you (friends, requests, DMs and shared server members).

WebSocket /ws sends JSON strings. Authenticate by sending {type:"auth",token} first. Server responds {type:"ready"}, then {type:"state"} to refetch state, {type:"messages",channelId,userId,messageId,action} to refetch messages on send / edit / delete / pin / react, or {type:"typing",channelId,userId}. Typing is echoed to the sender. Reconnect and refetch after a disconnect. 4001 means invalid auth.

Client sends {type:"typing",channelId} per typing burst or {type:"voice",channelId:number|null,muted:boolean,streaming:boolean,deafened:boolean} on voice connection, change, reconnect and departure (null).
