package ingest

import (
	"sync"
	"testing"
	"time"
)

// A high-priority waiter goes before low-priority waiters that were queued earlier.
func TestPrioLockHighGoesFirst(t *testing.T) {
	l := newPrioLock()
	l.Lock() // held by "replay"
	var mu sync.Mutex
	var order []string
	var wg sync.WaitGroup
	take := func(name string, high bool) {
		defer wg.Done()
		if high {
			l.LockHigh()
		} else {
			l.Lock()
		}
		mu.Lock()
		order = append(order, name)
		mu.Unlock()
		l.Unlock()
	}
	wg.Add(3)
	go take("low1", false)
	go take("low2", false)
	time.Sleep(20 * time.Millisecond) // low waiters queue first
	go take("high", true)
	time.Sleep(20 * time.Millisecond)
	l.Unlock()
	wg.Wait()
	if len(order) != 3 || order[0] != "high" {
		t.Fatalf("order %v", order)
	}
}
