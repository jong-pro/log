package ingest

import "sync"

// prioLock is a mutex where waiting high-priority holders (a full log someone just submitted) go before
// waiting low-priority ones (results files, rank replay batches). It doesn't preempt the current holder,
// so low-priority work keeps its critical sections short (replay batches, one results file at a time).
type prioLock struct {
	mu   sync.Mutex
	cond *sync.Cond
	held bool
	high int // high-priority waiters
}

func newPrioLock() *prioLock {
	l := &prioLock{}
	l.cond = sync.NewCond(&l.mu)
	return l
}

// LockHigh takes the lock ahead of any waiting Lock callers.
func (l *prioLock) LockHigh() {
	l.mu.Lock()
	l.high++
	for l.held {
		l.cond.Wait()
	}
	l.high--
	l.held = true
	l.mu.Unlock()
}

// Lock takes the lock once it is free and no high-priority caller is waiting.
func (l *prioLock) Lock() {
	l.mu.Lock()
	for l.held || l.high > 0 {
		l.cond.Wait()
	}
	l.held = true
	l.mu.Unlock()
}

func (l *prioLock) Unlock() {
	l.mu.Lock()
	l.held = false
	l.cond.Broadcast()
	l.mu.Unlock()
}
