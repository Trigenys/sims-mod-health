# Bulk preparation queue — DEV-02.6 / #124

SQLite v13 persists manual intake, previously staged entries and explicit
public GitHub release downloads (expected SHA-256 required). Unique source
keys suppress repeated submissions of the same filename/size/timestamp,
or same GitHub link/hash/filename. Existing staged inbox IDs are not queued
twice. This is source-key deduplication, not cross-source content-addressed
deduplication; a file replaced with identical name/size/timestamp is not
detected by the key. Archive load verifies bytes again when reviewed.

Three async workers claim jobs transactionally; local import and archive
inspection use the existing shared two-slot native pool. Network concurrency
is at most three within this queue, not globally across legacy/direct
downloads. Each worker handles up to 500 jobs per invocation. Queue execution
is user-triggered, with per-job completion/error and durable inbox checkpoint.
Restart requeues interrupted running jobs, retains checkpointed inbox IDs,
and awaits user resume. A crash between publishing a staged file and recording
its ID can leave an orphan copy, so exactly-once intake is not claimed.
Retry failed jobs, pause/resume queued jobs; in-flight cancellation is not
implemented. A damaged checkpoint may need manual re-intake. No credentials,
signed URLs, arbitrary remote host, or provider bypass.

Health > Updates exposes enqueue selected files, enqueue existing staged
files, run, individual state/error, pause/resume/retry, and verified archive
review. Queue state polls every two seconds while mounted. Native GitHub
enqueue exists but is not yet connected to registry results or UI. The
ready_for_review state means prepared/inspected only, not compatible or
installed. No active Mods writes. Install plan authorization and transaction
activation remain gated by game/process exclusion, ownership, source and
dependency checks, Windows qualification and recovery UI. No automatic
CurseForge downloads, global disk reservations/quotas, content dedup, queue
cleanup, streamed per-byte progress, cross-process scheduler lease or
benchmark proof. The queue list currently returns latest 5000 rows.

CI: previous #134 Registry CI passed; frontend i18n guard flagged literal MiB
and rustfmt flagged 90 hunks. Candidate routes MiB through i18n and applies
all 90 previously logged hunks; new code still requires rustfmt and compilation.
Three queue tests authored (duplicate/claim, resume/failure/retry, source
policy), not run locally. No speedup claim or release authorization.
