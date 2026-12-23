mod audio;
mod desktop_pin;
mod discord;
mod lol;
mod media;
mod metrics;

use serde::{Deserialize, Serialize};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_store::StoreExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub id: String,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

fn sanitize_widget_label(instance_id: &str) -> String {
    let clean: String = instance_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    format!("widget-{clean}")
}

#[tauri::command]
async fn list_monitors(app: tauri::AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let primary_name = app
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|m| m.name().cloned());

    let monitors = app
        .available_monitors()
        .map_err(|e| format!("Failed to list monitors: {e}"))?;

    Ok(monitors
        .into_iter()
        .enumerate()
        .map(|(idx, m)| {
            let raw_name = m
                .name()
                .cloned()
                .unwrap_or_else(|| format!("DISPLAY{}", idx + 1));
            let size = m.size();
            let pos = m.position();
            let is_primary = primary_name
                .as_ref()
                .map(|pn| pn == &raw_name)
                .unwrap_or(idx == 0);
            let clean_id = raw_name.trim_start_matches("\\\\.\\").to_string();
            let display_name = if is_primary {
                format!("{clean_id} ({}×{} Principal)", size.width, size.height)
            } else {
                format!("{clean_id} ({}×{})", size.width, size.height)
            };

            MonitorInfo {
                id: clean_id,
                name: display_name,
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
                scale_factor: m.scale_factor(),
                is_primary,
            }
        })
        .collect())
}

#[tauri::command]
async fn move_dashboard_to_monitor(app: tauri::AppHandle, monitor_id: String) -> Result<(), String> {
    let Some(main_win) = app.get_webview_window("main") else {
        return Err("Main dashboard window not found".to_string());
    };
    let monitors = app
        .available_monitors()
        .map_err(|e| format!("Failed to list monitors: {e}"))?;

    let target = monitors.into_iter().find(|m| {
        let name = m.name().map(|s| s.trim_start_matches("\\\\.\\")).unwrap_or("");
        name.eq_ignore_ascii_case(&monitor_id)
    });

    if let Some(monitor) = target {
        let pos = monitor.position();
        let size = monitor.size();
        let _ = main_win.set_position(PhysicalPosition::new(pos.x, pos.y));
        let _ = main_win.set_size(PhysicalSize::new(size.width, size.height));
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
    Ok(())
}

#[tauri::command]
async fn open_studio_window(app: tauri::AppHandle, instance_id: Option<String>) -> Result<(), String> {
    if let Some(id) = instance_id {
        if let Ok(store) = app.store("state.json") {
            let _ = store.set("studio_selected_instance_id", serde_json::Value::String(id));
            let _ = store.save();
        }
        let _ = app.emit("halo-state-updated", serde_json::json!({ "source": "rust-studio" }));
    }

    if let Some(existing) = app.get_webview_window("studio") {
        let _ = existing.show();
        let _ = existing.unminimize();
        let _ = existing.set_focus();
        return Ok(());
    }

    let url = WebviewUrl::App("index.html".into());
    WebviewWindowBuilder::new(&app, "studio", url)
        .title("Halo Deck — Widget Studio")
        .initialization_script("window.__HALO_ROUTE__ = '/studio';")
        .inner_size(1360.0, 860.0)
        .min_inner_size(1040.0, 680.0)
        .decorations(true)
        .transparent(false)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to open Widget Studio: {e}"))?;

    Ok(())
}

#[tauri::command]
async fn open_widget_window(
    app: tauri::AppHandle,
    instance_id: String,
    bounds: Option<DesktopBounds>,
    layer: Option<String>,
    locked: Option<bool>,
) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    let layer_str = layer.unwrap_or_else(|| "desktop".to_string());
    let is_locked = locked.unwrap_or(false);

    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.set_resizable(!is_locked);
        let _ = existing.show();
        let _ = desktop_pin::apply_widget_layer(&existing, &layer_str);
        return Ok(());
    }

    let route = format!("/widget/{instance_id}");
    let init_script = format!(
        "window.__HALO_ROUTE__ = {};",
        serde_json::to_string(&route).unwrap_or_else(|_| "\"/\"".to_string())
    );
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
        .title("Halo Deck Widget")
        .initialization_script(&init_script)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .skip_taskbar(true)
        .always_on_bottom(layer_str == "desktop")
        .always_on_top(layer_str == "always-on-top")
        .resizable(!is_locked);

    if let Some(b) = bounds {
        builder = builder
            .position(b.x, b.y)
            .inner_size(b.width.max(200.0), b.height.max(140.0));
    } else {
        builder = builder.inner_size(420.0, 300.0).center();
    }

    let win = builder
        .build()
        .map_err(|e| format!("Failed to create desktop widget window: {e}"))?;
    let _ = desktop_pin::apply_widget_layer(&win, &layer_str);
    Ok(())
}

#[tauri::command]
async fn close_widget_window(app: tauri::AppHandle, instance_id: String) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
async fn pin_widget_to_desktop(app: tauri::AppHandle, label: String, layer: Option<String>) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(&label) {
        desktop_pin::apply_widget_layer(&win, layer.as_deref().unwrap_or("desktop"))?;
    }
    Ok(())
}

#[tauri::command]
async fn set_widget_window_layer(
    app: tauri::AppHandle,
    instance_id: String,
    layer: String,
) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_always_on_top(layer == "always-on-top");
        let _ = win.set_always_on_bottom(layer == "desktop");
        desktop_pin::apply_widget_layer(&win, &layer)?;
    }
    Ok(())
}

