//! Source discovery only; a compatible release is not an install authorization.
use std::{
    collections::{BTreeMap, BTreeSet},
    path::Path,
};

use serde::{Deserialize, Serialize};

use crate::{
    bulk_prepare, library,
    registry::{configured_registry_url, DownloadOffer, RegistryClient},
    storage,
};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OfferView {
    installed_release_id: String,
    release_id: String,
    artifact_id: String,
    mod_name: String,
    version: String,
    filename: String,
    source_url: String,
    sha256: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OfferSnapshot {
    installation_id: i64,
    patch_version: String,
    installed_patch: Option<String>,
    offers: Vec<OfferView>,
    recommended_mods: usize,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Selection {
    artifact_id: String,
    release_id: String,
    sha256: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueueRequest {
    installation_id: i64,
    patch_version: String,
    #[serde(default)]
    target_patch: Option<String>,
    selections: Vec<Selection>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct QueueOutcome {
    artifact_id: String,
    queued: bool,
    error: Option<String>,
}

fn error(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn eligible(offer: &DownloadOffer, mod_id: &str, recommended: &str, version: &str) -> bool {
    offer.mod_id == mod_id
        && offer.release_id == recommended
        && offer.version == version
        && offer.sha256.len() == 64
        && offer
            .sha256
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
        && crate::download_inbox::valid_name(&offer.filename)
}

fn normalize_target(value: &str) -> Result<String, String> {
    let value = value.trim();
    if value.len() > 48
        || value.split('.').count() != 4
        || !value.split('.').all(|part| {
            !part.is_empty()
                && part.bytes().all(|b| b.is_ascii_digit())
                && part.parse::<u32>().is_ok()
        })
    {
        return Err("registry_download_invalid_target_patch".into());
    }
    Ok(value
        .split('.')
        .map(|part| part.parse::<u32>().unwrap().to_string())
        .collect::<Vec<_>>()
        .join("."))
}

pub(crate) async fn list(db: &Path, target_patch: Option<&str>) -> Result<OfferSnapshot, String> {
    let target_patch = target_patch.map(normalize_target).transpose()?;
    let path = db.to_path_buf();
    let (snapshot, url) = tauri::async_runtime::spawn_blocking(move || {
        let c = storage::open(&path).map_err(error)?;
        let url = configured_registry_url(&c);
        Ok::<_, String>((library::load(&path)?, url))
    })
    .await
    .map_err(error)??;
    let client = RegistryClient::new(url).map_err(error)?;
    client.check_ready().await.map_err(error)?;
    let snapshot = library::enrich_for_patch(snapshot, target_patch.as_deref()).await;
    if matches!(snapshot.registry_state.as_str(), "offline" | "failure") {
        return Err("registry_download_identity_unavailable".into());
    }
    let installation_id = snapshot
        .installation_id
        .ok_or("registry_download_no_installation")?;
    let installed_patch = snapshot.game_version.clone();
    let patch = target_patch
        .or(snapshot.game_version)
        .ok_or("registry_download_no_patch")?;
    let mut releases_by_mod: BTreeMap<String, BTreeSet<String>> = BTreeMap::new();
    for item in &snapshot.items {
        if item.identity_status == "exact" {
            if let Some(identity) = &item.identity {
                releases_by_mod
                    .entry(identity.mod_id.clone())
                    .or_default()
                    .insert(identity.release_id.clone());
            }
        }
    }
    let mut selected = BTreeMap::new();
    for item in &snapshot.items {
        let (Some(identity), Some(health)) = (&item.identity, &item.health) else {
            continue;
        };
        if !item.enabled
            || item.identity_status != "exact"
            || !identity.deterministic
            || identity.confidence != "exact"
            || health.mod_id != identity.mod_id
            || health.release_id != identity.release_id
            || releases_by_mod.get(&identity.mod_id).map(BTreeSet::len) != Some(1)
        {
            continue;
        }
        let (Some(recommended), Some(version)) = (
            &health.update.recommended_release_id,
            &health.update.recommended_version,
        ) else {
            continue;
        };
        if recommended == &identity.release_id {
            continue;
        }
        selected.insert(
            identity.release_id.clone(),
            (
                identity.mod_id.clone(),
                recommended.clone(),
                version.clone(),
                identity
                    .mod_name
                    .clone()
                    .unwrap_or_else(|| item.relative_path.clone()),
            ),
        );
    }
    let ids = selected.keys().cloned().collect::<Vec<_>>();
    let recommended_mods = ids.len();
    let mut seen = BTreeSet::new();
    let mut offers = Vec::new();
    for offer in client
        .recommended_downloads(&patch, &ids)
        .await
        .map_err(error)?
    {
        let Some((mod_id, release, version, name)) = selected.get(&offer.installed_release_id)
        else {
            continue;
        };
        if !eligible(&offer, mod_id, release, version) || !seen.insert(offer.artifact_id.clone()) {
            continue;
        }
        offers.push(OfferView {
            installed_release_id: offer.installed_release_id,
            release_id: offer.release_id,
            artifact_id: offer.artifact_id,
            mod_name: name.clone(),
            version: offer.version,
            filename: offer.filename,
            source_url: offer.source_url,
            sha256: offer.sha256,
        });
    }
    Ok(OfferSnapshot {
        installation_id,
        patch_version: patch,
        installed_patch,
        offers,
        recommended_mods,
    })
}

pub(crate) async fn enqueue(db: &Path, request: QueueRequest) -> Result<Vec<QueueOutcome>, String> {
    if request.selections.is_empty() || request.selections.len() > 500 {
        return Err("registry_download_batch_limit".into());
    }
    let snapshot = list(db, request.target_patch.as_deref()).await?;
    if snapshot.installation_id != request.installation_id
        || snapshot.patch_version != request.patch_version
    {
        return Err("registry_download_scope_changed".into());
    }
    let mut seen = BTreeSet::new();
    let mut outcomes = Vec::new();
    for selection in request.selections {
        if !seen.insert(selection.artifact_id.clone()) {
            continue;
        }
        let result = match snapshot.offers.iter().find(|offer| {
            offer.artifact_id == selection.artifact_id
                && offer.release_id == selection.release_id
                && offer.sha256 == selection.sha256
        }) {
            Some(offer) => bulk_prepare::enqueue_github_scoped(
                db,
                offer.filename.clone(),
                offer.source_url.clone(),
                offer.sha256.clone(),
                Some((snapshot.installation_id, &snapshot.patch_version)),
            ),
            None => Err("registry_download_offer_changed".into()),
        };
        outcomes.push(QueueOutcome {
            artifact_id: selection.artifact_id,
            queued: result.is_ok(),
            error: result.err(),
        });
    }
    Ok(outcomes)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn offer_must_match_exact_recommended_identity() {
        let offer = DownloadOffer {
            installed_release_id: "old".into(),
            release_id: "new".into(),
            mod_id: "mod".into(),
            artifact_id: "asset".into(),
            filename: "mod.zip".into(),
            source_url: "https://github.com/o/r/releases/download/v/mod.zip".into(),
            sha256: "a".repeat(64),
            version: "2".into(),
        };
        assert!(eligible(&offer, "mod", "new", "2"));
        assert!(!eligible(&offer, "other", "new", "2"));
        assert!(!eligible(&offer, "mod", "latest", "2"));
        assert!(!eligible(&offer, "mod", "new", "3"));
    }

    #[test]
    fn target_patch_must_be_an_exact_four_component_version() {
        assert_eq!(
            normalize_target("01.128.090.1030").unwrap(),
            "1.128.90.1030"
        );
        for invalid in [
            "latest",
            "1.128",
            "1.128.x.1030",
            "1.2.3.4.5",
            "1.2.3.-1",
            "1.2.3.4294967296",
        ] {
            assert!(normalize_target(invalid).is_err());
        }
    }

}
