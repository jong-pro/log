package ingest

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"

	"github.com/joshk0/anyriichi/worker/internal/queue"
)

// public.tenhou_log_links: per-page log visibility (D-057, D-051, D-029; Houou always, D-080).
func TestTenhouLogLinksVisibility(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	var alice, game int64
	if err := ing.pool.QueryRow(ctx, `select gp.player_id, gp.game_id from game_participants gp
		join games g on g.id = gp.game_id where gp.name = 'Alice' and g.has_full_log`).Scan(&alice, &game); err != nil {
		t.Fatal(err)
	}
	// links returns the log ids viewer ("" = anonymous) can reach from Alice's page.
	links := func(viewer string) []string {
		t.Helper()
		tx, err := ing.pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		role := "anon"
		if viewer != "" {
			role = "authenticated"
			if _, err := tx.Exec(ctx, "select set_config('request.jwt.claim.sub', $1, true)", viewer); err != nil {
				t.Fatal(err)
			}
		}
		if _, err := tx.Exec(ctx, "set local role "+role); err != nil {
			t.Fatal(err)
		}
		rows, err := tx.Query(ctx, "select log_id, seat from public.tenhou_log_links($1, $2)", alice, []int64{game})
		if err != nil {
			t.Fatal(err)
		}
		type link struct {
			LogID string
			Seat  *int16
		}
		got, err := pgx.CollectRows(rows, pgx.RowToStructByPos[link])
		if err != nil {
			t.Fatal(err)
		}
		ids := make([]string, len(got))
		for i, l := range got {
			if l.Seat == nil {
				t.Errorf("log %s has no seat", l.LogID)
			}
			ids[i] = l.LogID
		}
		return ids
	}
	check := func(step, viewer string, want int) {
		t.Helper()
		if got := links(viewer); len(got) != want || (want == 1 && got[0] != logID) {
			t.Errorf("%s: viewer %q got %v, want %d link(s)", step, viewer, got, want)
		}
	}

	// The fixture's rule 00a9 is a Houou rule; test the claim/visibility rules (D-057) on a lower lobby first.
	setLobby := func(lobby string) {
		t.Helper()
		if _, err := ing.pool.Exec(ctx, "update public.rulesets set lobby = $2 where id = (select ruleset_id from public.games where id = $1)", game, lobby); err != nil {
			t.Fatal(err)
		}
	}
	setLobby("tokujou")

	check("unclaimed", "", 0)
	check("unclaimed", userA, 0)

	// An unverified claim gives the claimant access only, even with Public visibility.
	if _, err := ing.pool.Exec(ctx, "insert into public.player_claims (user_id, player_id, platform) values ($1, $2, 'tenhou')", userA, alice); err != nil {
		t.Fatal(err)
	}
	check("unverified", userA, 1)
	check("unverified", userB, 0)
	check("unverified", "", 0)

	// Verified + Public (the default): everyone.
	if _, err := ing.pool.Exec(ctx, "update public.player_claims set status = 'verified' where user_id = $1", userA); err != nil {
		t.Fatal(err)
	}
	check("verified public", "", 1)
	check("verified public", userB, 1)

	// Private: the owner only.
	if _, err := ing.pool.Exec(ctx, "update public.profiles set log_visibility = 'private' where user_id = $1", userA); err != nil {
		t.Fatal(err)
	}
	check("private", "", 0)
	check("private", userB, 0)
	check("private", userA, 1)

	// Houou (D-080): Tenhou lists these logs publicly, so everyone sees the link, even on a Private player's page
	// and on an unclaimed one.
	setLobby("houou")
	check("houou private", "", 1)
	check("houou private", userB, 1)
	if _, err := ing.pool.Exec(ctx, "delete from public.player_claims where user_id = $1", userA); err != nil {
		t.Fatal(err)
	}
	check("houou unclaimed", "", 1)
}

