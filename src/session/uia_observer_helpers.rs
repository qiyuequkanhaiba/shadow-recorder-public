use std::time::Duration;

use super::semantic_event_store::SemanticEventStoreError;

pub(super) const OBSERVER_QUEUE_CAPACITY: usize = 1024;
pub(super) const WRITER_BATCH_CAPACITY: usize = 128;
pub(super) const STOP_JOIN_TIMEOUT: Duration = Duration::from_millis(2_000);
pub(super) const FLUSH_ACK_TIMEOUT: Duration = Duration::from_millis(2_000);
pub(super) const WORKER_POLL_INTERVAL: Duration = Duration::from_millis(40);
pub(super) const CRASH_RESTART_BACKOFF_MS: [u64; 5] = [50, 100, 250, 500, 1_000];
pub(super) const INTERACTION_POLL_DELAYS_MS: [u64; 5] = [100, 300, 700, 1_500, 3_000];
pub(super) const RECENT_INTERACTION_BIND_WINDOW_MS: u64 = 300;

#[derive(Debug)]
pub enum UiaObserverError {
    MissingSessionDir,
    ThreadStartFailed,
    QueueFull {
        capacity: usize,
    },
    WrongSession {
        active: String,
        event: String,
    },
    CommandChannelClosed,
    #[allow(dead_code)]
    NativeInit(String),
    Store(SemanticEventStoreError),
    FlushTimeout,
}

impl std::fmt::Display for UiaObserverError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::MissingSessionDir => write!(f, "UIA observer requires a session directory"),
            Self::ThreadStartFailed => write!(f, "UIA observer worker failed to start"),
            Self::QueueFull { capacity } => {
                write!(f, "UIA observer queue is full at capacity {capacity}")
            }
            Self::WrongSession { active, event } => write!(
                f,
                "UIA observer event belongs to session {event}, active observer session is {active}"
            ),
            Self::CommandChannelClosed => write!(f, "UIA observer command channel is closed"),
            Self::NativeInit(message) => write!(f, "UIA observer native init failed: {message}"),
            Self::Store(err) => write!(f, "{err}"),
            Self::FlushTimeout => write!(f, "UIA observer flush timed out"),
        }
    }
}

impl std::error::Error for UiaObserverError {}

impl From<SemanticEventStoreError> for UiaObserverError {
    fn from(value: SemanticEventStoreError) -> Self {
        Self::Store(value)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct UiaObserverStopReport {
    pub drained_event_count: usize,
    pub dropped_event_count: u32,
    pub duplicate_drop_count: u32,
    pub rate_limit_drop_count: u32,
    pub queue_overflow_count: u32,
    pub timeout_count: u32,
    pub restart_count: u32,
    pub polling_attempt_count: u32,
    pub write_error_count: u32,
}
