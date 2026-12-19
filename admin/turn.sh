# Called with an owned, private staging directory. Never share LiveKit credentials with the TURN service.
stage_turn(){
  local envfile=$1 runtime=$2
  "$runtime" - "$envfile" "$turn" "$ip" "$core" >turn.env <<'JS'
const [env,port,ip,core]=process.argv.slice(2)
const key=/^LK_SECRET=([a-f0-9]{64})$/m.exec(require('node:fs').readFileSync(env,'utf8'))[1]
if(!require('node:net').isIPv4(ip)||!require('node:net').isIPv4(core)||!/^([12]\d{4})$/.test(port)|| +port<18000)throw Error('Invalid relay settings')
console.log('TURN_KEY='+require('node:crypto').createHmac('sha256',key).update('lucid-turn-v1').digest('hex'))
console.log('TURN_PORT='+port+'\nTURN_IP='+ip+'\nCORE='+core)
JS
  cat >lucid-turn.service <<EOF
[Unit]
Description=Lucid restricted media relay
After=network-online.target
StartLimitIntervalSec=0
[Service]
DynamicUser=yes
EnvironmentFile=$base/turn.env
ExecStart=$base/lucid-turn
IPAccounting=yes
Restart=always
RestartSec=5
LimitNOFILE=16384
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
NoNewPrivileges=true
CapabilityBoundingSet=
[Install]
WantedBy=multi-user.target
EOF
  echo "LUCID_TURN $turn" >&2
}