// Settings (#32): log-count verification (D-011, D-022), my_tenhou_link, unlink_player.
func TestLogCountVerificationAndUnlink(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	for _, u := range []string{userA, userB} { // A claims first, so A wins a tie
		if err := asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select * from public.submit_logs($1)", []string{logID})
		return err
	}); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil { // runs the 25-log check: 1 < 25
		t.Fatal(err)
	}
	statusOf := func(u string) (s string) {
		_ = ing.pool.QueryRow(ctx, "select status from player_claims where user_id = $1", u).Scan(&s)
		return s
	}
	if statusOf(userA) != "unverified" {
		t.Fatalf("verified with 1 of 25 logs: %s", statusOf(userA))
	}
	var logs, games int64
	var status string
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select status, logs, games from public.my_tenhou_links()").Scan(&status, &logs, &games)
	}); err != nil || status != "unverified" || logs != 1 || games < 1 {
		t.Fatalf("my_tenhou_links: status=%s logs=%d games=%d err=%v", status, logs, games, err)
	}
	// With a threshold of 1, A (the earlier claim, with the log) is verified; B is not.
	var n int
	_ = ing.pool.QueryRow(ctx, "select private.verify_claims_by_log_count(1)").Scan(&n)
	if n != 1 || statusOf(userA) != "verified" || statusOf(userB) != "unverified" {
		t.Fatalf("n=%d A=%s B=%s", n, statusOf(userA), statusOf(userB))
	}
	// B has no logs of Alice, so unlinking A doesn't verify B.
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.unlink_player((select id from players where platform_key = 'Alice'))")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, "select private.verify_claims_by_log_count(1)").Scan(&n)
	if statusOf(userA) != "" || n != 0 || statusOf(userB) != "unverified" {
		t.Fatalf("after unlink: A=%q n=%d B=%s", statusOf(userA), n, statusOf(userB))
	}
}

// Linking a name runs the log-count check: logs submitted before linking count at once.
func TestClaimAfterLogsVerifiesImmediately(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	// Submissions made before a name was linked (possible before D-060; the beta tester's case).
	if _, err := ing.pool.Exec(ctx, "insert into public.log_submissions (user_id, platform, external_game_id) values ($1, 'tenhou', $2)", userA, logID); err != nil {
		t.Fatal(err)
	}
	if _, err := ing.pool.Exec(ctx, "insert into private.tenhou_logs (log_id, source) values ($1, 'submission') on conflict do nothing", logID); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	// The fixture has one log, so stub the check with a threshold of 1; the test is that claim_player calls it.
	if _, err := ing.pool.Exec(ctx, `create or replace function private.verify_claims_by_log_count(p_needed int default 1) returns int
		language plpgsql security definer set search_path = '' as $f$
		declare v_n int;
		begin
		  update public.player_claims c set status = 'verified', method = 'log_count', verified_at = now()
		  where c.status = 'unverified' and exists (select 1 from public.log_submissions s
		    join private.tenhou_logs l on l.log_id = s.external_game_id and l.status = 'stored'
		    join public.game_participants gp on gp.game_id = l.game_id and gp.player_id = c.player_id
		    where s.user_id = c.user_id);
		  get diagnostics v_n = row_count; return v_n;
		end $f$`); err != nil {
		t.Fatal(err)
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	var status string
	_ = ing.pool.QueryRow(ctx, "select status from player_claims where user_id = $1", userA).Scan(&status)
	if status != "verified" {
		t.Fatalf("claim after logs: status = %s, want verified", status)
	}
}

// D-060: a linked name is required; a log without the submitter's name is kept but flagged and not
// counted; re-submitting a known log only records the association.
func TestSubmissionRules(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	submit := func(u string) error {
		return asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select * from public.submit_logs($1)", []string{logID})
			return err
		})
	}
	claim := func(u, name string) {
		t.Helper()
		if err := asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.claim_player('tenhou', $1)", name)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	if err := submit(userA); err == nil {
		t.Fatal("submitted without a linked name")
	}
	claim(userA, "Zed") // not in the game
	if err := submit(userA); err != nil {
		t.Fatal(err)
	}
	payload, _ := json.Marshal(fetchPayload{LogID: logID})
	if err := ing.FetchLog(ctx, queue.Job{Payload: payload}); err != nil {
		t.Fatal(err)
	}
	statusFor := func(u string) (status string, logs int64) {
		_ = asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			if err := tx.QueryRow(ctx, "select status from public.my_log_submissions()").Scan(&status); err != nil {
				return err
			}
			return tx.QueryRow(ctx, "select logs from public.my_tenhou_links()").Scan(&logs)
		})
		return status, logs
	}
	if s, n := statusFor(userA); s != "not_in_game" || n != 0 {
		t.Errorf("A (not in game): status=%s counted logs=%d", s, n)
	}
	var stored string
	_ = ing.pool.QueryRow(ctx, "select status from private.tenhou_logs where log_id = $1", logID).Scan(&stored)
	if stored != "stored" {
		t.Errorf("log should be kept for everyone's stats; status=%s", stored)
	}
	// B plays in it: re-submitting the known log is a no-op apart from the association.
	claim(userB, "Alice")
	var jobsBefore, jobsAfter int
	_ = ing.pool.QueryRow(ctx, "select count(*) from queue.jobs").Scan(&jobsBefore)
	if err := submit(userB); err != nil {
		t.Fatal(err)
	}
	_ = ing.pool.QueryRow(ctx, "select count(*) from queue.jobs").Scan(&jobsAfter)
	if jobsAfter != jobsBefore {
		t.Errorf("re-submitting a stored log queued %d new job(s)", jobsAfter-jobsBefore)
	}
	if s, n := statusFor(userB); s != "stored" || n != 1 {
		t.Errorf("B (in game): status=%s counted logs=%d", s, n)
	}
}

