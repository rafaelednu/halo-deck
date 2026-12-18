mod audio;
mod desktop_pin;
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
fn list_monitors(app: tauri::AppHandle) -> Result<Vec<MonitorInfo>, String> {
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
fn move_dashboard_to_monitor(app: tauri::AppHandle, monitor_id: String) -> Result<(), String> {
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
fn open_studio_window(app: tauri::AppHandle, instance_id: Option<String>) -> Result<(), String> {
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

    let url = WebviewUrl::App("index.html#/studio".into());
    WebviewWindowBuilder::new(&app, "studio", url)
        .title("Halo Deck — Widget Studio")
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
fn open_widget_window(
    app: tauri::AppHandle,
    instance_id: String,
    bounds: Option<DesktopBounds>,
) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    if let Some(existing) = app.get_webview_window(&label) {
        let _ = existing.show();
        let _ = desktop_pin::pin_widget_window(&existing);
        return Ok(());
    }

    let route = format!("index.html#/widget/{instance_id}");
    let mut builder = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(route.into()))
        .title("Halo Deck Widget")
        .decorations(false)
        .transparent(true)
        .skip_taskbar(true)
        .always_on_bottom(true)
        .resizable(true);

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
    let _ = desktop_pin::pin_widget_window(&win);
    Ok(())
}

#[tauri::command]
fn close_widget_window(app: tauri::AppHandle, instance_id: String) -> Result<(), String> {
    let label = sanitize_widget_label(&instance_id);
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.close();
    }
    Ok(())
}

#[tauri::command]
fn pin_widget_to_desktop(app: tauri::AppHandle, label: String) -> Result<(), String> {
    if let Some(win) = app.get_webview_window(&label) {
        desktop_pin::pin_widget_window(&win)?;
    }
    Ok(())
}

#[tauri::command]
fn launch_target(target: String) -> Result<(), String> {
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
    let open_dashboard =
        MenuItem::with_id(app, "open_dashboard", "Abrir Edge Dashboard", true, None::<&str>)?;
    let open_studio =
        MenuItem::with_id(app, "open_studio", "Abrir Widget Studio", true, None::<&str>)?;
    let toggle_edit =
        MenuItem::with_id(app, "toggle_edit", "Alternar Modo Edición", true, None::<&str>)?;
    let toggle_autostart =
        MenuItem::with_id(app, "toggle_autostart", "Iniciar con Windows", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &open_dashboard,
            &open_studio,
            &toggle_edit,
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
            "open_dashboard" => {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.show();
                    let _ = main_win.unminimize();
                    let _ = main_win.set_focus();
                }
            }
            "open_studio" => {
                let _ = open_studio_window(app.clone(), None);
            }
            "toggle_edit" => {
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.show();
                    let _ = main_win.emit("halo-toggle-edit", ());
                }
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
                let app = tray.app_handle();
                if let Some(main_win) = app.get_webview_window("main") {
                    let _ = main_win.show();
                    let _ = main_win.unminimize();
                    let _ = main_win.set_focus();
                }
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
            list_monitors,
            move_dashboard_to_monitor,
            open_studio_window,
            open_widget_window,
            close_widget_window,
            pin_widget_to_desktop,
            launch_target,
        ])
        .run(tauri::generate_context!())
        .expect("error while building tauri application");
}
