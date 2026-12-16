mod archive_engine;
mod bulk_install;
mod bulk_prepare;
mod conflicts;
mod dbpf;
mod delta;
mod diagnostics;
mod discovery;
mod download_inbox;
mod fingerprint;
mod game;
mod game_process;
mod installation_plan;
mod installation_rehearsal;
mod library;
mod live_installation;
mod mod_actions;
mod mod_install_transaction;
mod mods_gate;
mod mutation;
mod overview;
mod ownership;
mod privacy;
mod registry;
mod registry_downloads;
mod scanner;
mod setup_state;
mod source_bindings;
mod storage;
mod ts4script;
mod work_pool;

use std::{
    path::{Path, PathBuf},
    sync::Arc,
};

use serde::Serialize;

use conflicts::LocalConflictAnalysis;
use diagnostics::DiagnosticsSnapshot;
use discovery::DiscoverySnapshot;
use fingerprint::ExactDuplicateGroup;
use game::{
    GameContentHealthSnapshot, GameContentInstallation, GameContentSnapshot, InstallationCandidate,
    ManualInspection, ProviderUpdateCapability, ProviderUpdateSessionView,
    ProviderUpdateTargetKind,
};
use library::LibrarySnapshot;
use mutation::{ApplyUpdateRequest, UpdateTransactionView};
use overview::OverviewSnapshot;
use privacy::PrivacyPreferences;
use rusqlite::OptionalExtension;
use scanner::{ScanMode, ScanSummary, ScannerControl};
use tauri::{Emitter, Manager, State};

struct AppState {
    app_data_dir: PathBuf,
    database_path: PathBuf,
    scanner: Arc<ScannerControl>,
}

#[tauri::command]
fn health() -> &'static str {
    "ok"
}

#[tauri::command]
fn discover_sims_installations(
    state: State<'_, AppState>,
) -> Result<Vec<InstallationCandidate>, String> {
    setup_state::discover_users(&state.database_path)
}

#[tauri::command]
fn inspect_sims_installation(path: String) -> ManualInspection {
    game::inspect_manual_path(&PathBuf::from(path))
}

#[tauri::command]
fn select_sims_installation(
    state: State<'_, AppState>,
    path: String,
) -> Result<ManualInspection, String> {
    setup_state::select_user(&state.database_path, &PathBuf::from(path))
}

#[tauri::command]
fn get_onboarding_state(
    state: State<'_, AppState>,
) -> Result<setup_state::OnboardingState, String> {
    setup_state::onboarding_state(&state.database_path)
}

#[tauri::command]
fn mark_onboarding_seen(state: State<'_, AppState>) -> Result<(), String> {
    setup_state::mark_seen(&state.database_path)
}

#[tauri::command]
async fn refresh_game_content_inventory(
    state: State<'_, AppState>,
) -> Result<GameContentSnapshot, String> {
    let database_path = state.database_path.clone();

    tauri::async_runtime::spawn_blocking(move || {
        game::refresh_and_persist_game_content(&database_path)
    })
    .await
    .map_err(|error| format!("game content inventory worker failed: {error}"))?
}

#[tauri::command]
fn inspect_game_content_installation(path: String) -> Result<GameContentInstallation, String> {
    game::inspect_game_content_path(&PathBuf::from(path))
}

#[tauri::command]
async fn select_game_content_installation(
    state: State<'_, AppState>,
    path: String,
) -> Result<GameContentInstallation, String> {
    let database_path = state.database_path.clone();
    let selected_path = PathBuf::from(path);

    tauri::async_runtime::spawn_blocking(move || {
        game::persist_game_content_path(&database_path, &selected_path)
    })
    .await
    .map_err(|error| format!("game content selection worker failed: {error}"))?
}

