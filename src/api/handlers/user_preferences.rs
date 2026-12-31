use axum::{extract::State, Json};
use chrono::Utc;
use serde_json::{Map, Value};

use crate::{
    api::{auth::AuthContext, AppState},
    error::error::{ApiResponse, AppError},
};

const USER_PREFERENCES_DOC_KEY: &str = "userPreferences.json";
const USER_PREFERENCES_VERSION: i64 = 2;

fn merge_object_shallow(base: &mut Map<String, Value>, patch: &Map<String, Value>) {
    for (key, value) in patch {
        if value.is_null() {
            continue;
        }
        match (base.get_mut(key), value) {
            (Some(Value::Object(base_child)), Value::Object(patch_child)) => {
                for (child_k, child_v) in patch_child {
                    base_child.insert(child_k.clone(), child_v.clone());
                }
            }
            _ => {
                base.insert(key.clone(), value.clone());
            }
        }
    }
}

fn merge_profiles(base: &mut Map<String, Value>, patch: &Map<String, Value>) {
    for (profile_name, profile_val) in patch {
        let Some(patch_profile) = profile_val.as_object() else {
            continue;
        };
        let entry = base
            .entry(profile_name.clone())
            .or_insert_with(|| Value::Object(Map::new()));
        if !entry.is_object() {
            *entry = Value::Object(Map::new());
        }
        if let Some(base_profile) = entry.as_object_mut() {
            merge_object_shallow(base_profile, patch_profile);
        }
    }
}

pub fn merge_user_preferences(existing: Option<Value>, patch: Value, now_ms: i64) -> Value {
    let mut root = match existing {
        Some(Value::Object(map)) => map,
        _ => Map::new(),
    };

    if let Value::Object(patch_map) = patch {
        if let Some(Value::Object(shared_patch)) = patch_map.get("shared") {
            let shared_entry = root
                .entry("shared".to_string())
                .or_insert_with(|| Value::Object(Map::new()));
            if !shared_entry.is_object() {
                *shared_entry = Value::Object(Map::new());
            }
            if let Some(base_shared) = shared_entry.as_object_mut() {
                merge_object_shallow(base_shared, shared_patch);
            }
        }

        if let Some(Value::Object(profiles_patch)) = patch_map.get("profiles") {
            let profiles_entry = root
                .entry("profiles".to_string())
                .or_insert_with(|| Value::Object(Map::new()));
            if !profiles_entry.is_object() {
                *profiles_entry = Value::Object(Map::new());
            }
            if let Some(base_profiles) = profiles_entry.as_object_mut() {
                merge_profiles(base_profiles, profiles_patch);
            }
        }
    }

    root.insert("version".to_string(), Value::from(USER_PREFERENCES_VERSION));
    root.insert("updatedAt".to_string(), Value::from(now_ms));

    Value::Object(root)
}

pub async fn get_user_preferences(
    State(state): State<AppState>,
    auth: AuthContext,
) -> Result<Json<ApiResponse<Value>>, AppError> {
    let user_ns = match state
        .user_service
        .resolve_user_ns_with_override(auth.access_token(), auth.secure_key(), auth.user_ns())
        .await
    {
        Ok(ns) => ns,
        Err(_) => {
            return Ok(Json(ApiResponse::err_with_data(
                "请登录后使用",
                Value::String("NEED_LOGIN".to_string()),
            )))
        }
    };

    let value = state
        .json_document_service
        .get_value(&user_ns, USER_PREFERENCES_DOC_KEY)
        .await?;
    Ok(Json(ApiResponse::ok(value.unwrap_or(Value::Null))))
}

