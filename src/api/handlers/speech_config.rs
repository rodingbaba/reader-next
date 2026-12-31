use axum::{extract::State, Json};
use serde_json::Value;

use crate::{
    api::{auth::AuthContext, AppState},
    error::error::{ApiResponse, AppError},
};

pub async fn get_speech_config(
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
        .get_value(&user_ns, "speechConfig.json")
        .await?;
    Ok(Json(ApiResponse::ok(value.unwrap_or(Value::Null))))
}

pub async fn save_speech_config(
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
    state
        .json_document_service
        .set_value(&user_ns, "speechConfig.json", &req)
        .await?;
    Ok(Json(ApiResponse::ok(Value::Null)))
}
