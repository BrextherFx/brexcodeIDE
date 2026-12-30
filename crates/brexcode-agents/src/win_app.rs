use std::cell::{Cell, RefCell};
use std::collections::HashMap;
use std::fs;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::rc::Rc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_COLOR, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
    CreateCoreWebView2EnvironmentWithOptions, ICoreWebView2, ICoreWebView2Controller,
    ICoreWebView2Controller2, ICoreWebView2Environment, ICoreWebView2Settings3,
    ICoreWebView2WebResourceRequestedEventArgs,
};
use webview2_com::{
    AddScriptToExecuteOnDocumentCreatedCompletedHandler,
    CreateCoreWebView2ControllerCompletedHandler, CreateCoreWebView2EnvironmentCompletedHandler,
    NavigationCompletedEventHandler, NewWindowRequestedEventHandler,
    WebMessageReceivedEventHandler, WebResourceRequestedEventHandler, take_pwstr,
};
use windows::Win32::Foundation::{E_POINTER, HINSTANCE, HWND, LPARAM, LRESULT, RECT, WPARAM};
use windows::Win32::Graphics::Dwm::DwmSetWindowAttribute;
use windows::Win32::Graphics::Dwm::{DWMWA_CAPTION_COLOR, DWMWA_USE_IMMERSIVE_DARK_MODE};
use windows::Win32::Graphics::Gdi::CreateSolidBrush;
use windows::Win32::System::Com::{
    CLSCTX_ALL, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
    CoUninitialize,
};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
use windows::Win32::UI::Shell::{
    FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, FileOpenDialog, IFileOpenDialog, SHCreateMemStream,
    SIGDN_FILESYSPATH,
};
use windows::Win32::UI::WindowsAndMessaging::{
    CW_USEDEFAULT, CreateWindowExW, DefWindowProcW, DispatchMessageW, GetClientRect, GetMessageW,
    HICON, IDI_APPLICATION, IMAGE_ICON, LR_DEFAULTSIZE, LR_LOADFROMFILE, LoadIconW, LoadImageW,
    MSG, PostQuitMessage, RegisterClassW, SW_SHOWMAXIMIZED, SW_SHOWNORMAL, SendMessageW,
    ShowWindow, TranslateMessage, WM_CLOSE, WM_DESTROY, WM_SETICON, WM_SIZE, WNDCLASSW,
    WS_CLIPCHILDREN, WS_OVERLAPPEDWINDOW, WS_VISIBLE,
};
use windows::core::{HSTRING, Interface, PCWSTR, PWSTR, w};

use crate::{find_ide_binary, find_media_dir, resolve_workspace_dir};

const VIRTUAL_HOST: &str = "https://brexcode.app";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const ICON_BIG: usize = 1;
const ICON_SMALL: usize = 0;

struct SidecarGuard {
    child: Option<Child>,
}

impl Drop for SidecarGuard {
    fn drop(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

struct AppState {
    hwnd: HWND,
    media_dir: PathBuf,
    exe_dir: Option<PathBuf>,
    cwd: Option<PathBuf>,
    engine_url: String,
    auth_token: String,
    workspace_root: RefCell<PathBuf>,
    controller: RefCell<Option<ICoreWebView2Controller>>,
    webview: RefCell<Option<ICoreWebView2>>,
    closed: Cell<bool>,
}

thread_local! {
    static ACTIVE_STATE: RefCell<Option<Rc<AppState>>> = const { RefCell::new(None) };
}

pub fn run() -> Result<(), String> {
    // SAFETY: STA COM initialization for WebView2 & IFileOpenDialog on the main UI thread.
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
    }

    let args: Vec<String> = std::env::args().collect();
    let exe_path = std::env::current_exe().ok();
    let exe_dir = exe_path
        .as_deref()
        .and_then(Path::parent)
        .map(Path::to_path_buf);
    let cwd = std::env::current_dir().ok();
    let initial_workspace = resolve_workspace_dir(&args, exe_dir.as_deref(), cwd.as_deref());
    let media_dir = find_media_dir(exe_dir.as_deref(), cwd.as_deref())
        .ok_or_else(|| "BrexCode webview assets (media/webview.js) not found.".to_owned())?;

    let (engine_url, auth_token, _sidecar) = ensure_ai_engine(&media_dir, exe_dir.as_deref())?;

    let hwnd = create_main_window(exe_dir.as_deref(), cwd.as_deref(), &args)?;

    let state = Rc::new(AppState {
        hwnd,
        media_dir,
        exe_dir,
        cwd,
        engine_url,
        auth_token,
        workspace_root: RefCell::new(initial_workspace),
        controller: RefCell::default(),
        webview: RefCell::default(),
        closed: Cell::new(false),
    });

    ACTIVE_STATE.with(|slot| {
        *slot.borrow_mut() = Some(state.clone());
    });

    init_webview(state.clone());

    let normal_mode = args.iter().any(|a| a == "--normal-window");
    // SAFETY: hwnd is a valid window owned by this thread.
    unsafe {
        let _ = ShowWindow(
            hwnd,
            if normal_mode {
                SW_SHOWNORMAL
            } else {
                SW_SHOWMAXIMIZED
            },
        );
    }

    let mut msg = MSG::default();
    // SAFETY: Standard Win32 message loop for WebView2 + window events.
    unsafe {
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        CoUninitialize();
    }

    ACTIVE_STATE.with(|slot| {
        *slot.borrow_mut() = None;
    });
    Ok(())
}

fn generate_session_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();
    format!("brexcode-{pid:x}-{nanos:x}")
}

