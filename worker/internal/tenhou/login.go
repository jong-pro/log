package tenhou

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"time"

	"github.com/coder/websocket"
)

// Tenhou ID verification (D-053): log in once with the player's Tenhou ID, read the account name
// from the server's HELO reply, and disconnect before completing authentication. The ID is never
// logged or stored by this package.

// DefaultLoginURL is the Tenhou web client's game server.
const DefaultLoginURL = "wss://b-ww.mjv.jp/"

// TenhouIDPattern matches a Tenhou ID (login credential), e.g. ID0123ABCD-abcdefgh.
var TenhouIDPattern = regexp.MustCompile(`^ID[0-9A-Za-z]{8}-[0-9A-Za-z]{8}$`)

// LoginRejectedError is returned when the server answers HELO with an error instead of the
// account (e.g. the account is already logged in, or the ID is unknown).
type LoginRejectedError struct{ Code string }

func (e *LoginRejectedError) Error() string { return "tenhou login rejected: " + e.Code }

// ErrNoAccountName means the server replied without an account name (guest or unknown reply).
var ErrNoAccountName = errors.New("tenhou login: no account name in reply")

type LoginClient struct {
	URL       string
	UserAgent string
	Timeout   time.Duration
}

func NewLoginClient(userAgent string) *LoginClient {
	return &LoginClient{URL: DefaultLoginURL, UserAgent: userAgent, Timeout: 15 * time.Second}
}

// AccountName logs in with id and returns the Tenhou account name it belongs to.
func (c *LoginClient) AccountName(ctx context.Context, id string) (string, error) {
	if !TenhouIDPattern.MatchString(id) {
		return "", &LoginRejectedError{Code: "invalid_id"}
	}
	ctx, cancel := context.WithTimeout(ctx, c.Timeout)
	defer cancel()
	h := http.Header{}
	h.Set("Origin", "https://tenhou.net")
	if c.UserAgent != "" {
		h.Set("User-Agent", c.UserAgent)
	}
	conn, _, err := websocket.Dial(ctx, c.URL, &websocket.DialOptions{HTTPHeader: h})
	if err != nil {
		return "", fmt.Errorf("tenhou login: connect: %w", err)
	}
	defer conn.Close(websocket.StatusNormalClosure, "")

	hello, _ := json.Marshal(map[string]string{"tag": "HELO", "name": id, "sx": "M"})
	if err := conn.Write(ctx, websocket.MessageText, hello); err != nil {
		return "", fmt.Errorf("tenhou login: send: %w", err)
	}
	for {
		_, data, err := conn.Read(ctx)
		if err != nil {
			return "", fmt.Errorf("tenhou login: read: %w", err)
		}
		var msg map[string]any
		if json.Unmarshal(data, &msg) != nil {
			continue
		}
		switch msg["tag"] {
		case "HELO":
			raw, _ := msg["uname"].(string)
			name, err := url.QueryUnescape(raw)
			if err != nil || name == "" || name == "NoName" {
				return "", ErrNoAccountName
			}
			return name, nil
		case "ERR":
			code := fmt.Sprint(msg["code"])
			return "", &LoginRejectedError{Code: code}
		}
		// Other tags (keep-alives etc.) are ignored until HELO or ERR arrives.
	}
}