#[tauri::command]
async fn get_game_content_health(
    state: State<'_, AppState>,
) -> Result<GameContentHealthSnapshot, String> {
    game::evaluate_game_content_health(&state.database_path).await
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProviderUpdateVerificationView {
    session: ProviderUpdateSessionView,
    game_content_health: GameContentHealthSnapshot,
    mod_scan: Option<ScanSummary>,
    mod_health: OverviewSnapshot,
}

#[tauri::command]
fn get_provider_update_capability(
    state: State<'_, AppState>,
) -> Result<ProviderUpdateCapability, String> {
    game::get_provider_update_capability(&state.database_path)
}

#[tauri::command]
fn start_game_content_provider_update(
    state: State<'_, AppState>,
    target_kind: ProviderUpdateTargetKind,
    target_id: String,
) -> Result<ProviderUpdateSessionView, String> {
    game::start_provider_update(&state.database_path, target_kind, &target_id)
}

#[tauri::command]
fn get_game_content_provider_update_session(
    state: State<'_, AppState>,
    session_id: i64,
) -> Result<ProviderUpdateSessionView, String> {
    game::get_provider_update_session(&state.database_path, session_id)
}

#[tauri::command]
fn get_pending_game_content_provider_update_session(
    state: State<'_, AppState>,
) -> Result<Option<ProviderUpdateSessionView>, String> {
    game::get_pending_provider_update_session(&state.database_path)
}

#[tauri::command]
async fn verify_game_content_provider_update(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    session_id: i64,
) -> Result<ProviderUpdateVerificationView, String> {
    game::begin_provider_update_verification(&state.database_path, session_id)?;

    let verification = async {
        let inventory_database_path = state.database_path.clone();
        let inventory = tauri::async_runtime::spawn_blocking(move || {
            game::refresh_and_persist_game_content(&inventory_database_path)
        })
        .await
        .map_err(|error| format!("game content inventory worker failed: {error}"))??;

        if inventory.installations.is_empty() {
            return Err(
                "The Sims 4 program installation could not be rediscovered after provider handoff."
                    .to_string(),
            );
        }

        let lookup_database_path = state.database_path.clone();
        let (program_version, mod_user_root) = tauri::async_runtime::spawn_blocking(move || {
            let connection =
                storage::open(&lookup_database_path).map_err(|error| error.to_string())?;
            let program_version =
                game::current_program_version_for_session(&connection, session_id)?;
            let mod_user_root = game::latest_mod_user_root(&connection)?;
            Ok::<_, String>((program_version, mod_user_root))
        })
        .await
        .map_err(|error| format!("post-update lookup worker failed: {error}"))??;

        let mod_scan = if let Some(mod_user_root) = mod_user_root {
            let scan_database_path = state.database_path.clone();
            let scanner = Arc::clone(&state.scanner);
            let app_for_scan = app.clone();

            let summary = tauri::async_runtime::spawn_blocking(move || {
                scanner::scan_path(
                    &scan_database_path,
                    &mod_user_root,
                    ScanMode::Incremental,
                    scanner.as_ref(),
                    |progress| {
                        let _ = app_for_scan.emit("scanner://progress", progress);
                    },
                )
                .map_err(|error| error.to_string())
            })
            .await
            .map_err(|error| format!("post-update Mods scan worker failed: {error}"))??;

            Some(summary)
        } else {
            None
        };

        if let Some(program_version) = program_version.as_deref() {
            let sync_database_path = state.database_path.clone();
            let version = program_version.to_string();
            tauri::async_runtime::spawn_blocking(move || {
                let connection =
                    storage::open(&sync_database_path).map_err(|error| error.to_string())?;
                game::sync_latest_mod_game_version(&connection, &version)
            })
            .await
            .map_err(|error| format!("game-version synchronization worker failed: {error}"))??;
        }

        let game_content_health = game::evaluate_game_content_health(&state.database_path).await?;

        let overview_database_path = state.database_path.clone();
        let local_overview = tauri::async_runtime::spawn_blocking(move || {
            overview::load_local_context(&overview_database_path).map_err(|error| error.to_string())
        })
        .await
        .map_err(|error| format!("post-update overview worker failed: {error}"))??;
        let mod_health = overview::build_snapshot(local_overview).await;

        Ok::<_, String>((game_content_health, mod_scan, mod_health))
    }
    .await;

    match verification {
        Ok((game_content_health, mod_scan, mod_health)) => {
            let session = game::complete_provider_update_verification(
                &state.database_path,
                session_id,
                &game_content_health,
            )?;

            Ok(ProviderUpdateVerificationView {
                session,
                game_content_health,
                mod_scan,
                mod_health,
            })
        }
        Err(error) => {
            let _ =
                game::fail_provider_update_verification(&state.database_path, session_id, &error);
            Err(error)
        }
    }
}

#[tauri::command]
async fn scan_sims_mods(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    path: String,
    mode: ScanMode,
) -> Result<ScanSummary, String> {
    let database_path = state.database_path.clone();
    let scanner = Arc::clone(&state.scanner);
    let selected_path = PathBuf::from(path);

    let scan_database_path = database_path.clone();
    let summary = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan_path(
            &scan_database_path,
            &selected_path,
            mode,
            scanner.as_ref(),
            |progress| {
                let _ = app.emit("scanner://progress", progress);
            },
        )
        .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("scanner worker failed: {error}"))??;

    let sync_database_path = database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let connection = storage::open(&sync_database_path).map_err(|error| error.to_string())?;
        if let Some(program_version) =
            game::latest_game_content_version(&connection).map_err(|error| error.to_string())?
        {
            game::sync_latest_mod_game_version(&connection, &program_version)?;
        }
        Ok::<(), String>(())
    })
    .await
    .map_err(|error| format!("game-version synchronization worker failed: {error}"))??;

    Ok(summary)
}

