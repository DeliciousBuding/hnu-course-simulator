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
    hdjw::{self, academic_progress::AcademicProgress, login::HdjwToken},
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
    /// 培养方案里逐门课程的修读状态，来自教务的学业进展表
    plan_courses: serde_json::Value,
    grades_status: String,
    class_table_status: String,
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
        Err(error) => {
            let message = login_error(error);
            eprintln!("[登录] 未成功：{}", brief(&message));
            return Err(api_error(StatusCode::UNAUTHORIZED, &brief(&message)));
        }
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
    let sms = token.send_sms().await.map_err(|error| {
        eprintln!("[登录] 发送短信验证码失败：{error}");
        api_error(StatusCode::BAD_GATEWAY, &error.to_string())
    })?;
    match sms {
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
    let result = token.verify(payload.code.trim()).await.map_err(|error| {
        eprintln!("[登录] 校验短信验证码失败：{error}");
        api_error(StatusCode::BAD_GATEWAY, &error.to_string())
    })?;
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
    let started = Instant::now();
    // 课表按请求指定的学期取（选课轮次对应的学期，比如 2026-2027-2）
    let xn = term.xn.unwrap_or_else(current_academic_year);
    let xq = term.xq.unwrap_or_else(current_semester);
    // 成绩只统计到当前正在修的学期为止，将来学期的成绩查了也是空的
    let (now_xn, now_xq) = (current_academic_year(), current_semester());
    let mut notices: Vec<String> = Vec::new();
    let hdjw = match sync_stage("登录教务系统", || HdjwToken::acquire_by_cas_login(&cas)).await {
        Ok(token) => Some(token),
        Err(error) => {
            notices.push(stage_notice("教务系统暂时无法连接，成绩和课表待同步", &error));
            None
        }
    };
    let (table, class_table_status) = if let Some(hdjw) = hdjw.as_ref() {
        match sync_stage("读取本期课表", || hdjw::get_class_table(hdjw, xn, xq)).await {
            Ok(table) => (serde_json::to_value(table).unwrap_or_else(|_| serde_json::json!([])), "available".to_string()),
            Err(error) => {
                notices.push(stage_notice("当前课表暂不可用", &error));
                (serde_json::json!([]), "unavailable".to_string())
            }
        }
    } else {
        (serde_json::json!([]), "unavailable".to_string())
    };
    let (personal, notice) = match sync_stage("登录学工系统", || XgxtToken::acquire_by_cas_login(&cas)).await {
        Ok(xgxt) => match sync_stage("读取学工信息", || xgxt::get_person_info(&xgxt)).await {
            Ok(personal) => (serde_json::to_value(personal).unwrap_or_default(), None),
            Err(error) => (fallback_personal_info(&student_id), Some(stage_notice("学工系统暂不可用，已保留教务数据", &error))),
        },
        Err(error) => (fallback_personal_info(&student_id), Some(stage_notice("学工系统暂不可用，已保留教务数据", &error))),
    };
    if let Some(notice) = notice { notices.push(notice); }
    let mut grades = Vec::new();
    let mut grade_successes = 0_u16;
    let mut grade_failures = 0_u16;
    if let Some(hdjw) = hdjw.as_ref() {
        let first_year = personal.get("enter_year").and_then(serde_json::Value::as_u64).unwrap_or(xn as u64) as u16;
        for year in first_year..=now_xn {
            for semester in 1_u8..=2_u8 {
                if year == now_xn && semester > now_xq { continue; }
                let stage = format!("读取成绩 {}-{}-{}", year, year + 1, semester);
                match sync_stage(&stage, || hdjw::get_grade(hdjw, year, semester)).await {
                    Ok(mut semester_grades) => {
                        grade_successes += 1;
                        grades.append(&mut semester_grades);
                    }
                    Err(error) => {
                        grade_failures += 1;
                        notices.push(stage_notice("部分历史成绩暂不可用", &error));
                    }
                }
            }
        }
    }
    let major = personal.get("major").and_then(serde_json::Value::as_str).unwrap_or_default();
    let class_name = personal.get("class").and_then(serde_json::Value::as_str).unwrap_or_default();
    let grades = serde_json::to_value(grades).unwrap_or_else(|_| serde_json::json!([]));
    let mut progress = None;
    let mut plan_title = None;
    if let Some(hdjw) = hdjw.as_ref() {
        match sync_stage("读取学业进展", || hdjw::get_academic_progress(hdjw)).await {
            Ok(value) => progress = Some(value),
            Err(error) => notices.push(stage_notice("学业进展表暂不可用，培养计划按目录匹配", &error)),
        }
        // 专业名称和方案版本只是展示信息，取不到不影响其他数据
        if progress.is_some() {
            match sync_stage("读取培养方案名称", || hdjw::get_plan_title(hdjw)).await {
                Ok(title) => plan_title = Some(title),
                Err(_) => {}
            }
        }
    }
    // 教务按学生算好的学业进展表是培养计划的权威来源；拿不到时才按专业代码去目录里找
    let (plan, plan_courses) = match (progress.as_ref(), plan_title.as_ref()) {
        (Some(progress), title) => (Some(official_plan(progress, title)), serde_json::to_value(&progress.courses).unwrap_or_else(|_| serde_json::json!([]))),
        (None, _) => (add_earned_credits(find_plan(major, class_name), &grades), serde_json::json!([])),
    };
    let notice = if notices.is_empty() { None } else { Some(notices.into_iter().collect::<std::collections::BTreeSet<_>>().into_iter().collect::<Vec<_>>().join("；")) };
    let grades_status = if hdjw.is_none() {
        "unavailable"
    } else if grade_failures == 0 {
        "available"
    } else if grade_successes > 0 {
        "partial"
    } else {
        "unavailable"
    };
    eprintln!("[同步] 用时 {:.1}s，成绩 {}，课表 {}，培养计划 {}{}", started.elapsed().as_secs_f32(), grades_status, class_table_status, if progress.is_some() { "学业进展表" } else { "目录" }, notice.as_deref().map(|notice| format!("，提示：{notice}")).unwrap_or_default());
    Ok(Json(StudentData { student_id, personal_info: personal, grades, class_table: table, plan, plan_courses, grades_status: grades_status.to_string(), class_table_status, notice }))
}