pub async fn save_user_preferences(
    State(state): State<AppState>,
    auth: AuthContext,
    Json(req): Json<Value>,
) -> Result<Json<ApiResponse<Value>>, AppError> {
    let user_ns = match state
        .user_service
        .resolve_user_ns_with_override(auth.access_token(), auth.secure_key(), auth.user_ns())
        .await
    {
        Ok(ns) => ns,
        Err(_) => {
            return Ok(Json(ApiResponse::err_with_data(
                "请登录后使用",
                Value::String("NEED_LOGIN".to_string()),
            )))
        }
    };

    let existing = state
        .json_document_service
        .get_value(&user_ns, USER_PREFERENCES_DOC_KEY)
        .await?;
    let merged = merge_user_preferences(existing, req, Utc::now().timestamp_millis());
    state
        .json_document_service
        .set_value(&user_ns, USER_PREFERENCES_DOC_KEY, &merged)
        .await?;
    Ok(Json(ApiResponse::ok(merged)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn merge_keeps_desktop_and_mobile_profiles_isolated() {
        let initial = merge_user_preferences(
            None,
            json!({
                "shared": {
                    "source": { "subscriptions": ["https://a.test/src.json"] },
                    "shelf": { "enabledUnreadBadgeBooks": ["book-1"] }
                },
                "profiles": {
                    "desktop": {
                        "theme": "light",
                        "shelf": { "layout": "grid", "sortBy": "recent" },
                        "reader": { "readConfig": { "fontSize": 22, "pageWidth": 900 }, "themeIndex": 0 }
                    }
                }
            }),
            1000,
        );

        let after_mobile = merge_user_preferences(
            Some(initial),
            json!({
                "profiles": {
                    "mobile": {
                        "theme": "dark",
                        "shelf": { "layout": "list", "sortBy": "updateTime" },
                        "reader": { "readConfig": { "fontSize": 18 }, "isNight": true }
                    }
                }
            }),
            2000,
        );

        assert_eq!(after_mobile["version"], 2);
        assert_eq!(after_mobile["updatedAt"], 2000);
        assert_eq!(after_mobile["profiles"]["desktop"]["theme"], "light");
        assert_eq!(after_mobile["profiles"]["desktop"]["shelf"]["layout"], "grid");
        assert_eq!(after_mobile["profiles"]["desktop"]["reader"]["readConfig"]["fontSize"], 22);
        assert_eq!(after_mobile["profiles"]["mobile"]["theme"], "dark");
        assert_eq!(after_mobile["profiles"]["mobile"]["shelf"]["sortBy"], "updateTime");
        assert_eq!(after_mobile["shared"]["source"]["subscriptions"][0], "https://a.test/src.json");
    }

    #[test]
    fn merge_updates_nested_module_fields_without_clobbering_siblings() {
        let existing = json!({
            "version": 2,
            "updatedAt": 1000,
            "shared": {
                "shelf": {
                    "enabledUnreadBadgeBooks": ["book-1"],
                    "enabledAiPanelBooks": ["book-2"]
                }
            },
            "profiles": {
                "desktop": {
                    "shelf": { "layout": "grid", "sortBy": "recent" },
                    "reader": { "readConfig": { "fontSize": 20 }, "themeIndex": 1, "isNight": false }
                }
            }
        });

        let updated = merge_user_preferences(
            Some(existing),
            json!({
                "shared": {
                    "shelf": {
                        "enabledUnreadBadgeBooks": ["book-1", "book-3"]
                    }
                },
                "profiles": {
                    "desktop": {
                        "shelf": { "layout": "card" }
                    }
                }
            }),
            3000,
        );

        assert_eq!(updated["shared"]["shelf"]["enabledUnreadBadgeBooks"], json!(["book-1", "book-3"]));
        assert_eq!(updated["shared"]["shelf"]["enabledAiPanelBooks"], json!(["book-2"]));
        assert_eq!(updated["profiles"]["desktop"]["shelf"]["layout"], "card");
        assert_eq!(updated["profiles"]["desktop"]["shelf"]["sortBy"], "recent");
        assert_eq!(updated["profiles"]["desktop"]["reader"]["themeIndex"], 1);
    }
}
