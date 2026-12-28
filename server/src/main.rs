use axum::{
    Json, Router,
    extract::{Extension, State, Request},
    http::{HeaderValue, StatusCode, header::{COOKIE, SET_COOKIE}},
    middleware::{self, Next},
    response::Response,
    routing::{get, post},
};
use hnu_query::{
    cas::{login::{AccountIssue, CasToken}, tfa::{SMSResult, TFAToken, VerifyResult}},
    hdjw::{self, login::HdjwToken},
    xgxt::{self, login::XgxtToken},
};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, net::SocketAddr, sync::Arc, time::{Duration, Instant}};
use tokio::sync::Mutex;
use tower_http::services::ServeDir;
use uuid::Uuid;

const SESSION_COOKIE: &str = "hnu_simulator_session";
const SESSION_TTL: Duration = Duration::from_secs(60 * 30);

#[derive(Clone)]
struct AppState {
    sessions: Arc<Mutex<HashMap<String, Session>>>,
}

struct Session {
    expires_at: Instant,
    student_id: String,
    cas: Option<CasToken>,
    tfa: Option<TFAToken>,
}

#[derive(Deserialize)]
struct LoginRequest {
    student_id: String,
    password: String,
}

#[derive(Deserialize)]
struct VerifyRequest {
    code: String,
}

#[derive(Deserialize)]
struct TermRequest {
    xn: Option<u16>,
    xq: Option<u8>,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "snake_case")]
enum LoginResponse {
    LoggedIn { student_id: String },
    TfaRequired { phone: String },
}

#[derive(Serialize)]
struct MessageResponse {
    message: String,
}

#[derive(Serialize)]
struct ApiError {
    error: String,
}

#[derive(Serialize)]
struct StudentData {
    student_id: String,
    personal_info: serde_json::Value,
    grades: serde_json::Value,
    class_table: serde_json::Value,
    plan: Option<serde_json::Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    notice: Option<String>,
}

#[derive(Deserialize)]
struct PlanCatalog {
    plans: Vec<PlanRule>,
}

#[derive(Deserialize)]
struct PlanRule {
    version: String,
    #[serde(rename = "majorCodes")]
    major_codes: Vec<String>,
    #[serde(rename = "majorNames")]
    major_names: Vec<String>,
    #[serde(rename = "requiredCredits")]
    required_credits: f32,
    categories: Vec<PlanCategory>,
    source: String,
}

#[derive(Serialize, Deserialize)]
struct PlanCategory {
    name: String,
    required: f32,
}

#[tokio::main]
async fn main() {
    let state = AppState { sessions: Arc::new(Mutex::new(HashMap::new())) };
    let api = Router::new()
        .route("/api/session", get(session))
        .route("/api/auth/login", post(login))
        .route("/api/auth/tfa/send", post(send_tfa))
        .route("/api/auth/tfa/verify", post(verify_tfa))
        .route("/api/auth/logout", post(logout))
        .route("/api/student", post(student_data))
        .layer(middleware::from_fn_with_state(state.clone(), load_session))
        .with_state(state.clone());
    let app = api.merge(Router::new().fallback_service(ServeDir::new(".")));
    let address: SocketAddr = "127.0.0.1:4173".parse().expect("valid address");
    println!("HNU simulator server: http://{address}");
    let listener = tokio::net::TcpListener::bind(address).await.expect("bind server");
    axum::serve(listener, app).await.expect("serve application");
}

async fn load_session(State(state): State<AppState>, mut request: Request, next: Next) -> Response {
    let session_id = request.headers().get(COOKIE).and_then(|value| value.to_str().ok()).and_then(parse_session_cookie).map(str::to_owned);
    if let Some(session_id) = session_id {
        let mut sessions = state.sessions.lock().await;
        sessions.retain(|_, session| session.expires_at > Instant::now());
        if sessions.contains_key(&session_id) {
            request.extensions_mut().insert(SessionId(session_id));
        }
    }
    next.run(request).await
}