#[tauri::command]
async fn set_widget_window_locked(
    app: tauri::AppHandle,
    instance_id: String,
    locked: bool,
) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.set_resizable(!locked);
    }
    Ok(())
}

#[tauri::command]
async fn show_main_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.show();
        let _ = main_win.unminimize();
        let _ = main_win.set_focus();
    }
    Ok(())
}

#[tauri::command]
async fn hide_main_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.hide();
    }
    Ok(())
}

#[tauri::command]
async fn save_and_run_installer(
    app: tauri::AppHandle,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<(), String> {
    let clean_name = file_name.trim();
    if !clean_name.ends_with(".exe")
        || clean_name.contains('\\')
        || clean_name.contains('/')
        || clean_name.contains("..")
    {
        return Err("Nombre de instalador no válido".to_string());
    }
    let dest = std::env::temp_dir().join(clean_name);
    std::fs::write(&dest, &bytes).map_err(|e| format!("Error al guardar instalador: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let path_str = dest.to_string_lossy().to_string();
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &path_str])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("No se pudo iniciar el instalador: {e}"))?;
    }

    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn launch_target(target: String) -> Result<(), String> {
    let trimmed = target.trim();
    if trimmed.is_empty() {
        return Err("Empty launch target".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        std::process::Command::new("cmd")
            .args(["/C", "start", "", trimmed])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to launch target: {e}"))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = trimmed;
    }

    Ok(())
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let open_studio =
        MenuItem::with_id(app, "open_studio", "Abrir Widget Studio", true, None::<&str>)?;
    let open_dashboard =
        MenuItem::with_id(app, "open_dashboard", "Abrir Edge Dashboard", true, None::<&str>)?;
    let toggle_edit =
        MenuItem::with_id(app, "toggle_edit", "Alternar Modo Edición", true, None::<&str>)?;
    let toggle_lock_all = MenuItem::with_id(
        app,
        "toggle_lock_all",
        "Bloquear / Desbloquear todos los widgets",
        true,
        None::<&str>,
    )?;
    let check_updates = MenuItem::with_id(
        app,
        "check_updates",
        "Buscar actualizaciones",
        true,
        None::<&str>,
    )?;
    let toggle_autostart =
        MenuItem::with_id(app, "toggle_autostart", "Iniciar con Windows", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open_studio,
            &open_dashboard,
            &toggle_edit,
            &toggle_lock_all,
            &check_updates,
            &toggle_autostart,
            &sep,
            &quit_item,
        ],
    )?;

    let mut tray_builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Halo Deck")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open_studio" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_studio_window(handle, None).await;
                });
            }
            "open_dashboard" => {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.show();
                    let _ = main_win.unminimize();
                    let _ = main_win.set_focus();
                }
            }
            "toggle_edit" => {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.show();
                    let _ = main_win.emit("halo-toggle-edit", ());
                }
            }
            "toggle_lock_all" => {
                let _ = app.emit("halo-toggle-lock-all", ());
            }
            "check_updates" => {
                let handle = app.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_studio_window(handle.clone(), None).await;
                    let _ = handle.emit("halo-check-updates", ());
                });
            }
            "toggle_autostart" => {
                let manager = app.autolaunch();
                if let Ok(enabled) = manager.is_enabled() {
                    if enabled {
                        let _ = manager.disable();
                    } else {
                        let _ = manager.enable();
                    }
                }
            }
            "quit" => {
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let handle = tray.app_handle().clone();
                tauri::async_runtime::spawn(async move {
                    let _ = open_studio_window(handle, None).await;
                });
            }
        });

    if let Some(icon) = app.default_window_icon() {
        tray_builder = tray_builder.icon(icon.clone());
    }

    tray_builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            // Focus existing Studio or visible Main window; if hidden in tray/desktop-widgets mode, open Studio
            if let Some(studio) = app.get_webview_window("studio") {
                let _ = studio.unminimize();
                let _ = studio.show();
                let _ = studio.set_focus();
                return;
            }
            if let Some(main_win) = app.get_webview_window("main") {
                if main_win.is_visible().unwrap_or(false) {
                    let _ = main_win.unminimize();
                    let _ = main_win.show();
                    let _ = main_win.set_focus();
                    return;
                }
            }
            let handle = app.clone();
            tauri::async_runtime::spawn(async move {
                let _ = open_studio_window(handle, None).await;
            });
        }))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(metrics::MetricsState::new())
        .manage(discord::DiscordManager::new())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            setup_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            metrics::system_metrics,
            media::media_session,
            media::media_control,
            audio::audio_state,
            audio::audio_set_volume,
            audio::audio_step_volume,
            audio::audio_toggle_mute,
            audio::audio_set_default_device,
            discord::discord_authorize,
            discord::discord_connect,
            discord::discord_get_state,
            discord::discord_select_guild,
            discord::discord_set_mute,
            discord::discord_set_deafen,
            discord::discord_select_voice_channel,
            discord::discord_set_user_volume,
            discord::discord_set_user_mute,
            discord::discord_disconnect_ipc,
            lol::lol_live_game_data,
            list_monitors,
            move_dashboard_to_monitor,
            open_studio_window,
            open_widget_window,
            close_widget_window,
            pin_widget_to_desktop,
            set_widget_window_layer,
            set_widget_window_locked,
            show_main_window,
            hide_main_window,
            save_and_run_installer,
            launch_target,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
