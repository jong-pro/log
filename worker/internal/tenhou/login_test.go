package tenhou

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/coder/websocket"
)

// fakeLoginServer answers HELO for a known ID with an account name, and with ERR otherwise.
func fakeLoginServer(t *testing.T, reply func(id string) string) string {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := websocket.Accept(w, r, &websocket.AcceptOptions{InsecureSkipVerify: true}) // we send Origin: tenhou.net
		if err != nil {
			return
		}
		defer c.CloseNow()
		_, data, err := c.Read(r.Context())
		if err != nil {
			return
		}
		var m map[string]string
		_ = json.Unmarshal(data, &m)
		_ = c.Write(r.Context(), websocket.MessageText, []byte(`{"tag":"LN"}`)) // noise
		_ = c.Write(r.Context(), websocket.MessageText, []byte(reply(m["name"])))
		_, _, _ = c.Read(r.Context())
	}))
	t.Cleanup(srv.Close)
	return "ws" + strings.TrimPrefix(srv.URL, "http")
}

func TestLoginAccountName(t *testing.T) {
	const id = "ID0123ABCD-abcdefgh"
	u := fakeLoginServer(t, func(got string) string {
		if got == id {
			return `{"tag":"HELO","uname":"%E3%83%9C%E3%83%96","auth":"20261130-0123abcd"}`
		}
		return `{"tag":"ERR","code":"1004"}`
	})
	c := &LoginClient{URL: u, Timeout: NewLoginClient("").Timeout}
	name, err := c.AccountName(context.Background(), id)
	if err != nil || name != "ボブ" {
		t.Fatalf("name=%q err=%v", name, err)
	}
	_, err = c.AccountName(context.Background(), "ID9999ABCD-abcdefgh")
	var rej *LoginRejectedError
	if !errors.As(err, &rej) || rej.Code != "1004" {
		t.Fatalf("expected rejection, got %v", err)
	}
	if _, err := c.AccountName(context.Background(), "not-an-id"); !errors.As(err, &rej) || rej.Code != "invalid_id" {
		t.Fatalf("expected invalid_id, got %v", err)
	}
}

func TestLoginGuestHasNoName(t *testing.T) {
	u := fakeLoginServer(t, func(string) string { return `{"tag":"HELO","uname":"NoName"}` })
	c := &LoginClient{URL: u, Timeout: NewLoginClient("").Timeout}
	if _, err := c.AccountName(context.Background(), "ID0123ABCD-abcdefgh"); !errors.Is(err, ErrNoAccountName) {
		t.Fatalf("got %v", err)
	}
}
