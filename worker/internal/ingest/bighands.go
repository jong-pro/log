package ingest

import (
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"fmt"
	"io"

	"github.com/joshk0/anyriichi/worker/internal/db"
	"github.com/joshk0/anyriichi/worker/internal/rules"
	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

// Big-hand classes stored in game_participants.big_hand (D-064). Kazoe and multiple yakuman are Yakuman.
const (
	bigNone      = 0
	bigBaiman    = 1 // 8–10 han
	bigSanbaiman = 2 // 11–12 han
	bigYakuman   = 3 // any yakuman, or 13+ han (kazoe)
)

// bigHand is one baiman-or-better win, stored as language-neutral keys and numbers so the web can render
// it in any language. True yakuman list their names; other hands (kazoe included) list yaku with han.
type bigHand struct {
	Round   int       `json:"round"` // 0 = East 1 …
	Honba   int       `json:"honba"`
	By      string    `json:"by"` // ron | tsumo
	Points  int       `json:"points"`
	Han     int       `json:"han,omitempty"`
	Yakuman []string  `json:"yakuman,omitempty"`
	Yaku    []yakuHan `json:"yaku,omitempty"`
}

// yakuHan marshals as ["key", han].
type yakuHan struct {
	Key string
	Han int
}

func (y yakuHan) MarshalJSON() ([]byte, error) { return json.Marshal([]any{y.Key, y.Han}) }

func handClass(hp tenhou.HandPlayer) int {
	switch {
	case len(hp.Yakuman) > 0 || hp.Han >= 13:
		return bigYakuman
	case hp.Han >= 11:
		return bigSanbaiman
	case hp.Han >= 8:
		return bigBaiman
	}
	return bigNone
}

// bigHands returns, per seat, the best big-hand class and every big hand in play order.
func bigHands(l *tenhou.Log) (classes []int, hands [][]bigHand) {
	classes = make([]int, l.Players)
	hands = make([][]bigHand, l.Players)
	for _, h := range l.Hands {
		for s, hp := range h.Players {
			if s >= l.Players || !hp.Won {
				continue
			}
			c := handClass(hp)
			if c == bigNone {
				continue
			}
			b := bigHand{Round: h.Round, Honba: h.Honba, By: hp.WonBy, Points: hp.WinValue}
			if len(hp.Yakuman) > 0 {
				for _, id := range hp.Yakuman {
					b.Yakuman = append(b.Yakuman, rules.TenhouYakuKey(id))
				}
			} else {
				b.Han = hp.Han
				for _, y := range hp.YakuHan {
					b.Yaku = append(b.Yaku, yakuHan{Key: rules.TenhouYakuKey(y.ID), Han: y.Han})
				}
			}
			hands[s] = append(hands[s], b)
			classes[s] = max(classes[s], c)
		}
	}
	return classes, hands
}

func bigHandParams(gameID int64, l *tenhou.Log) db.SetBigHandsParams {
	classes, hands := bigHands(l)
	p := db.SetBigHandsParams{GameID: gameID}
	for s := range l.Players {
		p.Seats = append(p.Seats, int16(s))
		p.Classes = append(p.Classes, int16(classes[s]))
		js := ""
		if len(hands[s]) > 0 {
			b, _ := json.Marshal(hands[s]) // plain structs: cannot fail
			js = string(b)
		}
		p.Hands = append(p.Hands, js)
	}
	return p
}

// BackfillBigHands fills big hands (D-064) for logs stored before they were recorded: it re-reads each stored
// log and writes only the two big-hand columns (rows already up to date are skipped), without the hand rows,
// rank replay or claim checks a full reparse does. Never contacts Tenhou. Returns logs read.
func (t *Tenhou) BackfillBigHands(ctx context.Context, after string) (int, error) {
	n := 0
	for {
		logs, err := t.q.ListStoredTenhouLogGames(ctx, after)
		if err != nil {
			return n, err
		}
		if len(logs) == 0 {
			return n, nil
		}
		for _, row := range logs {
			zr, err := gzip.NewReader(bytes.NewReader(row.RawGz))
			if err != nil {
				return n, fmt.Errorf("%s: %w", row.LogID, err)
			}
			raw, err := io.ReadAll(zr)
			if err != nil {
				return n, fmt.Errorf("%s: %w", row.LogID, err)
			}
			l, err := tenhou.ParseMjlogBytes(raw)
			if err != nil {
				return n, fmt.Errorf("%s: %w", row.LogID, err)
			}
			if err := t.q.SetBigHands(ctx, bigHandParams(row.GameID, l)); err != nil {
				return n, fmt.Errorf("%s (resume with: worker big-hands %s): %w", row.LogID, after, err)
			}
			after = row.LogID
			n++
		}
	}
}
