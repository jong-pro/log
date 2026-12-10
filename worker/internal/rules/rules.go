// Package rules implements ranked-game rules: normalized ±pt (D-016) and rank-point progression for
// Tenhou. It is a port of packages/shared/src/rules.ts; data files in data/ are
// copies of packages/shared/rules/*.json (TestDataMatchesShared enforces this) and both
// implementations run packages/shared/testdata/rules.json.
package rules

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"math"
	"regexp"
	"time"
)

//go:embed data/tenhou.json
var tenhouJSON []byte

type RankEvent string

const (
	NoEvent   RankEvent = ""
	Promotion RankEvent = "promotion"
	Demotion  RankEvent = "demotion"
)

type scoring struct {
	StartPoints  int   `json:"startPoints"`
	ReturnPoints int   `json:"returnPoints"`
	Uma          []int `json:"uma"`
}

type byLength struct {
	East  int `json:"east"`
	South int `json:"south"`
}

type tenhouRank struct {
	ID        int      `json:"id"`
	JA        string   `json:"ja"`
	EN        string   `json:"en"`
	StartPt   int      `json:"startPt"`
	PromotePt *int     `json:"promotePt"`
	LastPlace byLength `json:"lastPlace"`
	CanDemote bool     `json:"canDemote"`
}

var tenhou struct {
	SupportedFrom   time.Time                              `json:"supportedFrom"`
	Scoring         map[string]scoring                     `json:"scoring"`
	PlacementPoints map[string]map[string]map[string][]int `json:"-"`
	RawPlacement    map[string]json.RawMessage             `json:"placementPoints"`
	Ranks           []tenhouRank                           `json:"ranks"`
}

func init() {
	if err := json.Unmarshal(tenhouJSON, &tenhou); err != nil {
		panic(fmt.Sprintf("rules: tenhou.json: %v", err))
	}
	tenhou.PlacementPoints = map[string]map[string]map[string][]int{}
	for players, raw := range tenhou.RawPlacement {
		if players == "$comment" {
			continue
		}
		var m map[string]map[string][]int
		if err := json.Unmarshal(raw, &m); err != nil {
			panic(fmt.Sprintf("rules: tenhou placementPoints[%s]: %v", players, err))
		}
		tenhou.PlacementPoints[players] = m
	}
}

func checkPlacement(placement, players int) error {
	if placement < 1 || placement > players {
		return fmt.Errorf("invalid placement %d for %d players", placement, players)
	}
	return nil
}

func scoringFor(platform string, players int) (scoring, error) {
	var m map[string]scoring
	switch platform {
	case "tenhou":
		m = tenhou.Scoring
	default:
		return scoring{}, fmt.Errorf("unknown platform %q", platform)
	}
	s, ok := m[fmt.Sprint(players)]
	if !ok {
		return scoring{}, fmt.Errorf("no scoring for %s %dp", platform, players)
	}
	return s, nil
}

// ResultPt is the normalized ±pt for one player: (score − return)/1000 + uma[placement], plus oka to
// 1st, rounded to 0.1. Placement is 1-based and must be the platform's own (ties broken by seat).
func ResultPt(platform string, players, score, placement int) (float64, error) {
	if err := checkPlacement(placement, players); err != nil {
		return 0, err
	}
	s, err := scoringFor(platform, players)
	if err != nil {
		return 0, err
	}
	oka := 0
	if placement == 1 {
		oka = (s.ReturnPoints - s.StartPoints) * players / 100
	}
	tenths := int(math.Round(float64(score-s.ReturnPoints)/100)) + s.Uma[placement-1]*10 + oka
	return float64(tenths) / 10, nil
}

// ---------------------------------------------------------------- Tenhou

type TenhouRank struct {
	Rank int // index into ranks (0 = 新人 … 19 = 十段, 20 = 天鳳位)
	Pt   int
}

type TenhouGame struct {
	Players   int
	Level     string // ippan | joukyuu | tokujou | houou
	Length    string // east | south
	Placement int
}

type TenhouChange struct {
	Before, After TenhouRank
	Delta         int
	Event         RankEvent
}

func tenhouRankAt(rank int) (tenhouRank, error) {
	if rank < 0 || rank >= len(tenhou.Ranks) {
		return tenhouRank{}, fmt.Errorf("invalid tenhou rank %d", rank)
	}
	return tenhou.Ranks[rank], nil
}

// TenhouRankName returns the rank's display name in "en" or "ja".
func TenhouRankName(rank int, lang string) string {
	r, err := tenhouRankAt(rank)
	if err != nil {
		return ""
	}
	if lang == "ja" {
		return r.JA
	}
	return r.EN
}

// TenhouRankDelta is the rank-point change for one ranked Tenhou game.
func TenhouRankDelta(rank int, g TenhouGame) (int, error) {
	if err := checkPlacement(g.Placement, g.Players); err != nil {
		return 0, err
	}
	r, err := tenhouRankAt(rank)
	if err != nil {
		return 0, err
	}
	if g.Placement == g.Players {
		if g.Length == "south" {
			return r.LastPlace.South, nil
		}
		return r.LastPlace.East, nil
	}
	table, ok := tenhou.PlacementPoints[fmt.Sprint(g.Players)][g.Level][g.Length]
	if !ok {
		return 0, fmt.Errorf("no tenhou placement points for %dp %s %s", g.Players, g.Level, g.Length)
	}
	return table[g.Placement-1], nil
}

// ApplyTenhouGame applies one game: promotion at ≥ promotePt, demotion below 0 (dan only); kyu ranks
// floor at 0.
func ApplyTenhouGame(s TenhouRank, g TenhouGame) (TenhouChange, error) {
	r, err := tenhouRankAt(s.Rank)
	if err != nil {
		return TenhouChange{}, err
	}
	if r.PromotePt == nil { // 天鳳位
		return TenhouChange{Before: s, After: s}, nil
	}
	delta, err := TenhouRankDelta(s.Rank, g)
	if err != nil {
		return TenhouChange{}, err
	}
	pt := s.Pt + delta
	c := TenhouChange{Before: s, Delta: delta, After: TenhouRank{Rank: s.Rank, Pt: pt}}
	switch {
	case pt >= *r.PromotePt:
		c.After = TenhouRank{Rank: s.Rank + 1, Pt: tenhou.Ranks[s.Rank+1].StartPt}
		c.Event = Promotion
	case pt < 0 && r.CanDemote:
		c.After = TenhouRank{Rank: s.Rank - 1, Pt: tenhou.Ranks[s.Rank-1].StartPt}
		c.Event = Demotion
	case pt < 0:
		c.After.Pt = 0
	}
	return c, nil
}

var tenhouLogStart = regexp.MustCompile(`^(\d{10})gm-`)
var jst = time.FixedZone("JST", 9*3600)

// TenhouSupportedFrom is when the modelled Tenhou rules took effect; older logs are declined (D-046).
func TenhouSupportedFrom() time.Time { return tenhou.SupportedFrom }

// TenhouLogSupported reports whether a Tenhou log ID (starting YYYYMMDDHH, JST) is on or after
// TenhouSupportedFrom.
func TenhouLogSupported(logID string) bool {
	m := tenhouLogStart.FindStringSubmatch(logID)
	if m == nil {
		return false
	}
	t, err := time.ParseInLocation("2006010215", m[1], jst)
	if err != nil {
		return false
	}
	return !t.Before(tenhou.SupportedFrom)
}