#[derive(Clone)]
struct SessionId(String);

fn parse_session_cookie(cookie: &str) -> Option<&str> {
    cookie.split(';').find_map(|part| part.trim().strip_prefix(SESSION_COOKIE).and_then(|value| value.strip_prefix('=')))
}

async fn session(State(state): State<AppState>, request: Request) -> Result<Json<serde_json::Value>, (StatusCode, Json<ApiError>)> {
    let Some(id) = request.headers().get(COOKIE).and_then(|value| value.to_str().ok()).and_then(parse_session_cookie) else {
        return Ok(Json(serde_json::json!({"logged_in":false})));
    };
    let sessions = state.sessions.lock().await;
    let Some(session) = sessions.get(id) else { return Ok(Json(serde_json::json!({"logged_in":false}))); };
    Ok(Json(serde_json::json!({"logged_in": session.cas.is_some(), "student_id": session.student_id})))
}

async fn login(State(state): State<AppState>, Json(payload): Json<LoginRequest>) -> Result<(StatusCode, [(axum::http::HeaderName, HeaderValue); 1], Json<LoginResponse>), (StatusCode, Json<ApiError>)> {
    if payload.student_id.trim().is_empty() || payload.password.is_empty() {
        return Err(api_error(StatusCode::BAD_REQUEST, "请输入学号和密码"));
    }
    let session_id = Uuid::new_v4().to_string();
    let response = match CasToken::acquire_by_login(payload.student_id.trim(), &payload.password).await {
        Ok(cas) => {
            let mut sessions = state.sessions.lock().await;
            sessions.insert(session_id.clone(), Session { expires_at: Instant::now() + SESSION_TTL, student_id: payload.student_id.trim().to_string(), cas: Some(cas), tfa: None });
            LoginResponse::LoggedIn { student_id: payload.student_id.trim().to_string() }
        }
        Err(hnu_query::Error::Other(AccountIssue::TFARequired(tfa))) => {
            let phone = mask_phone(tfa.phone());
            let mut sessions = state.sessions.lock().await;
            sessions.insert(session_id.clone(), Session { expires_at: Instant::now() + SESSION_TTL, student_id: payload.student_id.trim().to_string(), cas: None, tfa: Some(tfa) });
            LoginResponse::TfaRequired { phone }
        }
        Err(error) => return Err(api_error(StatusCode::UNAUTHORIZED, &login_error(error))),
    };
    Ok((StatusCode::OK, [(
        SET_COOKIE,
        cookie_value(&session_id),
    )], Json(response)))
}

async fn send_tfa(State(state): State<AppState>, request: Request) -> Result<Json<MessageResponse>, (StatusCode, Json<ApiError>)> {
    let id = session_id(&request)?.to_string();
    let token = {
        let sessions = state.sessions.lock().await;
        sessions.get(&id).and_then(|session| session.tfa.clone()).ok_or_else(|| api_error(StatusCode::BAD_REQUEST, "当前不需要双因子认证"))?
    };
    match token.send_sms().await.map_err(|error| api_error(StatusCode::BAD_GATEWAY, &error.to_string()))? {
        SMSResult::Success => Ok(Json(MessageResponse { message: "验证码已发送".to_string() })),
        SMSResult::Valid => Ok(Json(MessageResponse { message: "验证码仍在有效期内".to_string() })),
        SMSResult::Other(message) => Err(api_error(StatusCode::BAD_GATEWAY, &message)),
    }
}

