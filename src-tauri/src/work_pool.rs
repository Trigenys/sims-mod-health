use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Condvar, Mutex,
};

const LOCAL_WORKERS: usize = 2;
static ACTIVE: Mutex<usize> = Mutex::new(0);
static AVAILABLE: Condvar = Condvar::new();

struct Permit;
impl Drop for Permit {
    fn drop(&mut self) {
        let mut active = ACTIVE.lock().unwrap_or_else(|e| e.into_inner());
        *active -= 1;
        AVAILABLE.notify_one();
    }
}

pub(crate) fn local<T>(operation: impl FnOnce() -> T) -> T {
    let mut active = ACTIVE.lock().unwrap_or_else(|e| e.into_inner());
    while *active >= LOCAL_WORKERS {
        active = AVAILABLE.wait(active).unwrap_or_else(|e| e.into_inner());
    }
    *active += 1;
    drop(active);
    let _permit = Permit;
    operation()
}

// Two persistent workers per batch; global permit also bounds simultaneous
// batches and individual local commands. Results retain input order.
pub(crate) fn map<T: Sync, R: Send>(items: &[T], operation: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = AtomicUsize::new(0);
    let results = Mutex::new((0..items.len()).map(|_| None).collect::<Vec<_>>());
    std::thread::scope(|scope| {
        for _ in 0..LOCAL_WORKERS.min(items.len()) {
            scope.spawn(|| loop {
                let index = next.fetch_add(1, Ordering::Relaxed);
                let Some(item) = items.get(index) else {
                    break;
                };
                let result = local(|| operation(item));
                results.lock().unwrap_or_else(|e| e.into_inner())[index] = Some(result);
            });
        }
    });
    results
        .into_inner()
        .unwrap_or_else(|e| e.into_inner())
        .into_iter()
        .map(|value| value.expect("worker result"))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_parallel_map_preserves_order() {
        let active = AtomicUsize::new(0);
        let peak = AtomicUsize::new(0);
        let items: Vec<usize> = (0..100).collect();
        let results = map(&items, |value| {
            let count = active.fetch_add(1, Ordering::SeqCst) + 1;
            peak.fetch_max(count, Ordering::SeqCst);
            std::thread::sleep(std::time::Duration::from_millis(1));
            active.fetch_sub(1, Ordering::SeqCst);
            value * 2
        });
        assert_eq!(results, (0..100).map(|v| v * 2).collect::<Vec<_>>());
        assert!((1..=LOCAL_WORKERS).contains(&peak.load(Ordering::SeqCst)));
    }
}