fn http_status_ok(port: u16, path: &str, token: Option<&str>) -> bool {
    let Ok(mut stream) = TcpStream::connect_timeout(
        &format!("127.0.0.1:{port}").parse().unwrap(),
        Duration::from_millis(250),
    ) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let auth = token
        .map(|t| format!("Authorization: Bearer {t}\r\n"))
        .unwrap_or_default();
    let req =
        format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{auth}Connection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 64];
    let n = stream.read(&mut buf).unwrap_or(0);
    let head = String::from_utf8_lossy(&buf[..n]);
    head.starts_with("HTTP/1.1 200") || head.starts_with("HTTP/1.0 200")
}

fn find_free_port() -> u16 {
    if !http_status_ok(4389, "/health", None) && TcpListener::bind("127.0.0.1:4389").is_ok() {
        return 4389;
    }
    TcpListener::bind("127.0.0.1:0")
        .ok()
        .and_then(|l| l.local_addr().ok())
        .map(|a| a.port())
        .unwrap_or(4391)
}

fn find_bun_or_node(exe_dir: Option<&Path>) -> Option<(PathBuf, bool)> {
    if let Some(dir) = exe_dir {
        let bundled_bun = dir.join("bun.exe");
        if bundled_bun.is_file() {
            return Some((bundled_bun, true));
        }
    }
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let bun = PathBuf::from(local_app_data).join("BrexCodeTools/bun-windows-x64/bun.exe");
        if bun.is_file() {
            return Some((bun, true));
        }
    }
    Some((PathBuf::from("node"), false))
}

fn ensure_ai_engine(
    media_dir: &Path,
    exe_dir: Option<&Path>,
) -> Result<(String, String, Option<SidecarGuard>), String> {
    if let Ok(env_url) = std::env::var("BREXCODE_ENGINE_URL")
        && let Ok(env_tok) = std::env::var("BREXCODE_ENGINE_TOKEN")
        && let Some(port) = env_url
            .rsplit(':')
            .next()
            .and_then(|p| p.parse::<u16>().ok())
        && http_status_ok(port, "/models", Some(&env_tok))
    {
        return Ok((env_url, env_tok, None));
    }

    let engine_script = media_dir.join("ai-engine.cjs");
    if !engine_script.is_file() {
        if http_status_ok(4389, "/models", None) {
            return Ok(("http://127.0.0.1:4389".to_owned(), String::new(), None));
        }
        return Err(format!(
            "AI engine sidecar missing at {}",
            engine_script.display()
        ));
    }

    let port = find_free_port();
    let token = generate_session_token();
    let (runtime_bin, _is_bun) =
        find_bun_or_node(exe_dir).ok_or_else(|| "No JS runtime found for AI engine.".to_owned())?;

    let mut cmd = Command::new(runtime_bin);
    cmd.arg(&engine_script)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .creation_flags(CREATE_NO_WINDOW)
        .env("BREXCODE_ENGINE_PORT", port.to_string())
        .env("BREXCODE_ENGINE_TOKEN", &token);

    let wasm_dir = media_dir.join("wasm");
    if wasm_dir.is_dir() {
        cmd.env("BREXCODE_WASM_DIR", wasm_dir);
    }
    let rust_core = media_dir.join("bin/brexcode-core.exe");
    if rust_core.is_file() {
        cmd.env("BREXCODE_RUST_CORE_BIN", rust_core);
    }

    let child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start BrexCode AI Engine: {e}"))?;

    let deadline = Instant::now() + Duration::from_secs(6);
    while Instant::now() < deadline {
        if http_status_ok(port, "/health", None) {
            return Ok((
                format!("http://127.0.0.1:{port}"),
                token,
                Some(SidecarGuard { child: Some(child) }),
            ));
        }
        std::thread::sleep(Duration::from_millis(120));
    }

    Ok((
        format!("http://127.0.0.1:{port}"),
        token,
        Some(SidecarGuard { child: Some(child) }),
    ))
}