#[axum::debug_handler]
async fn verify_tfa(State(state): State<AppState>, session: Option<Extension<SessionId>>, Json(payload): Json<VerifyRequest>) -> Result<Json<LoginResponse>, (StatusCode, Json<ApiError>)> {
    let id = session.ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "请先登录"))?.0.0;
    let token = {
        let mut sessions = state.sessions.lock().await;
        sessions.get_mut(&id).and_then(|session| session.tfa.take()).ok_or_else(|| api_error(StatusCode::BAD_REQUEST, "当前不需要双因子认证"))?
    };
    let result = token.verify(payload.code.trim()).await.map_err(|error| api_error(StatusCode::BAD_GATEWAY, &error.to_string()))?;
    let mut sessions = state.sessions.lock().await;
    let session = sessions.get_mut(&id).ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "登录已过期"))?;
    match result {
        VerifyResult::Success(cas) => {
            session.cas = Some(cas);
            Ok(Json(LoginResponse::LoggedIn { student_id: session.student_id.clone() }))
        }
        VerifyResult::CodeError(token) => {
            session.tfa = Some(token);
            Err(api_error(StatusCode::UNAUTHORIZED, "验证码错误"))
        }
        VerifyResult::Expired => Err(api_error(StatusCode::UNAUTHORIZED, "双因子会话已过期，请重新登录")),
    }
}

async fn logout(State(state): State<AppState>, request: Request) -> Result<(StatusCode, [(axum::http::HeaderName, HeaderValue); 1], Json<MessageResponse>), (StatusCode, Json<ApiError>)> {
    if let Ok(id) = session_id(&request) { state.sessions.lock().await.remove(id); }
    Ok((StatusCode::OK, [(SET_COOKIE, expired_cookie())], Json(MessageResponse { message: "已退出".to_string() })))
}

#[axum::debug_handler]
async fn student_data(State(state): State<AppState>, session: Option<Extension<SessionId>>, Json(term): Json<TermRequest>) -> Result<Json<StudentData>, (StatusCode, Json<ApiError>)> {
    let id = session.ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "请先登录"))?.0.0;
    let (cas, student_id) = {
        let sessions = state.sessions.lock().await;
        let session = sessions.get(&id).ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "请先登录"))?;
        (session.cas.clone().ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "请先完成登录"))?, session.student_id.clone())
    };
    let xn = term.xn.unwrap_or_else(current_academic_year);
    let xq = term.xq.unwrap_or_else(current_semester);
    let hdjw = HdjwToken::acquire_by_cas_login(&cas).await.map_err(|error| api_error(StatusCode::BAD_GATEWAY, &error.to_string()))?;
    let table = hdjw::get_class_table(&hdjw, xn, xq)
        .await
        .map_err(|error| api_error(StatusCode::BAD_GATEWAY, &error.to_string()))?;
    let (personal, notice) = match XgxtToken::acquire_by_cas_login(&cas).await {
        Ok(xgxt) => match xgxt::get_person_info(&xgxt).await {
            Ok(personal) => (serde_json::to_value(personal).unwrap_or_default(), None),
            Err(_) => (fallback_personal_info(&student_id), Some("学工系统暂不可用，已保留教务数据".to_string())),
        },
        Err(_) => (fallback_personal_info(&student_id), Some("学工系统暂不可用，已保留教务数据".to_string())),
    };
    let first_year = personal.get("enter_year").and_then(serde_json::Value::as_u64).unwrap_or(xn as u64) as u16;
    let mut grades = Vec::new();
    for year in first_year..=xn {
        for semester in 1_u8..=2_u8 {
            if year == xn && semester > xq { continue; }
            let mut semester_grades = hdjw::get_grade(&hdjw, year, semester)
                .await
                .map_err(|error| api_error(StatusCode::BAD_GATEWAY, &error.to_string()))?;
            grades.append(&mut semester_grades);
        }
    }
    let major = personal.get("major").and_then(serde_json::Value::as_str).unwrap_or_default();
    let class_name = personal.get("class").and_then(serde_json::Value::as_str).unwrap_or_default();
    let plan = find_plan(major, class_name);
    Ok(Json(StudentData { student_id, personal_info: personal, grades: serde_json::to_value(grades).unwrap_or_default(), class_table: serde_json::to_value(table).unwrap_or_default(), plan, notice }))
}