#[tauri::command]
fn cancel_mod_scan(state: State<'_, AppState>) -> bool {
    state.scanner.cancel()
}

#[tauri::command]
fn get_privacy_preferences(state: State<'_, AppState>) -> Result<PrivacyPreferences, String> {
    privacy::load_preferences(&state.database_path).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_diagnostic_telemetry_consent(
    state: State<'_, AppState>,
    enabled: bool,
) -> Result<PrivacyPreferences, String> {
    privacy::set_diagnostic_telemetry(&state.database_path, enabled)
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_discovery_recommendations(
    state: State<'_, AppState>,
) -> Result<DiscoverySnapshot, String> {
    Ok(discovery::load(&state.database_path).await)
}

#[tauri::command]
async fn analyze_latest_diagnostics(
    state: State<'_, AppState>,
) -> Result<DiagnosticsSnapshot, String> {
    let database_path = state.database_path.clone();
    let prepared = tauri::async_runtime::spawn_blocking(move || {
        diagnostics::prepare_latest(&database_path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("diagnostic preparation worker failed: {error}"))??;

    let Some(prepared) = prepared else {
        return Ok(diagnostics::empty_snapshot());
    };

    let mut snapshot = diagnostics::resolve_registry(prepared).await;
    let database_path = state.database_path.clone();

    tauri::async_runtime::spawn_blocking(move || {
        diagnostics::persist_snapshot(&database_path, &mut snapshot)
            .map_err(|error| error.to_string())?;
        Ok::<DiagnosticsSnapshot, String>(snapshot)
    })
    .await
    .map_err(|error| format!("diagnostic persistence worker failed: {error}"))?
}

#[tauri::command]
async fn apply_mod_update(
    state: State<'_, AppState>,
    request: ApplyUpdateRequest,
) -> Result<UpdateTransactionView, String> {
    mutation::apply_update(&state.database_path, &state.app_data_dir, request)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn rollback_mod_update(
    state: State<'_, AppState>,
    transaction_id: i64,
) -> Result<UpdateTransactionView, String> {
    mutation::rollback_update(&state.database_path, &state.app_data_dir, transaction_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn get_mod_update_transaction(
    state: State<'_, AppState>,
    transaction_id: i64,
) -> Result<UpdateTransactionView, String> {
    mutation::load_transaction(&state.database_path, transaction_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn scan_current_sims_mods(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    mode: ScanMode,
) -> Result<ScanSummary, String> {
    let lookup_database_path = state.database_path.clone();
    let selected_path = tauri::async_runtime::spawn_blocking(move || {
        overview::latest_installation_root(&lookup_database_path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("installation lookup worker failed: {error}"))??
    .ok_or_else(|| "no scanned Sims installation is available".to_string())?;

    let database_path = state.database_path.clone();
    let scanner = Arc::clone(&state.scanner);
    let scan_database_path = database_path.clone();

    let summary = tauri::async_runtime::spawn_blocking(move || {
        scanner::scan_path(
            &scan_database_path,
            &selected_path,
            mode,
            scanner.as_ref(),
            |progress| {
                let _ = app.emit("scanner://progress", progress);
            },
        )
        .map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("scanner worker failed: {error}"))??;

    tauri::async_runtime::spawn_blocking(move || {
        let connection = storage::open(&database_path).map_err(|error| error.to_string())?;
        if let Some(program_version) =
            game::latest_game_content_version(&connection).map_err(|error| error.to_string())?
        {
            game::sync_latest_mod_game_version(&connection, &program_version)?;
        }
        Ok::<(), String>(())
    })
    .await
    .map_err(|error| format!("game-version synchronization worker failed: {error}"))??;

    Ok(summary)
}

#[tauri::command]
async fn get_overview_snapshot(state: State<'_, AppState>) -> Result<OverviewSnapshot, String> {
    let database_path = state.database_path.clone();
    let local = tauri::async_runtime::spawn_blocking(move || {
        overview::load_local_context(&database_path).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| format!("overview worker failed: {error}"))??;

    Ok(overview::build_snapshot(local).await)
}

#[tauri::command]
async fn get_library_snapshot(state: State<'_, AppState>) -> Result<LibrarySnapshot, String> {
    let database_path = state.database_path.clone();

    let snapshot = tauri::async_runtime::spawn_blocking(move || library::load(&database_path))
        .await
        .map_err(|error| format!("library worker failed: {error}"))??;
    Ok(library::enrich(snapshot).await)
}

#[tauri::command]
async fn set_library_source_binding(
    state: State<'_, AppState>,
    request: source_bindings::SourceBindingRequest,
) -> Result<(), String> {
    let database_path = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || source_bindings::set(&database_path, request))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn save_ownership_manifest(
    state: State<'_, AppState>,
    request: ownership::SaveManifestRequest,
) -> Result<i64, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || ownership::save(&database, request))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn list_ownership_manifests(
    state: State<'_, AppState>,
    installation_id: i64,
) -> Result<Vec<ownership::OwnershipManifest>, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || ownership::list(&database, installation_id))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn remove_ownership_manifest(
    state: State<'_, AppState>,
    installation_id: i64,
    manifest_id: i64,
    revision: i64,
) -> Result<(), String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        ownership::remove(&database, installation_id, manifest_id, revision)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_registry_configuration(
    state: State<'_, AppState>,
) -> Result<registry::RegistryConfiguration, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let connection = storage::open(&database).map_err(|error| error.to_string())?;
        Ok(registry::configuration(&connection))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn set_registry_configuration(
    state: State<'_, AppState>,
    base_url: String,
) -> Result<registry::RegistryConfiguration, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let connection = storage::open(&database).map_err(|error| error.to_string())?;
        registry::save_configuration(&connection, &base_url)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn check_registry_connection(state: State<'_, AppState>) -> Result<(), String> {
    let config = get_registry_configuration(state).await?;
    let client =
        registry::RegistryClient::new(config.base_url).map_err(|error| error.to_string())?;
    client
        .check_ready()
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn list_download_inbox(
    state: State<'_, AppState>,
) -> Result<download_inbox::InboxSnapshot, String> {
    let root = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || download_inbox::list(&root))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn import_download_inbox(
    state: State<'_, AppState>,
    filename: String,
    size_bytes: u64,
    modified_ms: u64,
) -> Result<download_inbox::InboxEntry, String> {
    let root = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| download_inbox::import(&root, filename, size_bytes, modified_ms))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn fetch_download_inbox(
    state: State<'_, AppState>,
    filename: String,
    url: String,
    expected_sha256: Option<String>,
) -> Result<download_inbox::InboxEntry, String> {
    let root = state.app_data_dir.clone();
    download_inbox::download(&root, filename, url, expected_sha256).await
}

#[tauri::command]
async fn import_download_batch(
    state: State<'_, AppState>,
    requests: Vec<download_inbox::ImportRequest>,
) -> Result<Vec<download_inbox::ImportOutcome>, String> {
    let root = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || download_inbox::import_batch(&root, requests))
        .await
        .map_err(|error| error.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InspectionOutcome {
    inbox_id: String,
    inspection: Option<archive_engine::Inspection>,
    error: Option<String>,
}

#[tauri::command]
async fn inspect_download_batch(
    state: State<'_, AppState>,
    inbox_ids: Vec<String>,
) -> Result<Vec<InspectionOutcome>, String> {
    if inbox_ids.len() > 500 {
        return Err("archive_batch_limit".into());
    }
    let root = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::map(&inbox_ids, |id| {
            let (inspection, error) = match archive_engine::inspect(&root, id) {
                Ok(value) => (Some(value), None),
                Err(error) => (None, Some(error)),
            };
            InspectionOutcome {
                inbox_id: id.clone(),
                inspection,
                error,
            }
        })
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn preview_installation_plan(
    state: State<'_, AppState>,
    request: installation_plan::PlanRequest,
) -> Result<installation_plan::Plan, String> {
    let root = state.app_data_dir.clone();
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| installation_plan::preview(&database, &root, request))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn list_pending_mod_install_transactions(
    state: State<'_, AppState>,
) -> Result<Vec<mod_install_transaction::PendingTransaction>, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || mod_install_transaction::pending(&database))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn enqueue_bulk_manual(
    state: State<'_, AppState>,
    requests: Vec<bulk_prepare::ManualRequest>,
) -> Result<(), String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || bulk_prepare::enqueue_manual(&database, requests))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn enqueue_bulk_github(
    state: State<'_, AppState>,
    filename: String,
    url: String,
    sha256: String,
) -> Result<(), String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bulk_prepare::enqueue_github(&database, filename, url, sha256)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn enqueue_bulk_staged(
    state: State<'_, AppState>,
    inbox_ids: Vec<String>,
) -> Result<(), String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| bulk_prepare::enqueue_staged(&database, &app, inbox_ids))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn run_bulk_preparation(state: State<'_, AppState>) -> Result<(), String> {
    bulk_prepare::run(state.database_path.clone(), state.app_data_dir.clone()).await
}

#[tauri::command]
async fn list_bulk_preparation(
    state: State<'_, AppState>,
) -> Result<Vec<bulk_prepare::JobView>, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || bulk_prepare::list(&database))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn change_bulk_preparation(
    state: State<'_, AppState>,
    job_id: i64,
    action: String,
) -> Result<(), String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bulk_prepare::change_state(&database, job_id, &action)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_bulk_preparation_inspection(
    state: State<'_, AppState>,
    job_id: i64,
) -> Result<archive_engine::Inspection, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| bulk_prepare::inspection(&database, &app, job_id))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_local_library_snapshot(
    state: State<'_, AppState>,
) -> Result<library::LibrarySnapshot, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || library::load(&database))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn rehearse_installation_plan(
    state: State<'_, AppState>,
    request: installation_plan::PlanRequest,
) -> Result<installation_rehearsal::RehearsalResult, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        work_pool::local(|| installation_rehearsal::run(&database, &app, request))
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn check_game_process() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(game_process::status)
        .await
        .map_err(|error| error.to_string())
}

#[tauri::command]
async fn install_reviewed_mod(
    state: State<'_, AppState>,
    request: live_installation::InstallRequest,
) -> Result<live_installation::InstallResult, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        live_installation::install(&database, &app, request)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn recover_reviewed_mod(
    state: State<'_, AppState>,
    transaction_id: String,
    confirmed_game_closed: bool,
) -> Result<(), String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        live_installation::recover(&database, &app, &transaction_id, confirmed_game_closed)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn suggest_bulk_replacements(
    state: State<'_, AppState>,
    installation_id: i64,
    job_ids: Vec<i64>,
) -> Result<Vec<bulk_install::Suggestion>, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        bulk_install::suggestions(&database, &app, installation_id, job_ids)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn preview_bulk_replacements(
    state: State<'_, AppState>,
    requests: Vec<installation_plan::PlanRequest>,
) -> Result<Vec<bulk_install::PreviewOutcome>, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || bulk_install::previews(&database, &app, requests))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn install_bulk_replacements(
    state: State<'_, AppState>,
    requests: Vec<live_installation::InstallRequest>,
) -> Result<Vec<bulk_install::InstallOutcome>, String> {
    let database = state.database_path.clone();
    let app = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || bulk_install::install(&database, &app, requests))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn list_recommended_downloads(
    state: State<'_, AppState>,
    target_patch: Option<String>,
) -> Result<registry_downloads::OfferSnapshot, String> {
    registry_downloads::list(&state.database_path, target_patch.as_deref()).await
}

#[tauri::command]
async fn enqueue_recommended_downloads(
    state: State<'_, AppState>,
    request: registry_downloads::QueueRequest,
) -> Result<Vec<registry_downloads::QueueOutcome>, String> {
    registry_downloads::enqueue(&state.database_path, request).await
}

#[tauri::command]
async fn rescan_updated_installation(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    installation_id: i64,
) -> Result<ScanSummary, String> {
    let database = state.database_path.clone();
    let scanner = Arc::clone(&state.scanner);
    tauri::async_runtime::spawn_blocking(move || {
        let c = storage::open(&database).map_err(|error| error.to_string())?;
        let pending: bool = c.query_row(
            "SELECT EXISTS(SELECT 1 FROM mod_install_journal
             WHERE installation_id=?1 AND state IN ('prepared','applying','rolling_back','recovery_required'))",
            [installation_id],
            |row| row.get(0),
        ).map_err(|error| error.to_string())?;
        if pending {
            return Err("rescan_pending_recovery".into());
        }
        let (root, mods): (String, String) = c.query_row(
            "SELECT game_root, mods_root FROM installations WHERE id=?1",
            [installation_id],
            |row| Ok((row.get(0)?, row.get(1)?)),
        ).map_err(|error| error.to_string())?;
        drop(c);
        let path = PathBuf::from(root);
        match game::inspect_manual_path(&path) {
            ManualInspection::Available { installation }
                if installation.mods_available
                    && std::fs::canonicalize(&installation.mods_root).ok().is_some_and(|resolved| {
                        std::fs::canonicalize(&mods).ok().as_ref() == Some(&resolved)
                    }) => (),
            _ => return Err("rescan_installation_changed".into()),
        }
        scanner::scan_path(&database, &path, ScanMode::Incremental, scanner.as_ref(), |progress| {
            let _ = app.emit("scanner://progress", progress);
        }).map_err(|error| error.to_string())
    })
    .await
    .map_err(|error| error.to_string())?
}

fn installed_id(
    connection: &rusqlite::Connection,
    installation: &InstallationCandidate,
) -> Result<Option<i64>, String> {
    connection
        .query_row(
            "SELECT id
             FROM installations
             WHERE game_root = ?1 AND mods_root = ?2",
            (
                installation.root.to_string_lossy().to_string(),
                installation.mods_root.to_string_lossy().to_string(),
            ),
            |row| row.get::<_, i64>(0),
        )
        .optional()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn list_exact_duplicates(
    state: State<'_, AppState>,
    path: String,
) -> Result<Vec<ExactDuplicateGroup>, String> {
    let installation = match game::inspect_manual_path(&PathBuf::from(path)) {
        ManualInspection::Available { installation } => installation,
        ManualInspection::Unavailable { reason } => return Err(reason),
    };

    let connection = storage::open(&state.database_path).map_err(|error| error.to_string())?;
    let Some(installation_id) = installed_id(&connection, &installation)? else {
        return Ok(Vec::new());
    };

    fingerprint::exact_duplicate_groups(&connection, installation_id)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn analyze_local_conflicts(
    state: State<'_, AppState>,
    path: String,
) -> Result<LocalConflictAnalysis, String> {
    let installation = match game::inspect_manual_path(&PathBuf::from(path)) {
        ManualInspection::Available { installation } => installation,
        ManualInspection::Unavailable { reason } => return Err(reason),
    };

    let connection = storage::open(&state.database_path).map_err(|error| error.to_string())?;
    let Some(installation_id) = installed_id(&connection, &installation)? else {
        return Ok(LocalConflictAnalysis {
            exact_duplicates: Vec::new(),
            resource_overlaps: Vec::new(),
            aggregation: conflicts::ConflictAggregation::default(),
            parse_failures: Vec::new(),
            overlap_pairs_truncated: false,
        });
    };

    conflicts::analyze_installation(&connection, installation_id, &installation.mods_root)
        .map_err(|error| error.to_string())
}

fn resolve_mod_file_path(mods_root: &Path, relative_path: &str) -> Result<PathBuf, String> {
    let trimmed = relative_path.trim();
    if trimmed.is_empty() {
        return Err("invalid_relative_path".into());
    }
    let rel = Path::new(trimmed);
    for component in rel.components() {
        match component {
            std::path::Component::Normal(_) => {}
            _ => return Err("invalid_relative_path".into()),
        }
    }
    let canonical_root =
        std::fs::canonicalize(mods_root).map_err(|_| "mods_root_unavailable".to_string())?;
    let canonical_target = std::fs::canonicalize(canonical_root.join(rel))
        .map_err(|_| "mod_file_not_found".to_string())?;
    if !canonical_target.starts_with(&canonical_root) {
        return Err("path_outside_mods".into());
    }
    Ok(canonical_target)
}

#[tauri::command]
fn reveal_mod_file(state: State<'_, AppState>, relative_path: String) -> Result<(), String> {
    let connection = storage::open(&state.database_path).map_err(|error| error.to_string())?;
    let mods_root: String = connection
        .query_row(
            "SELECT mods_root FROM installations ORDER BY id DESC LIMIT 1",
            [],
            |row| row.get(0),
        )
        .map_err(|_| "installation_not_found".to_string())?;
    let target = resolve_mod_file_path(Path::new(&mods_root), &relative_path)?;

    #[cfg(target_os = "windows")]
    {
        let raw = target.to_string_lossy();
        let clean = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
        std::process::Command::new("explorer.exe")
            .arg(format!("/select,{clean}"))
            .spawn()
            .map_err(|error| format!("explorer_launch_failed: {error}"))?;
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = target;
        Err("reveal_unsupported_platform".into())
    }
}

#[tauri::command]
async fn toggle_mod_enabled(
    state: State<'_, AppState>,
    relative_path: String,
    enabled: bool,
) -> Result<mod_actions::ToggleModResult, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        mod_actions::toggle_mod_enabled(&database, &relative_path, enabled)
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn quarantine_duplicate_copies(
    state: State<'_, AppState>,
    keep_relative_path: String,
    remove_relative_paths: Vec<String>,
    expected_sha256: String,
) -> Result<mod_actions::QuarantineDuplicatesResult, String> {
    let database = state.database_path.clone();
    let app_data = state.app_data_dir.clone();
    tauri::async_runtime::spawn_blocking(move || {
        mod_actions::quarantine_duplicate_copies(
            &database,
            &app_data,
            &keep_relative_path,
            &remove_relative_paths,
            &expected_sha256,
        )
    })
    .await
    .map_err(|error| error.to_string())?
}

#[tauri::command]
async fn get_mod_thumbnail(
    state: State<'_, AppState>,
    relative_path: String,
) -> Result<Option<String>, String> {
    let database = state.database_path.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let lower = relative_path.trim().to_ascii_lowercase();
        if !lower.ends_with(".package") && !lower.ends_with(".package.disabled") {
            return Ok(None);
        }
        let connection = storage::open(&database).map_err(|error| error.to_string())?;
        let mods_root: String = connection
            .query_row(
                "SELECT mods_root FROM installations ORDER BY last_seen_at DESC, id DESC LIMIT 1",
                [],
                |row| row.get(0),
            )
            .map_err(|_| "installation_not_found".to_string())?;
        let target = mod_actions::resolve_confined_file(Path::new(&mods_root), &relative_path)?;
        dbpf::thumbnail::extract_thumbnail_data_uri(&target)
    })
    .await
    .map_err(|error| error.to_string())?
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir()?;
            let database_path = app_data_dir.join("sims-mod-health.sqlite3");
            storage::initialize(&database_path)?;
            mutation::recover_interrupted_transactions(&database_path)?;
            mod_install_transaction::mark_interrupted(&database_path)?;
            bulk_prepare::recover(&database_path)?;

            app.manage(AppState {
                app_data_dir,
                database_path,
                scanner: Arc::new(ScannerControl::default()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            health,
            discover_sims_installations,
            inspect_sims_installation,
            select_sims_installation,
            get_onboarding_state,
            mark_onboarding_seen,
            refresh_game_content_inventory,
            inspect_game_content_installation,
            select_game_content_installation,
            get_game_content_health,
            get_provider_update_capability,
            start_game_content_provider_update,
            get_game_content_provider_update_session,
            get_pending_game_content_provider_update_session,
            verify_game_content_provider_update,
            scan_sims_mods,
            scan_current_sims_mods,
            cancel_mod_scan,
            get_privacy_preferences,
            set_diagnostic_telemetry_consent,
            get_discovery_recommendations,
            analyze_latest_diagnostics,
            apply_mod_update,
            rollback_mod_update,
            get_mod_update_transaction,
            get_overview_snapshot,
            get_library_snapshot,
            get_local_library_snapshot,
            set_library_source_binding,
            save_ownership_manifest,
            list_ownership_manifests,
            remove_ownership_manifest,
            get_registry_configuration,
            set_registry_configuration,
            check_registry_connection,
            list_download_inbox,
            import_download_inbox,
            fetch_download_inbox,
            import_download_batch,
            inspect_download_batch,
            preview_installation_plan,
            rehearse_installation_plan,
            install_reviewed_mod,
            suggest_bulk_replacements,
            preview_bulk_replacements,
            install_bulk_replacements,
            rescan_updated_installation,
            recover_reviewed_mod,
            check_game_process,
            list_pending_mod_install_transactions,
            enqueue_bulk_manual,
            enqueue_bulk_github,
            list_recommended_downloads,
            enqueue_recommended_downloads,
            enqueue_bulk_staged,
            run_bulk_preparation,
            list_bulk_preparation,
            change_bulk_preparation,
            get_bulk_preparation_inspection,
            list_exact_duplicates,
            analyze_local_conflicts,
            reveal_mod_file,
            toggle_mod_enabled,
            quarantine_duplicate_copies,
            get_mod_thumbnail
        ])
        .run(tauri::generate_context!())
        .expect("error while running Tauri application");
}

#[cfg(test)]
mod reveal_tests {
    use super::resolve_mod_file_path;

    #[test]
    fn resolve_mod_file_rejects_traversal_and_resolves_inside_mods() {
        let dir = std::env::temp_dir().join(format!(
            "smh-reveal-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let sub = dir.join("Sub");
        std::fs::create_dir_all(&sub).unwrap();
        let file = sub.join("example.package");
        std::fs::write(&file, b"DBPF").unwrap();

        assert!(resolve_mod_file_path(&dir, "Sub/example.package").is_ok());
        assert!(resolve_mod_file_path(&dir, "../outside.package").is_err());
        assert!(resolve_mod_file_path(&dir, "").is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