fn find_icon_path(exe_dir: Option<&Path>, cwd: Option<&Path>) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(dir) = exe_dir {
        candidates.push(dir.join("resources/app/extensions/brexcode-ai/media/brexcode.ico"));
        candidates.push(dir.join("../../port/AppIcon.ico"));
        candidates.push(dir.join("../../resources/icons/brexcode.ico"));
    }
    if let Some(dir) = cwd {
        candidates.push(dir.join("resources/icons/brexcode.ico"));
    }
    candidates.into_iter().find(|p| p.is_file())
}

fn create_main_window(
    exe_dir: Option<&Path>,
    cwd: Option<&Path>,
    _args: &[String],
) -> Result<HWND, String> {
    // SAFETY: Win32 window class registration & window creation on main thread.
    unsafe {
        let hinstance: HINSTANCE = GetModuleHandleW(None)
            .map_err(|e| format!("GetModuleHandleW failed: {e}"))?
            .into();
        let class_name = w!("BrexCodeAgentsWindow");
        let bg_brush = CreateSolidBrush(windows::Win32::Foundation::COLORREF(0x0013_1111));

        let wc = WNDCLASSW {
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance,
            lpszClassName: class_name,
            hbrBackground: bg_brush,
            ..Default::default()
        };
        RegisterClassW(&wc);

        let hwnd = CreateWindowExW(
            Default::default(),
            class_name,
            w!("BrexCode Agents"),
            WS_OVERLAPPEDWINDOW | WS_CLIPCHILDREN | WS_VISIBLE,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            1360,
            860,
            None,
            None,
            Some(hinstance),
            None,
        )
        .map_err(|e| format!("CreateWindowExW failed: {e}"))?;

        let dark_mode: i32 = 1;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_USE_IMMERSIVE_DARK_MODE,
            (&dark_mode as *const i32).cast(),
            std::mem::size_of::<i32>() as u32,
        );
        let caption_color: u32 = 0x0016_1414;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_CAPTION_COLOR,
            (&caption_color as *const u32).cast(),
            std::mem::size_of::<u32>() as u32,
        );

        let icon = if let Some(ico_path) = find_icon_path(exe_dir, cwd) {
            LoadImageW(
                None,
                &HSTRING::from(ico_path.as_os_str()),
                IMAGE_ICON,
                0,
                0,
                LR_LOADFROMFILE | LR_DEFAULTSIZE,
            )
            .ok()
            .map(|h| HICON(h.0))
        } else {
            LoadIconW(None, IDI_APPLICATION).ok()
        };
        if let Some(hicon) = icon {
            let _ = SendMessageW(
                hwnd,
                WM_SETICON,
                Some(WPARAM(ICON_BIG)),
                Some(LPARAM(hicon.0 as isize)),
            );
            let _ = SendMessageW(
                hwnd,
                WM_SETICON,
                Some(WPARAM(ICON_SMALL)),
                Some(LPARAM(hicon.0 as isize)),
            );
        }

        Ok(hwnd)
    }
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_SIZE => {
            ACTIVE_STATE.with(|slot| {
                if let Some(state) = slot.borrow().as_ref()
                    && let Some(controller) = state.controller.borrow().as_ref()
                {
                    let mut rect = RECT::default();
                    // SAFETY: hwnd is a valid window owned by this thread.
                    unsafe {
                        let _ = GetClientRect(hwnd, &mut rect);
                        let _ = controller.SetBounds(rect);
                        let _ = controller.NotifyParentWindowPositionChanged();
                    }
                }
            });
            LRESULT(0)
        }
        WM_CLOSE => {
            ACTIVE_STATE.with(|slot| {
                if let Some(state) = slot.borrow().as_ref() {
                    state.closed.set(true);
                    if let Some(ctrl) = state.controller.borrow_mut().take() {
                        // SAFETY: controller belongs to this thread.
                        let _ = unsafe { ctrl.Close() };
                    }
                }
            });
            // SAFETY: delegates WM_CLOSE to DestroyWindow via DefWindowProcW.
            unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
        }
        WM_DESTROY => {
            // SAFETY: exits message loop cleanly when main window closes.
            unsafe { PostQuitMessage(0) };
            LRESULT(0)
        }
        _ => {
            // SAFETY: default Win32 window proc handling.
            unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
        }
    }
}