fn fallback_personal_info(student_id: &str) -> serde_json::Value {
    let enter_year = student_id.get(..4).and_then(|value| value.parse::<u16>().ok()).unwrap_or_default();
    let major = student_id.get(4..8).unwrap_or_default();
    serde_json::json!({
        "name": "湖大同学",
        "enter_year": enter_year,
        "stu_id": student_id,
        "major": major,
        "class": student_id.get(..10).unwrap_or(student_id)
    })
}

fn find_plan(major_code: &str, class_name: &str) -> Option<serde_json::Value> {
    let catalog: PlanCatalog = serde_json::from_str(include_str!("../plans.json")).ok()?;
    catalog.plans.into_iter().find(|plan| {
        plan.major_codes.iter().any(|code| major_code.contains(code) || class_name.contains(code)) ||
            plan.major_names.iter().any(|name| major_code.contains(name))
    }).map(|plan| serde_json::json!({
        "version": plan.version,
        "requiredCredits": plan.required_credits,
        "majorName": plan.major_names.first().cloned().unwrap_or_default(),
        "categories": plan.categories,
        "source": plan.source
    }))
}

fn session_id(request: &Request) -> Result<&str, (StatusCode, Json<ApiError>)> {
    request.extensions().get::<SessionId>().map(|id| id.0.as_str()).ok_or_else(|| api_error(StatusCode::UNAUTHORIZED, "请先登录"))
}

fn api_error(status: StatusCode, message: &str) -> (StatusCode, Json<ApiError>) {
    (status, Json(ApiError { error: message.to_string() }))
}

fn cookie_value(session_id: &str) -> HeaderValue {
    let secure = if std::env::var("HNU_COOKIE_SECURE").ok().as_deref() == Some("1") { "; Secure" } else { "" };
    HeaderValue::from_str(&format!("{SESSION_COOKIE}={session_id}; Path=/; HttpOnly; SameSite=Lax; Max-Age={}{}", SESSION_TTL.as_secs(), secure)).expect("valid cookie")
}

fn expired_cookie() -> HeaderValue {
    HeaderValue::from_static("hnu_simulator_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0")
}

fn mask_phone(phone: &str) -> String {
    let chars: Vec<char> = phone.chars().collect();
    if chars.len() < 7 { return "已绑定手机".to_string(); }
    format!("{}{}{}", chars[..3].iter().collect::<String>(), "****", chars[chars.len()-4..].iter().collect::<String>())
}

fn login_error<E: std::error::Error>(error: hnu_query::Error<E>) -> String {
    match error {
        hnu_query::Error::Other(value) => value.to_string(),
        other => other.to_string(),
    }
}

fn current_academic_year() -> u16 {
    let year = chrono::Datelike::year(&chrono::Local::now()) as u16;
    if chrono::Datelike::month(&chrono::Local::now()) >= 8 { year } else { year - 1 }
}

fn current_semester() -> u8 {
    if chrono::Datelike::month(&chrono::Local::now()) >= 8 { 1 } else { 2 }
}

#[cfg(test)]
mod tests {
    use super::{fallback_personal_info, find_plan};

    #[test]
    fn matches_2024_computer_science_plan_code() {
        let plan = find_plan("0803", "2024080304").expect("plan should match");
        assert_eq!(plan["requiredCredits"], 161.0);
        assert_eq!(plan["categories"].as_array().map(Vec::len), Some(8));
    }

    #[test]
    fn leaves_unknown_major_unmatched() {
        assert!(find_plan("9999", "2024999901").is_none());
    }

    #[test]
    fn builds_a_safe_personal_fallback_from_student_id() {
        let student_id = format!("2024{}{}", "0803", "0406");
        let personal = fallback_personal_info(&student_id);
        assert_eq!(personal["enter_year"], 2024);
        assert_eq!(personal["major"], "0803");
        assert_eq!(personal["class"], "2024080304");
    }
}
