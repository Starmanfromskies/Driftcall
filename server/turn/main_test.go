package main

import (
	"github.com/pion/stun/v4"
	"github.com/pion/turn/v5"
	"net"
	"strconv"
	"testing"
	"time"
)

func TestCoreMedia(t *testing.T) {
	key := mac([]byte("test"), "lucid-turn-v1")
	user := strconv.FormatInt(time.Now().Unix()+120, 10) + ":1:2:nonce"
	if _, _, ok := auth(key)(&turn.RequestAttributes{Method: stun.MethodAllocate, Username: "1:1:2:nonce", Realm: realm}); ok {
		t.Fatal("expired credential accepted")
	}
	listen := func() net.PacketConn {
		c, e := net.ListenPacket("udp4", "127.0.0.1:0")
		if e != nil {
			t.Fatal(e)
		}
		t.Cleanup(func() { c.Close() })
		return c
	}
	udp, core, other := listen(), listen(), listen()
	tcp, err := net.Listen("tcp4", udp.LocalAddr().String())
	if err != nil {
		t.Fatal(err)
	}
	server, err := serve(udp, tcp, net.IPv4(127, 0, 0, 1), core.LocalAddr().(*net.UDPAddr), key)
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	for _, transport := range []string{"udp", "tcp"} {
		t.Run(transport, func(t *testing.T) {
			addr := udp.LocalAddr().String()
			c := listen()
			if transport == "tcp" {
				s, e := net.Dial("tcp4", addr)
				if e != nil {
					t.Fatal(e)
				}
				defer s.Close()
				c = turn.NewSTUNConn(s)
			}
			client, e := turn.NewClient(&turn.ClientConfig{TURNServerAddr: addr, Username: user, Password: password(key, user), Conn: c})
			if e != nil {
				t.Fatal(e)
			}
			defer client.Close()
			if e = client.Listen(); e != nil {
				t.Fatal(e)
			}
			relay, e := client.Allocate()
			if e != nil {
				t.Fatal(e)
			}
			defer relay.Close()
			for _, pc := range []net.PacketConn{core, relay} {
				pc.SetReadDeadline(time.Now().Add(4 * time.Second))
			}
			b := make([]byte, 128)
			if _, e = relay.WriteTo([]byte("publish"), core.LocalAddr()); e != nil {
				t.Fatal(e)
			}
			n, src, e := core.ReadFrom(b)
			if e != nil || string(b[:n]) != "publish" {
				t.Fatal(e)
			}
			if _, e = core.WriteTo([]byte("subscribe"), src); e != nil {
				t.Fatal(e)
			}
			n, _, e = relay.ReadFrom(b)
			if e != nil || string(b[:n]) != "subscribe" {
				t.Fatal(e)
			}
			relay.WriteTo([]byte("forbidden"), other.LocalAddr())
			other.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
			if _, _, e = other.ReadFrom(b); e == nil {
				t.Fatal("another port received traffic")
			}
		})
	}
}