fn webview_data_folder() -> HSTRING {
    match std::env::var_os("LOCALAPPDATA") {
        Some(local) => HSTRING::from(
            PathBuf::from(local)
                .join("BrexCode/AgentsWebView2")
                .as_os_str(),
        ),
        None => HSTRING::new(),
    }
}

fn init_webview(state: Rc<AppState>) {
    let data_dir = webview_data_folder();
    let created = CreateCoreWebView2EnvironmentCompletedHandler::create(Box::new(
        move |result, environment| {
            result?;
            let env = environment.ok_or_else(|| windows::core::Error::from(E_POINTER))?;
            if state.closed.get() {
                return Ok(());
            }
            let hwnd = state.hwnd;
            let state_inner = state.clone();
            let env_clone = env.clone();
            let made = CreateCoreWebView2ControllerCompletedHandler::create(Box::new(
                move |res, controller| {
                    res?;
                    let ctrl = controller.ok_or_else(|| windows::core::Error::from(E_POINTER))?;
                    attach_webview(state_inner.clone(), &env_clone, ctrl)
                },
            ));
            // SAFETY: hwnd stays alive while main loop runs.
            unsafe { env.CreateCoreWebView2Controller(hwnd, &made) }
        },
    ));

    // SAFETY: called on STA main thread before message loop consumes events.
    if let Err(err) = unsafe {
        CreateCoreWebView2EnvironmentWithOptions(PCWSTR::null(), &data_dir, None, &created)
    } {
        eprintln!("[brexcode-agents] CreateCoreWebView2EnvironmentWithOptions failed: {err}");
    }
}

fn build_bootstrap_script(state: &AppState) -> String {
    let ws_root = state.workspace_root.borrow().to_string_lossy().into_owned();
    let ws_name = state
        .workspace_root
        .borrow()
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Workspace")
        .to_owned();
    let payload = json!({
        "engineUrl": state.engine_url,
        "authToken": state.auth_token,
        "workspaceRoot": ws_root,
        "workspaceName": ws_name,
        "standalone": true,
    });
    format!("window.__BREXCODE_DESKTOP_HOST__ = {payload};")
}