/// 用教务的学业进展表生成培养计划。“合计”不进分类行，只用来给出总学分；
/// “小计”是多元发展课程的总要求（各子列只是最低要求），保留并改名
fn official_plan(progress: &AcademicProgress, title: Option<&hnu_query::hdjw::academic_progress::PlanTitle>) -> serde_json::Value {
    let total = progress.categories.iter().find(|column| column.name == "合计");
    let notes = progress.categories.iter().filter_map(|column| column.note.clone()).collect::<std::collections::BTreeSet<_>>();
    serde_json::json!({
        "version": title.map_or("教务系统", |title| title.version.as_str()),
        "majorName": title.map_or("", |title| title.major_name.as_str()),
        "requiredCredits": total.map_or(0.0, |total| total.required),
        "earnedCredits": total.map_or(0.0, |total| total.earned),
        "categories": progress.categories.iter()
            .filter(|column| column.name != "合计")
            .map(|column| {
                let subtotal = column.name == "小计";
                serde_json::json!({
                    "name": if subtotal { "多元发展合计" } else { &column.name },
                    "group": if subtotal { None } else { column.group.clone() },
                    "required": column.required,
                    "earned": column.earned,
                    "minimum": !subtotal && column.group.is_some(),
                })
            })
            .collect::<Vec<_>>(),
        "modules": progress.general_elective_modules.iter()
            .filter(|module| module.name != "总学分")
            .map(|module| serde_json::json!({"name": module.name, "required": module.required, "earned": module.earned}))
            .collect::<Vec<_>>(),
        "packages": progress.packages.iter()
            .map(|package| serde_json::json!({"name": package.name, "required": package.required, "completed": package.completed, "missing": package.missing}))
            .collect::<Vec<_>>(),
        "notes": notes.into_iter().collect::<Vec<_>>(),
        "source": "教务系统学业进展表"
    })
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

fn add_earned_credits(mut plan: Option<serde_json::Value>, grades: &serde_json::Value) -> Option<serde_json::Value> {
    let categories = plan.as_mut()?.get_mut("categories")?.as_array_mut()?;
    let grade_rows = grades.as_array().cloned().unwrap_or_default();
    for category in categories {
        let name = category.get("name").and_then(serde_json::Value::as_str).unwrap_or_default();
        let mut credits_by_course = HashMap::<String, f32>::new();
        for grade in &grade_rows {
            let course_type = format!("{} {}", grade.get("course_type1").and_then(serde_json::Value::as_str).unwrap_or_default(), grade.get("course_type2").and_then(serde_json::Value::as_str).unwrap_or_default());
            if !category_matches(name, &course_type) { continue; }
            let course_id = grade.get("course_id").and_then(serde_json::Value::as_str).unwrap_or_default().to_string();
            let credit = grade.get("credit").and_then(serde_json::Value::as_f64).unwrap_or_default() as f32;
            credits_by_course.entry(course_id).and_modify(|value| *value = value.max(credit)).or_insert(credit);
        }
        let earned: f32 = credits_by_course.values().sum();
        category["earned"] = serde_json::json!((earned * 100.0).round() / 100.0);
    }
    plan
}

fn category_matches(plan_category: &str, course_type: &str) -> bool {
    if course_type.contains(plan_category) { return true; }
    matches!((plan_category, course_type), ("其他实践", value) if value.contains("实践"))
}

fn is_webvpn_error<E: std::error::Error>(error: &hnu_query::Error<E>) -> bool {
    error.to_string().to_ascii_lowercase().contains("webvpn")
}

/// 一个同步环节最多尝试的连接次数
const CONNECT_ATTEMPTS: u32 = 3;

/// 校园网偶发丢包时 TCP 握手会超时，学工系统尤其明显。
/// 这类失败发生在请求发出之前，重试不会重复提交任何内容。
fn is_connect_error<E: std::error::Error>(error: &hnu_query::Error<E>) -> bool {
    matches!(error, hnu_query::Error::Network(cause) if cause.is_connect())
}

/// 执行一个同步环节：连接失败时重试，并把每次失败的真实原因写到终端
async fn sync_stage<T, E, Fut>(stage: &str, mut attempt: impl FnMut() -> Fut) -> Result<T, hnu_query::Error<E>>
where
    E: std::error::Error,
    Fut: std::future::Future<Output = Result<T, hnu_query::Error<E>>>,
{
    for round in 1..=CONNECT_ATTEMPTS {
        match attempt().await {
            Ok(value) => return Ok(value),
            Err(error) if round < CONNECT_ATTEMPTS && is_connect_error(&error) => {
                eprintln!("[同步] {stage}：第 {round} 次连接失败，正在重试（{}）", brief(&error.to_string()));
                tokio::time::sleep(Duration::from_millis(300 * u64::from(round))).await;
            }
            Err(error) => {
                eprintln!("[同步] {stage} 失败：{}", brief(&error.to_string()));
                return Err(error);
            }
        }
    }
    unreachable!("最后一轮必然返回")
}

/// 给用户看的提示：保留原有说明，并说明这个环节为什么失败
fn stage_notice<E: std::error::Error>(message: &str, error: &hnu_query::Error<E>) -> String {
    if is_webvpn_error(error) {
        return "教务系统跳转到 WebVPN，当前本地服务无法完成浏览器验证".to_string();
    }
    format!("{message}（{}）", failure_reason(error))
}

fn failure_reason<E: std::error::Error>(error: &hnu_query::Error<E>) -> &'static str {
    match error {
        hnu_query::Error::Network(_) => "连接超时或被重置",
        hnu_query::Error::Parse(_) => "返回的数据格式与预期不符",
        other if other.to_string().contains("令牌过期") => "统一认证没有接受登录状态，请重新登录",
        _ => "返回了意料之外的内容",
    }
}