// Browser extension tokens: issue (linked name required), whoami, submit as the user, revoke.
func TestExtensionTokens(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	issue := func() (tok string, err error) {
		err = asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, "select public.create_extension_token('Chrome')").Scan(&tok)
		})
		return tok, err
	}
	if _, err := issue(); err == nil {
		t.Fatal("token issued without a linked Tenhou name")
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	tok, err := issue()
	if err != nil || len(tok) < 60 {
		t.Fatalf("token=%q err=%v", tok, err)
	}
	// The extension calls as anon with only the token.
	asAnon := func(fn func(tx pgx.Tx) error) error {
		tx, err := ing.pool.Begin(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer func() { _ = tx.Rollback(ctx) }()
		if _, err := tx.Exec(ctx, "set local role anon"); err != nil {
			t.Fatal(err)
		}
		if err := fn(tx); err != nil {
			return err
		}
		return tx.Commit(ctx)
	}
	var name string
	if err := asAnon(func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select name from public.ext_whoami($1)", tok).Scan(&name)
	}); err != nil || name != "Alice" {
		t.Fatalf("whoami: name=%q err=%v", name, err)
	}
	var status string
	if err := asAnon(func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select status from public.ext_submit_logs($1, $2)", tok, []string{logID}).Scan(&status)
	}); err != nil || (status != "queued" && status != "duplicate") {
		t.Fatalf("submit: status=%q err=%v", status, err)
	}
	var src, owner string
	_ = ing.pool.QueryRow(ctx, "select source, user_id::text from public.log_submissions where external_game_id = $1", logID).Scan(&src, &owner)
	if src != "extension" || owner != userA {
		t.Errorf("submission source=%s user=%s", src, owner)
	}
	var stored int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.extension_tokens where token_hash = sha256(convert_to($1, 'UTF8'))", tok).Scan(&stored)
	var clear int
	_ = ing.pool.QueryRow(ctx, "select count(*) from private.extension_tokens where encode(token_hash, 'escape') like '%' || $1 || '%'", tok).Scan(&clear)
	if stored != 1 || clear != 0 {
		t.Errorf("token hash rows=%d, cleartext rows=%d", stored, clear)
	}
	if err := asAnon(func(tx pgx.Tx) error { _, err := tx.Exec(ctx, "select public.ext_revoke($1)", tok); return err }); err != nil {
		t.Fatal(err)
	}
	if err := asAnon(func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select name from public.ext_whoami($1)", tok).Scan(&name)
	}); err == nil {
		t.Error("revoked token still works")
	}
	if err := asAnon(func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select name from public.ext_whoami('ar_bogus')").Scan(&name)
	}); err == nil {
		t.Error("bogus token accepted")
	}
}