fn attach_webview(
    state: Rc<AppState>,
    environment: &ICoreWebView2Environment,
    controller: ICoreWebView2Controller,
) -> windows::core::Result<()> {
    // SAFETY: WebView2 callbacks execute on main UI thread.
    unsafe {
        if state.closed.get() {
            return controller.Close();
        }
        let _ = controller
            .cast::<ICoreWebView2Controller2>()?
            .SetDefaultBackgroundColor(COREWEBVIEW2_COLOR {
                A: 255,
                R: 0x11,
                G: 0x11,
                B: 0x13,
            });
        let mut rect = RECT::default();
        let _ = GetClientRect(state.hwnd, &mut rect);
        let _ = controller.SetBounds(rect);
        let _ = controller.SetIsVisible(true);

        let webview = controller.CoreWebView2()?;
        let settings = webview.Settings()?;
        settings.SetIsStatusBarEnabled(false)?;
        let _ = settings
            .cast::<ICoreWebView2Settings3>()
            .map(|s| s.SetAreBrowserAcceleratorKeysEnabled(false));

        webview.AddWebResourceRequestedFilter(
            &HSTRING::from(format!("{VIRTUAL_HOST}/*")),
            COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL,
        )?;

        let mut token = 0;
        let media_dir = state.media_dir.clone();
        let env_for_req = environment.clone();
        webview.add_WebResourceRequested(
            &WebResourceRequestedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                serve_local_asset(&env_for_req, &media_dir, args)
            })),
            &mut token,
        )?;

        let state_msg = state.clone();
        webview.add_WebMessageReceived(
            &WebMessageReceivedEventHandler::create(Box::new(move |_, args| {
                let Some(args) = args else { return Ok(()) };
                let mut raw_ptr = PWSTR::null();
                if args.TryGetWebMessageAsString(&mut raw_ptr).is_ok() {
                    let raw = take_pwstr(raw_ptr);
                    handle_web_message(&state_msg, &raw);
                }
                Ok(())
            })),
            &mut token,
        )?;

        webview.add_NewWindowRequested(
            &NewWindowRequestedEventHandler::create(Box::new(|_, args| match args {
                Some(args) => args.SetHandled(true),
                None => Ok(()),
            })),
            &mut token,
        )?;

        webview.add_NavigationCompleted(
            &NavigationCompletedEventHandler::create(Box::new(|_, _| Ok(()))),
            &mut token,
        )?;

        let webview_nav = webview.clone();
        let added = AddScriptToExecuteOnDocumentCreatedCompletedHandler::create(Box::new(
            move |result, _| {
                result?;
                webview_nav.Navigate(&HSTRING::from(format!("{VIRTUAL_HOST}/studio.html")))
            },
        ));
        webview.AddScriptToExecuteOnDocumentCreated(
            &HSTRING::from(build_bootstrap_script(&state)),
            &added,
        )?;

        *state.webview.borrow_mut() = Some(webview);
        *state.controller.borrow_mut() = Some(controller);
    }
    Ok(())
}

fn serve_local_asset(
    environment: &ICoreWebView2Environment,
    media_dir: &Path,
    args: ICoreWebView2WebResourceRequestedEventArgs,
) -> windows::core::Result<()> {
    // SAFETY: called on UI thread inside WebResourceRequested callback.
    unsafe {
        let req = args.Request()?;
        let mut uri_ptr = PWSTR::null();
        req.Uri(&mut uri_ptr)?;
        let uri = take_pwstr(uri_ptr);
        let Some(rest) = uri.strip_prefix(VIRTUAL_HOST) else {
            return Ok(());
        };
        let path_part = rest.split(['?', '#']).next().unwrap_or("/");
        let rel = path_part.trim_start_matches('/');
        let (status, mime, body): (u16, &str, Vec<u8>) = match rel {
            "" | "studio.html" => (
                200,
                "text/html; charset=utf-8",
                br#"<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="stylesheet" href="https://brexcode.app/webview.css" />
    <title>BrexCode Agents</title>
  </head>
  <body>
    <div id="root" data-view="studio"></div>
    <script src="https://brexcode.app/webview.js"></script>
  </body>
</html>"#
                    .to_vec(),
            ),
            "webview.js" => match fs::read(media_dir.join("webview.js")) {
                Ok(bytes) => (200, "application/javascript; charset=utf-8", bytes),
                Err(_) => (
                    404,
                    "text/plain; charset=utf-8",
                    b"Missing webview.js".to_vec(),
                ),
            },
            "webview.css" => match fs::read(media_dir.join("webview.css")) {
                Ok(bytes) => (200, "text/css; charset=utf-8", bytes),
                Err(_) => (404, "text/plain; charset=utf-8", b"".to_vec()),
            },
            _ => (404, "text/plain; charset=utf-8", b"Not found".to_vec()),
        };

        let headers = format!("Content-Type: {mime}\nCache-Control: no-store\n");
        let stream = SHCreateMemStream(Some(&body));
        let reason = if status == 200 { "OK" } else { "Not Found" };
        let response = environment.CreateWebResourceResponse(
            stream.as_ref(),
            status.into(),
            &HSTRING::from(reason),
            &HSTRING::from(headers),
        )?;
        args.SetResponse(&response)
    }
}

fn post_to_webview(state: &AppState, payload: &Value) {
    if let Some(webview) = state.webview.borrow().as_ref() {
        let json_str = payload.to_string();
        // SAFETY: webview lives on UI thread.
        let _ = unsafe { webview.PostWebMessageAsJson(&HSTRING::from(json_str)) };
    }
}

