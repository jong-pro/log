package rules

import (
	_ "embed"
	"encoding/json"
	"strconv"
)

//go:embed data/yaku.json
var yakuJSON []byte

var yakuData = func() struct {
	Tenhou  map[string]string `json:"tenhou"`
	Yakuman []string          `json:"yakuman"`
} {
	var d struct {
		Tenhou  map[string]string `json:"tenhou"`
		Yakuman []string          `json:"yakuman"`
	}
	if err := json.Unmarshal(yakuJSON, &d); err != nil {
		panic("rules: yaku.json: " + err.Error())
	}
	return d
}()

// TenhouYakuKey is the platform-neutral yaku key (D-064) for a Tenhou mjlog yaku id. Unknown ids get
// "tenhou_<id>" so nothing is lost; the web shows the key as-is.
func TenhouYakuKey(id int) string {
	if k, ok := yakuData.Tenhou[strconv.Itoa(id)]; ok {
		return k
	}
	return "tenhou_" + strconv.Itoa(id)
}