// Handles (D-062): format, reserved, case-insensitive uniqueness, 30-day change limit, public profile page.
func TestHandles(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	newUsers(t, ing.pool)
	set := func(u, h string) error {
		return asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.set_handle($1)", h)
			return err
		})
	}
	status := func(u, h string) (s string) {
		_ = asUser(t, ing.pool, u, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, "select public.handle_status($1)", h).Scan(&s)
		})
		return s
	}
	for h, want := range map[string]string{"ab": "invalid", "天鳳プレイヤー": "invalid", "has space": "invalid", "Settings": "reserved", "Koi_Paku9": "ok"} {
		if got := status(userA, h); got != want {
			t.Errorf("status(%q) = %s, want %s", h, got, want)
		}
	}
	if err := set(userA, "KoiPaku"); err != nil {
		t.Fatal(err)
	}
	if status(userB, "koipaku") != "taken" || status(userA, "koipaku") != "ok" {
		t.Error("case-insensitive uniqueness / own handle")
	}
	if err := set(userB, "KOIPAKU"); err == nil {
		t.Error("B took A's handle in another case")
	}
	if err := set(userA, "koipaku"); err != nil { // case-only change: allowed any time
		t.Errorf("case-only change: %v", err)
	}
	if err := set(userA, "SomethingElse"); err == nil {
		t.Error("changed handle twice within 30 days")
	}
	_, _ = ing.pool.Exec(ctx, "update public.profiles set handle_changed_at = now() - interval '31 days' where user_id = $1", userA)
	if err := set(userA, "SomethingElse"); err != nil {
		t.Errorf("change after 30 days: %v", err)
	}
	// Public page: anon sees only verified links; unverified only for the owner.
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	countLinks := func(as string) (n int) {
		tx, _ := ing.pool.Begin(ctx)
		defer func() { _ = tx.Rollback(ctx) }()
		if as == "" {
			_, _ = tx.Exec(ctx, "set local role anon")
		} else {
			_, _ = tx.Exec(ctx, "select set_config('request.jwt.claim.sub', $1, true)", as)
			_, _ = tx.Exec(ctx, "set local role authenticated")
		}
		_ = tx.QueryRow(ctx, "select count(platform) from public.profile_by_handle('somethingelse')").Scan(&n)
		return n
	}
	if countLinks("") != 0 || countLinks(userA) != 1 {
		t.Errorf("unverified link: anon sees %d, owner sees %d", countLinks(""), countLinks(userA))
	}
	_, _ = ing.pool.Exec(ctx, "update public.player_claims set status = 'verified' where user_id = $1", userA)
	var h string
	_ = ing.pool.QueryRow(ctx, "select public.handle_for_player(player_id) from public.player_claims where user_id = $1", userA).Scan(&h)
	if countLinks("") != 1 || h != "SomethingElse" {
		t.Errorf("verified link: anon sees %d, handle_for_player=%q", countLinks(""), h)
	}
}

// Re-submitting a log that failed as not_found queues it again; other known logs stay a no-op.
func TestResubmitNotFoundRequeues(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	newUsers(t, ing.pool)
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Alice')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	id := "2026112604gm-0009-0000-0000f00d"
	if _, err := ing.pool.Exec(ctx, "insert into private.tenhou_logs (log_id, source, status, reject_reason) values ($1, 'submission', 'failed', 'not_found')", id); err != nil {
		t.Fatal(err)
	}
	var status string
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select status from public.submit_logs($1)", []string{id}).Scan(&status)
	}); err != nil || status != "queued" {
		t.Fatalf("resubmit not_found: status=%q err=%v", status, err)
	}
	var logStatus string
	var jobs int
	_ = ing.pool.QueryRow(ctx, "select status from private.tenhou_logs where log_id = $1", id).Scan(&logStatus)
	_ = ing.pool.QueryRow(ctx, "select count(*) from queue.jobs where payload->>'log_id' = $1", id).Scan(&jobs)
	if logStatus != "queued" || jobs != 1 {
		t.Errorf("log status=%s jobs=%d", logStatus, jobs)
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select status from public.submit_logs($1)", []string{id}).Scan(&status)
	}); err != nil || status != "duplicate" {
		t.Fatalf("second resubmit (now queued): status=%q err=%v", status, err)
	}
}

// Several accounts per platform (D-066): claims add up, each is listed and unlinked on its own, and the
// extension sees every linked name, verified main account first.
func TestMultipleAccountsPerPlatform(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	claim := func(name string) {
		t.Helper()
		if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.claim_player('tenhou', $1)", name)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	claim("Alice")
	claim("ボブ")
	claim("ボブ") // claiming again keeps the one claim
	// Verify ボブ (as the ID flow would): it becomes the main account even though Alice was claimed first.
	if _, err := ing.pool.Exec(ctx, `update player_claims set status = 'verified' where user_id = $1
		and player_id = (select id from players where platform_key = 'ボブ')`, userA); err != nil {
		t.Fatal(err)
	}
	claim("Carol") // still allowed with a verified account on the platform
	names := func() (out []string) {
		t.Helper()
		if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
			rows, err := tx.Query(ctx, "select name from public.my_tenhou_links()")
			if err != nil {
				return err
			}
			defer rows.Close()
			for rows.Next() {
				var n string
				if err := rows.Scan(&n); err != nil {
					return err
				}
				out = append(out, n)
			}
			return rows.Err()
		}); err != nil {
			t.Fatal(err)
		}
		return out
	}
	if got := strings.Join(names(), ","); got != "ボブ,Alice,Carol" {
		t.Fatalf("links: %s", got)
	}
	var tok string
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select public.create_extension_token('test')").Scan(&tok)
	}); err != nil {
		t.Fatal(err)
	}
	var main string
	var all []string
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select name, names from public.ext_whoami($1)", tok).Scan(&main, &all)
	}); err != nil || main != "ボブ" || strings.Join(all, ",") != "ボブ,Alice,Carol" {
		t.Fatalf("ext_whoami: %s %v %v", main, all, err)
	}
	if err := asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.unlink_player((select id from players where platform_key = 'Alice'))")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(names(), ","); got != "ボブ,Carol" {
		t.Fatalf("after unlink: %s", got)
	}
}