fn pick_path_dialog(hwnd: HWND, pick_folder: bool) -> Option<PathBuf> {
    // SAFETY: Win32 COM FileOpenDialog invoked synchronously from UI thread.
    unsafe {
        let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_ALL).ok()?;
        let opts = dialog.GetOptions().ok()?;
        let next_opts = if pick_folder {
            opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM
        } else {
            opts | FOS_FORCEFILESYSTEM
        };
        dialog.SetOptions(next_opts).ok()?;

        if !pick_folder {
            let filter = [COMDLG_FILTERSPEC {
                pszName: w!("GGUF Models"),
                pszSpec: w!("*.gguf"),
            }];
            let _ = dialog.SetFileTypes(&filter);
        }

        if dialog.Show(Some(hwnd)).is_err() {
            return None;
        }
        let item = dialog.GetResult().ok()?;
        let pwstr = item.GetDisplayName(SIGDN_FILESYSPATH).ok()?;
        let path_str = pwstr.to_string().ok();
        CoTaskMemFree(Some(pwstr.0.cast()));
        path_str.map(PathBuf::from)
    }
}

fn spawn_ide_window(state: &AppState, msg: &Value) {
    let target = msg
        .get("target")
        .and_then(|v| v.as_str())
        .unwrap_or("editor");
    let workspace = msg
        .get("workspaceRoot")
        .and_then(|v| v.as_str())
        .filter(|s| !s.trim().is_empty() && *s != ".")
        .map(PathBuf::from)
        .unwrap_or_else(|| state.workspace_root.borrow().clone());

    let Some(ide_bin) = find_ide_binary(state.exe_dir.as_deref(), state.cwd.as_deref()) else {
        post_to_webview(
            state,
            &json!({
                "type": "agent_event",
                "event": { "type": "error", "message": "BrexCode IDE binary (brexcode.exe) not found." }
            }),
        );
        return;
    };

    let mut cmd = Command::new(ide_bin);
    cmd.arg(&workspace);

    if let Some(rel) = msg.get("relativePath").and_then(|v| v.as_str())
        && !rel.contains("..")
        && !Path::new(rel).is_absolute()
    {
        let full = workspace.join(rel);
        if full.is_file() {
            cmd.arg(full);
        }
    }

    let mut envs: HashMap<&str, String> = HashMap::new();
    envs.insert("BREXCODE_IDE_MODE", "1".to_owned());
    envs.insert("BREXCODE_ENGINE_URL", state.engine_url.clone());
    if !state.auth_token.is_empty() {
        envs.insert("BREXCODE_ENGINE_TOKEN", state.auth_token.clone());
    }
    envs.insert("BREXCODE_OPEN_SIDEBAR", "1".to_owned());
    if target == "terminal" {
        envs.insert("BREXCODE_OPEN_TERMINAL", "1".to_owned());
    }
    if let Some(conv_id) = msg.get("conversationId").and_then(|v| v.as_str()) {
        envs.insert("BREXCODE_ACTIVE_CONVERSATION", conv_id.to_owned());
    }
    for (k, v) in envs {
        cmd.env(k, v);
    }

    let _ = cmd.spawn();
}

fn handle_web_message(state: &AppState, raw: &str) {
    let Ok(msg) = serde_json::from_str::<Value>(raw) else {
        return;
    };
    let kind = msg.get("type").and_then(|v| v.as_str()).unwrap_or("");
    match kind {
        "open_workspace_folder" => {
            if let Some(folder) = pick_path_dialog(state.hwnd, true) {
                *state.workspace_root.borrow_mut() = folder.clone();
                let name = folder
                    .file_name()
                    .and_then(|n| n.to_str())
                    .unwrap_or("Workspace")
                    .to_owned();
                post_to_webview(
                    state,
                    &json!({
                        "type": "workspace_changed",
                        "workspaceRoot": folder.to_string_lossy(),
                        "workspaceName": name
                    }),
                );
            }
        }
        "pick_gguf_file" => {
            if let Some(file_path) = pick_path_dialog(state.hwnd, false) {
                post_to_webview(
                    state,
                    &json!({
                        "type": "gguf_file_picked",
                        "filePath": file_path.to_string_lossy()
                    }),
                );
            }
        }
        "switch_to_ide" => {
            spawn_ide_window(state, &msg);
        }
        _ => {}
    }
}
