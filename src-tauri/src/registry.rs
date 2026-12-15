use std::{
    error::Error,
    fmt::{Display, Formatter},
    time::Duration,
};

use reqwest::{redirect::Policy, Client, Url};
use rusqlite::{Connection, OptionalExtension};
use serde::{de::DeserializeOwned, Deserialize, Serialize};

const ARTIFACT_BATCH: usize = 100;
const HEALTH_BATCH: usize = 100;
const RELATIONSHIP_MAX: usize = 500;
const DEFAULT_REGISTRY_URL: &str = "";

#[derive(Debug, Clone, Serialize)]
pub(crate) struct RegistryFingerprintProbe {
    pub(crate) kind: String,
    pub(crate) value: String,
    pub(crate) algorithm_version: String,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct RegistryIdentityHints {
    pub(crate) creator: Option<String>,
    pub(crate) mod_name: Option<String>,
    pub(crate) version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub(crate) struct RegistryArtifactProbe {
    pub(crate) client_ref: String,
    pub(crate) artifact_kind: Option<String>,
    pub(crate) filename: Option<String>,
    pub(crate) size_bytes: Option<i64>,
    pub(crate) identity_hints: Option<RegistryIdentityHints>,
    pub(crate) fingerprints: Vec<RegistryFingerprintProbe>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct ArtifactMatch {
    pub(crate) artifact_id: String,
    pub(crate) release_id: String,
    pub(crate) mod_id: String,
    pub(crate) confidence: String,
    pub(crate) deterministic: bool,
    pub(crate) mod_name: Option<String>,
    pub(crate) creator_name: Option<String>,
    pub(crate) release_version: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct ArtifactResolution {
    pub(crate) client_ref: String,
    pub(crate) status: String,
    pub(crate) selected_artifact_id: Option<String>,
    pub(crate) matches: Vec<ArtifactMatch>,
}

#[derive(Debug, Deserialize)]
struct ResolveResponse {
    artifacts: Vec<ArtifactResolution>,
}

#[derive(Debug, Clone, Deserialize, Serialize, Default)]
pub(crate) struct UpdateAssessment {
    pub(crate) available: bool,
    pub(crate) target_version: Option<String>,
    pub(crate) target_compatibility_state: Option<String>,
    pub(crate) target_disputed: bool,
    pub(crate) latest_release_id: Option<String>,
    pub(crate) latest_version: Option<String>,
    pub(crate) recommended_release_id: Option<String>,
    pub(crate) recommended_version: Option<String>,
    pub(crate) recommended_action: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct HealthAssessment {
    pub(crate) release_id: String,
    pub(crate) mod_id: String,
    pub(crate) state: String,
    pub(crate) compatibility_state: String,
    pub(crate) disputed: bool,
    pub(crate) reason: String,
    pub(crate) update: UpdateAssessment,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct DownloadOffer {
    pub(crate) installed_release_id: String,
    pub(crate) release_id: String,
    pub(crate) mod_id: String,
    pub(crate) artifact_id: String,
    pub(crate) filename: String,
    pub(crate) source_url: String,
    pub(crate) sha256: String,
    pub(crate) version: String,
}

#[derive(Debug, Deserialize)]
struct DownloadOffers {
    patch_version: String,
    offers: Vec<DownloadOffer>,
}

#[derive(Debug, Deserialize)]
struct HealthResponse {
    patch_version: String,
    platform: String,
    items: Vec<HealthAssessment>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct DependencyFinding {
    pub(crate) rule_id: String,
    pub(crate) required_by_release_id: String,
    pub(crate) status: String,
    pub(crate) action: String,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct KnownIncompatibilityFinding {
    pub(crate) rule_id: String,
    pub(crate) left_release_id: String,
    pub(crate) right_release_id: String,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct ReverseDependencyUsage {
    pub(crate) dependency_release_id: String,
    pub(crate) used_by_count: usize,
    pub(crate) used_by_release_ids: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub(crate) struct RelationshipResponse {
    pub(crate) dependency_findings: Vec<DependencyFinding>,
    pub(crate) known_incompatibilities: Vec<KnownIncompatibilityFinding>,
    pub(crate) reverse_usage: Vec<ReverseDependencyUsage>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct DiscoveryReason {
    pub(crate) because_mod_id: String,
    pub(crate) because_mod_name: String,
    pub(crate) shared_categories: Vec<String>,
    pub(crate) shared_features: Vec<String>,
    pub(crate) explanation: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct DiscoveryRecommendation {
    pub(crate) mod_id: String,
    pub(crate) release_id: String,
    pub(crate) name: String,
    pub(crate) creator_name: String,
    pub(crate) categories: Vec<String>,
    pub(crate) features: Vec<String>,
    pub(crate) score: i64,
    pub(crate) reason: DiscoveryReason,
}

#[derive(Debug, Deserialize)]
struct DiscoveryResponse {
    recommendations: Vec<DiscoveryRecommendation>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct RegistryManifestFingerprint {
    pub(crate) relative_path: String,
    pub(crate) sha256: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct RegistryGameBuildManifestEntry {
    pub(crate) version: String,
    pub(crate) released_at: Option<String>,
    pub(crate) fingerprints: Vec<RegistryManifestFingerprint>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct RegistryPackManifestEntry {
    pub(crate) code: String,
    pub(crate) pack_kind: String,
    pub(crate) min_game_version: Option<String>,
    pub(crate) released_at: Option<String>,
    pub(crate) expected_fingerprints: Vec<RegistryManifestFingerprint>,
    pub(crate) evidence_source: String,
    pub(crate) evidence_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub(crate) struct RegistryGameContentManifest {
    pub(crate) schema_version: u32,
    pub(crate) manifest_version: String,
    pub(crate) source_identity: String,
    pub(crate) source_url: Option<String>,
    pub(crate) retrieved_at: String,
    pub(crate) expires_at: Option<String>,
    pub(crate) checksum_sha256: Option<String>,
    pub(crate) signature: Option<String>,
    pub(crate) latest_game_build: String,
    pub(crate) game_builds: Vec<RegistryGameBuildManifestEntry>,
    pub(crate) packs: Vec<RegistryPackManifestEntry>,
}

#[derive(Debug)]
pub(crate) enum RegistryError {
    Transport(reqwest::Error),
    InvalidConfiguration,
    InvalidResponse,
    Unavailable,
    Status { status: u16, body: String },
    UnsafeRelationshipBatch { count: usize, maximum: usize },
}

impl RegistryError {
    pub(crate) fn is_transport(&self) -> bool {
        matches!(self, Self::Transport(error) if error.is_connect() || error.is_timeout())
            || matches!(self, Self::Unavailable | Self::Status { status: 503, .. })
    }
}

impl Display for RegistryError {
    fn fmt(&self, formatter: &mut Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Transport(_) => write!(formatter, "registry request failed"),
            Self::InvalidConfiguration => write!(formatter, "registry_not_configured_or_invalid"),
            Self::InvalidResponse => write!(formatter, "registry_response_scope_mismatch"),
            Self::Unavailable => write!(formatter, "registry_not_ready"),
            Self::Status { status, .. } => {
                write!(formatter, "registry returned HTTP {status}")
            }
            Self::UnsafeRelationshipBatch { count, maximum } => write!(
                formatter,
                "relationship analysis requires one complete installed set; {count} releases exceeds the safe limit of {maximum}"
            ),
        }
    }
}

impl Error for RegistryError {
    fn source(&self) -> Option<&(dyn Error + 'static)> {
        match self {
            Self::Transport(error) => Some(error),
            Self::Status { .. }
            | Self::UnsafeRelationshipBatch { .. }
            | Self::InvalidConfiguration
            | Self::InvalidResponse
            | Self::Unavailable => None,
        }
    }
}

impl From<reqwest::Error> for RegistryError {
    fn from(value: reqwest::Error) -> Self {
        Self::Transport(value)
    }
}

#[derive(Clone)]
pub(crate) struct RegistryClient {
    base_url: String,
    client: Client,
}

impl RegistryClient {
    pub(crate) fn new(base_url: String) -> Result<Self, RegistryError> {
        let base_url = validate_registry_url(&base_url)?;
        let client = Client::builder()
            .timeout(Duration::from_secs(7))
            .redirect(Policy::none())
            .build()?;

        Ok(Self { base_url, client })
    }

    pub(crate) async fn check_ready(&self) -> Result<(), RegistryError> {
        #[derive(Deserialize)]
        struct Readiness {
            status: String,
        }
        let response: Readiness = self.get_json("/ready").await?;
        if response.status != "ready" {
            return Err(RegistryError::Unavailable);
        }
        Ok(())
    }

    pub(crate) async fn fetch_game_content_manifest(
        &self,
    ) -> Result<RegistryGameContentManifest, RegistryError> {
        self.get_json("/v1/game-content/manifest").await
    }

    pub(crate) async fn resolve_artifacts(
        &self,
        probes: &[RegistryArtifactProbe],
    ) -> Result<Vec<ArtifactResolution>, RegistryError> {
        let mut resolutions = Vec::new();

        for chunk in probes.chunks(ARTIFACT_BATCH) {
            #[derive(Serialize)]
            struct ResolveRequest<'a> {
                artifacts: &'a [RegistryArtifactProbe],
            }

            let response: ResolveResponse = self
                .post_json(
                    "/v1/artifacts/resolve",
                    &ResolveRequest { artifacts: chunk },
                )
                .await?;
            resolutions.extend(response.artifacts);
        }

        Ok(resolutions)
    }

    pub(crate) async fn evaluate_health(
        &self,
        patch_version: &str,
        release_ids: &[String],
    ) -> Result<Vec<HealthAssessment>, RegistryError> {
        let mut items = Vec::new();

        for chunk in release_ids.chunks(HEALTH_BATCH) {
            #[derive(Serialize)]
            struct HealthRequest<'a> {
                patch_version: &'a str,
                platform: &'static str,
                installed_release_ids: &'a [String],
            }

            let response: HealthResponse = self
                .post_json(
                    "/v1/health/evaluate",
                    &HealthRequest {
                        patch_version,
                        platform: "windows",
                        installed_release_ids: chunk,
                    },
                )
                .await?;
            if response.patch_version != patch_version || response.platform != "windows" {
                return Err(RegistryError::InvalidResponse);
            }
            items.extend(response.items);
        }

        Ok(items)
    }

    pub(crate) async fn recommended_downloads(
        &self,
        patch_version: &str,
        release_ids: &[String],
    ) -> Result<Vec<DownloadOffer>, RegistryError> {
        let mut offers = Vec::new();
        for chunk in release_ids.chunks(HEALTH_BATCH) {
            #[derive(Serialize)]
            struct Request<'a> {
                patch_version: &'a str,
                platform: &'static str,
                installed_release_ids: &'a [String],
            }
            let response: DownloadOffers = self
                .post_json(
                    "/v1/health/downloads",
                    &Request {
                        patch_version,
                        platform: "windows",
                        installed_release_ids: chunk,
                    },
                )
                .await?;
            if response.patch_version != patch_version
                || response.offers.len() > 500
                || response
                    .offers
                    .iter()
                    .any(|offer| !chunk.contains(&offer.installed_release_id))
            {
                return Err(RegistryError::InvalidResponse);
            }
            offers.extend(response.offers);
        }
        Ok(offers)
    }

    pub(crate) async fn recommend_discovery(
        &self,
        patch_version: &str,
        release_ids: &[String],
        limit: usize,
    ) -> Result<Vec<DiscoveryRecommendation>, RegistryError> {
        #[derive(Serialize)]
        struct DiscoveryRequest<'a> {
            patch_version: &'a str,
            platform: &'static str,
            installed_release_ids: &'a [String],
            limit: usize,
        }

        let response: DiscoveryResponse = self
            .post_json(
                "/v1/discovery/recommend",
                &DiscoveryRequest {
                    patch_version,
                    platform: "windows",
                    installed_release_ids: release_ids,
                    limit,
                },
            )
            .await?;

        Ok(response.recommendations)
    }

    pub(crate) async fn evaluate_relationships(
        &self,
        release_ids: &[String],
    ) -> Result<RelationshipResponse, RegistryError> {
        validate_relationship_set_size(release_ids.len())?;

        #[derive(Serialize)]
        struct RelationshipRequest<'a> {
            installed_release_ids: &'a [String],
        }

        self.post_json(
            "/v1/health/relationships/evaluate",
            &RelationshipRequest {
                installed_release_ids: release_ids,
            },
        )
        .await
    }

    async fn get_json<Response>(&self, path: &str) -> Result<Response, RegistryError>
    where
        Response: DeserializeOwned,
    {
        let response = self
            .client
            .get(format!("{}{}", self.base_url, path))
            .send()
            .await?;

        let status = response.status();
        if !status.is_success() {
            let body = String::new();
            return Err(RegistryError::Status {
                status: status.as_u16(),
                body,
            });
        }

        Ok(response.json::<Response>().await?)
    }

    async fn post_json<Request, Response>(
        &self,
        path: &str,
        request: &Request,
    ) -> Result<Response, RegistryError>
    where
        Request: Serialize + ?Sized,
        Response: DeserializeOwned,
    {
        let response = self
            .client
            .post(format!("{}{}", self.base_url, path))
            .json(request)
            .send()
            .await?;

        let status = response.status();
        if !status.is_success() {
            let body = String::new();
            return Err(RegistryError::Status {
                status: status.as_u16(),
                body,
            });
        }

        Ok(response.json::<Response>().await?)
    }
}

fn validate_registry_url(value: &str) -> Result<String, RegistryError> {
    let url = Url::parse(value.trim()).map_err(|_| RegistryError::InvalidConfiguration)?;
    let explicit_loopback = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || (url.scheme() == "http" && explicit_loopback))
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(RegistryError::InvalidConfiguration);
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

pub(crate) fn configured_registry_url(connection: &Connection) -> String {
    if let Ok(value) = std::env::var("SIMS_MOD_HEALTH_REGISTRY_URL") {
        if !value.trim().is_empty() {
            return value;
        }
    }

    let preference = connection
        .query_row(
            "SELECT value_json FROM preferences WHERE key = 'registry.base_url'",
            [],
            |row| row.get::<_, String>(0),
        )
        .optional()
        .ok()
        .flatten();

    preference
        .and_then(|value| serde_json::from_str::<String>(&value).ok())
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| DEFAULT_REGISTRY_URL.to_string())
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RegistryConfiguration {
    pub(crate) base_url: String,
    pub(crate) environment_override: bool,
}

pub(crate) fn configuration(connection: &Connection) -> RegistryConfiguration {
    let environment_override = std::env::var("SIMS_MOD_HEALTH_REGISTRY_URL")
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false);
    // Do not display malformed endpoint strings, which might contain credentials.
    let base_url = validate_registry_url(&configured_registry_url(connection)).unwrap_or_default();
    RegistryConfiguration {
        base_url,
        environment_override,
    }
}

pub(crate) fn save_configuration(
    connection: &Connection,
    value: &str,
) -> Result<RegistryConfiguration, String> {
    if configuration(connection).environment_override {
        return Err("registry_environment_override".into());
    }
    if value.trim().is_empty() {
        connection
            .execute(
                "DELETE FROM preferences WHERE key = 'registry.base_url'",
                [],
            )
            .map_err(|error| error.to_string())?;
    } else {
        let url = validate_registry_url(value).map_err(|error| error.to_string())?;
        let encoded = serde_json::to_string(&url).map_err(|error| error.to_string())?;
        connection
            .execute(
                "INSERT INTO preferences (key, value_json, updated_at)
                 VALUES ('registry.base_url', ?1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                 ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json,
                    updated_at = excluded.updated_at",
                [encoded],
            )
            .map_err(|error| error.to_string())?;
    }
    Ok(configuration(connection))
}

fn validate_relationship_set_size(count: usize) -> Result<(), RegistryError> {
    if count > RELATIONSHIP_MAX {
        return Err(RegistryError::UnsafeRelationshipBatch {
            count,
            maximum: RELATIONSHIP_MAX,
        });
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn relationship_graph_is_never_split_across_unsafe_batches() {
        let error = validate_relationship_set_size(RELATIONSHIP_MAX + 1)
            .expect_err("oversized relationship set must fail before network access");

        assert!(matches!(
            error,
            RegistryError::UnsafeRelationshipBatch {
                count,
                maximum: RELATIONSHIP_MAX
            } if count == RELATIONSHIP_MAX + 1
        ));
    }
}

#[cfg(test)]
mod probe_contract_tests {
    use super::*;

    #[test]
    fn registry_probe_serializes_strict_snake_case_contract() {
        let probe = RegistryArtifactProbe {
            client_ref: "1".into(),
            artifact_kind: Some("package".into()),
            filename: Some("mod.package".into()),
            size_bytes: Some(12),
            identity_hints: Some(RegistryIdentityHints {
                creator: Some("Creator".into()),
                mod_name: None,
                version: None,
            }),
            fingerprints: vec![RegistryFingerprintProbe {
                kind: "sha256".into(),
                value: "abc".into(),
                algorithm_version: "sha256-v1".into(),
            }],
        };
        let json = serde_json::to_value(probe).unwrap();
        assert_eq!(json["client_ref"], "1");
        assert_eq!(json["identity_hints"]["creator"], "Creator");
        assert_eq!(json["fingerprints"][0]["algorithm_version"], "sha256-v1");
        assert!(json.get("clientRef").is_none());
    }
}

#[cfg(test)]
mod endpoint_tests {
    use super::*;

    #[test]
    fn rejects_missing_or_insecure_remote_endpoint_and_embedded_secrets() {
        for value in [
            "",
            "http://example.com",
            "https://user:password@example.com",
            "https://example.com?token=secret",
            "https://example.com#fragment",
            "file:///tmp/registry",
        ] {
            assert!(validate_registry_url(value).is_err());
        }
        assert_eq!(
            validate_registry_url("https://registry.example.com/").unwrap(),
            "https://registry.example.com"
        );
        assert!(validate_registry_url("http://127.0.0.1:8000").is_ok());
    }
}