func TestFollowing(t *testing.T) {
	ing, _ := setup(t)
	ctx := context.Background()
	if err := ing.Poll(ctx); err != nil {
		t.Fatal(err)
	}
	newUsers(t, ing.pool)
	follow := func(user, name string, on bool) error {
		return asUser(t, ing.pool, user, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, "select public.follow_player((select id from players where platform_key = $1), $2)", name, on)
			return err
		})
	}
	feed := func(user, filter string) (games int, followed int) {
		t.Helper()
		if err := asUser(t, ing.pool, user, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, "select count(*), coalesce(sum(cardinality(followed)), 0) from public.following_feed($1)", filter).Scan(&games, &followed)
		}); err != nil {
			t.Fatal(err)
		}
		return
	}
	var aliceGames, both int
	_ = ing.pool.QueryRow(ctx, `select count(*) from game_participants gp join players p on p.id = gp.player_id where p.platform_key = 'Alice'`).Scan(&aliceGames)
	_ = ing.pool.QueryRow(ctx, `select count(*) from (select game_id from game_participants gp join players p on p.id = gp.player_id
		where p.platform_key in ('Alice', 'ボブ') group by game_id having count(*) = 2) x`).Scan(&both)
	if aliceGames == 0 || both == 0 {
		t.Fatalf("fixture: alice=%d both=%d", aliceGames, both)
	}
	if err := follow(userA, "Alice", true); err != nil {
		t.Fatal(err)
	}
	if err := follow(userA, "Alice", true); err != nil { // idempotent
		t.Fatal(err)
	}
	if g, _ := feed(userA, "all"); g != aliceGames {
		t.Errorf("feed = %d games, want %d", g, aliceGames)
	}
	if g, _ := feed(userB, "all"); g != 0 {
		t.Errorf("userB sees %d games (follows are private)", g)
	}
	// A game with two followed players appears once, listing both.
	if err := follow(userA, "ボブ", true); err != nil {
		t.Fatal(err)
	}
	var bobGames int
	_ = ing.pool.QueryRow(ctx, `select count(*) from game_participants gp join players p on p.id = gp.player_id where p.platform_key = 'ボブ'`).Scan(&bobGames)
	if g, f := feed(userA, "all"); g != aliceGames+bobGames-both || f != aliceGames+bobGames {
		t.Errorf("feed = %d games / %d followed cells, want %d / %d", g, f, aliceGames+bobGames-both, aliceGames+bobGames)
	}
	var listed string
	_ = asUser(t, ing.pool, userA, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select string_agg(name, ',' order by name collate \"C\") from public.my_follows()").Scan(&listed)
	})
	if listed != "Alice,ボブ" { // sorted by the database's collation; compared in byte order here
		t.Errorf("my_follows = %q", listed)
	}
	if g, _ := feed(userA, "big"); g != 0 {
		t.Errorf("big filter = %d (no big hands in the fixture)", g)
	}
	// Only the follower can read their follows.
	var seen int
	_ = asUser(t, ing.pool, userB, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, "select count(*) from public.player_follows").Scan(&seen)
	})
	if seen != 0 {
		t.Errorf("userB reads %d follows", seen)
	}
	// Direct writes are refused; the RPC is the only way in.
	if err := asUser(t, ing.pool, userB, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "insert into public.player_follows (user_id, player_id) select $1, id from players limit 1", userB)
		return err
	}); err == nil {
		t.Error("direct insert should fail")
	}
	// Not your own claimed player.
	if err := asUser(t, ing.pool, userB, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, "select public.claim_player('tenhou', 'Carol')")
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if err := follow(userB, "Carol", true); err == nil || !strings.Contains(err.Error(), "own player") {
		t.Errorf("following own player: %v", err)
	}
	if err := follow(userA, "Alice", false); err != nil {
		t.Fatal(err)
	}
	if g, _ := feed(userA, "all"); g != bobGames {
		t.Errorf("after unfollow: %d, want %d", g, bobGames)
	}
}