/// 底层错误可能带着整页 HTML，终端和页面里只保留开头部分
fn brief(message: &str) -> String {
    if message.chars().count() <= 240 { return message.to_string(); }
    let mut head: String = message.chars().take(240).collect();
    head.push('…');
    head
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
        hnu_query::Error::Network(_) => "统一认证网络连接失败，请确认校园网或 VPN 后重试".to_string(),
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
    use super::{AccountIssue, add_earned_credits, brief, fallback_personal_info, find_plan, official_plan, stage_notice};

    #[test]
    fn builds_the_plan_from_the_official_progress_table() {
        use hnu_query::hdjw::academic_progress::{AcademicProgress, CreditProgress, PackageProgress};
        let column = |name: &str, group: Option<&str>, required: f32, earned: f32| CreditProgress {
            name: name.to_string(),
            code: String::new(),
            group: group.map(str::to_string),
            required,
            earned,
            missing: required - earned,
            note: None,
        };
        let progress = AcademicProgress {
            categories: vec![
                column("专业核心", None, 40.0, 28.0),
                column("专业选修", Some("多元发展课程"), 8.0, 0.0),
                column("小计", Some("多元发展课程"), 29.0, 3.0),
                column("合计", None, 159.0, 91.0),
            ],
            general_elective_modules: vec![column("总学分", None, 10.0, 4.0)],
            packages: vec![PackageProgress {
                name: "四史(包)".to_string(),
                select_type: "选学分".to_string(),
                required: "1".to_string(),
                completed: "0".to_string(),
                missing: "1".to_string(),
            }],
            courses: Vec::new(),
        };
        let plan = official_plan(&progress, None);
        assert_eq!(plan["requiredCredits"], 159.0);
        assert_eq!(plan["earnedCredits"], 91.0);
        assert_eq!(plan["majorName"], "");
        assert_eq!(plan["version"], "教务系统");
        let names: Vec<&str> = plan["categories"].as_array().expect("rows").iter().map(|row| row["name"].as_str().unwrap_or_default()).collect();
        assert_eq!(names, ["专业核心", "专业选修", "多元发展合计"]);
        assert_eq!(plan["categories"][1]["group"], "多元发展课程");
        assert!(plan["categories"][1]["minimum"].as_bool().unwrap());
        // 小计是多元发展课程的总要求，各子列只是最低要求
        let bucket = &plan["categories"][2];
        assert_eq!(bucket["name"], "多元发展合计");
        assert!(bucket["group"].is_null());
        assert_eq!(bucket["required"], 29.0);
        assert_eq!(bucket["earned"], 3.0);
        assert!(!bucket["minimum"].as_bool().unwrap());
        assert!(plan["modules"].as_array().expect("modules").is_empty());
        assert_eq!(plan["packages"][0]["missing"], "1");
        assert_eq!(plan["source"], "教务系统学业进展表");
        let titled = official_plan(&progress, Some(&hnu_query::hdjw::academic_progress::PlanTitle {
            major_name: "计算机科学与技术".to_string(),
            version: "2024".to_string(),
        }));
        assert_eq!(titled["majorName"], "计算机科学与技术");
        assert_eq!(titled["version"], "2024");
    }

    #[test]
    fn appends_the_cause_to_the_original_notice() {
        let expired = hnu_query::Error::Other(hnu_query::cas::error::TokenExpired);
        let notice = stage_notice("学工系统暂不可用，已保留教务数据", &expired);
        assert!(notice.starts_with("学工系统暂不可用，已保留教务数据（"), "{notice}");
        assert!(notice.ends_with("请重新登录）"), "{notice}");
        let other = hnu_query::Error::Other(AccountIssue::PasswordError);
        assert_eq!(stage_notice("当前课表暂不可用", &other), "当前课表暂不可用（返回了意料之外的内容）");
    }

    #[test]
    fn keeps_error_messages_readable() {
        assert_eq!(brief("密码错误"), "密码错误");
        assert_eq!(brief(&"长".repeat(1000)).chars().count(), 241);
    }

    #[test]
    fn matches_2024_computer_science_plan_code() {
        let plan = find_plan("0801", "2024080101").expect("plan should match");
        assert_eq!(plan["requiredCredits"], 161.0);
        assert_eq!(plan["categories"].as_array().map(Vec::len), Some(8));
    }

    #[test]
    fn does_not_hand_the_cs_plan_to_communication_engineering() {
        // 学号中间四位是入学时的专业，转专业后不再等于学工系统里的专业代码
        assert!(find_plan("0803", "2024080301").is_none());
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

    #[test]
    fn calculates_category_credits_without_double_counting_retakes() {
        let plan = find_plan("0801", "2024080101");
        let grades = serde_json::json!([
            {"course_id":"A", "course_type2":"通识必修", "credit":3.0},
            {"course_id":"A", "course_type2":"通识必修", "credit":4.0},
            {"course_id":"B", "course_type2":"专业核心", "credit":2.0}
        ]);
        let enriched = add_earned_credits(plan, &grades).expect("plan should exist");
        assert_eq!(enriched["categories"][0]["earned"], 4.0);
        assert_eq!(enriched["categories"][3]["earned"], 2.0);
    }
}
