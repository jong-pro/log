package ingest

import (
	"context"
	"encoding/json"
	"slices"
	"testing"

	"github.com/joshk0/anyriichi/worker/internal/tenhou"
)

func TestBigHands(t *testing.T) {
	win := func(by string, han, pts int, yaku []tenhou.YakuHan, yakuman []int) tenhou.HandPlayer {
		return tenhou.HandPlayer{Won: true, WonBy: by, Han: han, WinValue: pts, YakuHan: yaku, Yakuman: yakuman}
	}
	none := tenhou.HandPlayer{}
	l := &tenhou.Log{Players: 4, Hands: []tenhou.Hand{
		// mangan: no badge
		{Round: 0, Players: []tenhou.HandPlayer{win("ron", 5, 8000, []tenhou.YakuHan{{ID: 1, Han: 1}, {ID: 52, Han: 4}}, nil), none, none, none}},
		// baiman for seat 1
		{Round: 1, Honba: 1, Players: []tenhou.HandPlayer{none, win("tsumo", 8, 16000, []tenhou.YakuHan{{ID: 1, Han: 1}, {ID: 0, Han: 1}, {ID: 35, Han: 6}}, nil), none, none}},
		// double yakuman for seat 1 (best class wins), kazoe for seat 2 in the same hand (double ron)
		{Round: 6, Players: []tenhou.HandPlayer{none, win("ron", 26, 64000, nil, []int{39, 42}),
			win("ron", 13, 32000, []tenhou.YakuHan{{ID: 1, Han: 1}, {ID: 35, Han: 6}, {ID: 52, Han: 6}}, nil), none}},
		// sanbaiman for seat 3
		{Round: 7, Players: []tenhou.HandPlayer{none, none, none, win("ron", 11, 24000, []tenhou.YakuHan{{ID: 34, Han: 3}, {ID: 22, Han: 2}, {ID: 52, Han: 6}}, nil)}},
	}}
	classes, hands := bigHands(l)
	if want := []int{bigNone, bigYakuman, bigYakuman, bigSanbaiman}; !slices.Equal(classes, want) {
		t.Fatalf("classes %v, want %v", classes, want)
	}
	js, _ := json.Marshal(hands[1])
	want := `[{"round":1,"honba":1,"by":"tsumo","points":16000,"han":8,"yaku":[["riichi",1],["menzen_tsumo",1],["chinitsu",6]]},` +
		`{"round":6,"honba":0,"by":"ron","points":64000,"yakuman":["daisangen","tsuuiisou"]}]`
	if string(js) != want {
		t.Fatalf("seat 1 hands:\n%s\nwant\n%s", js, want)
	}
	if js, _ := json.Marshal(hands[2]); string(js) != `[{"round":6,"honba":0,"by":"ron","points":32000,"han":13,"yaku":[["riichi",1],["chinitsu",6],["dora",6]]}]` {
		t.Fatalf("kazoe: %s", js)
	}
	p := bigHandParams(7, l)
	if p.Hands[0] != "" || p.Classes[0] != 0 || p.Classes[3] != bigSanbaiman || len(p.Seats) != 4 {
		t.Fatalf("params %+v", p)
	}
}

func TestStoreLogSetsBigHands(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	raw := []byte(`<mjloggm ver="2.3"><GO type="169" lobby="0"/>` +
		`<UN n0="A" n1="B" n2="C" n3="D" dan="10,10,10,10" rate="1500,1500,1500,1500" sx="M,M,M,M"/>` +
		`<INIT seed="0,0,0,1,2,10" ten="250,250,250,250" oya="0" hai0="1" hai1="2" hai2="3" hai3="4"/>` +
		`<AGARI ba="0,0" hai="1" machi="1" ten="30,16000,3" yaku="1,1,35,6,52,1,53,0" who="1" fromWho="2" ` +
		`sc="250,0,250,160,250,-160,250,0" owari="250,0.0,410,46.0,90,-46.0,250,0.0"/></mjloggm>`)
	l, err := tenhou.ParseMjlogBytes(raw)
	if err != nil {
		t.Fatal(err)
	}
	const logID = "2026112603gm-00a9-0000-0b1a3c4d"
	if _, err := ing.QueueLog(ctx, logID, "submission"); err != nil {
		t.Fatal(err)
	}
	id, err := ing.storeLog(ctx, logID, l, raw)
	if err != nil {
		t.Fatal(err)
	}
	rows, err := ing.pool.Query(ctx, `select seat, big_hand, big_hands::text from game_participants where game_id = $1 order by seat`, id)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	n := 0
	for rows.Next() {
		var seat int
		var cls *int16
		var js *string
		if err := rows.Scan(&seat, &cls, &js); err != nil {
			t.Fatal(err)
		}
		n++
		if seat != 1 {
			if cls != nil || js != nil {
				t.Errorf("seat %d: %v %v", seat, cls, js)
			}
			continue
		}
		want := `[{"by": "ron", "han": 8, "yaku": [["riichi", 1], ["chinitsu", 6], ["dora", 1]], "honba": 0, "round": 0, "points": 16000}]`
		if cls == nil || *cls != bigBaiman || js == nil || *js != want {
			t.Errorf("seat 1: class %v hands %v", cls, *js)
		}
	}
	if n != 4 {
		t.Fatalf("%d participants", n)
	}

	// Logs stored before D-064: the backfill fills the columns from the stored raw log.
	if _, err := ing.pool.Exec(ctx, `update game_participants set big_hand = null, big_hands = null`); err != nil {
		t.Fatal(err)
	}
	if n, err := ing.BackfillBigHands(ctx, ""); err != nil || n != 1 {
		t.Fatalf("backfill: %d, %v", n, err)
	}
	var cls int
	if err := ing.pool.QueryRow(ctx, `select big_hand from game_participants where game_id = $1 and seat = 1`, id).Scan(&cls); err != nil || cls != bigBaiman {
		t.Fatalf("after backfill: %d, %v", cls, err)
	}
}
