#[cfg(target_os = "windows")]
mod win_impl {
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GWLP_HWNDPARENT, GWL_EXSTYLE, GetWindowLongPtrW,
        HWND_BOTTOM, HWND_NOTOPMOST, HWND_TOPMOST, SMTO_NORMAL, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SendMessageTimeoutW, SetWindowLongPtrW, SetWindowPos, WS_EX_TOOLWINDOW,
    };
    use windows::core::{BOOL, PCWSTR, w};

    unsafe extern "system" fn find_workerw_proc(hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            let shell = FindWindowExW(Some(hwnd), None, w!("SHELLDLL_DefView"), PCWSTR::null());
            if let Ok(shell_hwnd) = shell {
                if !shell_hwnd.0.is_null() {
                    if let Ok(workerw) =
                        FindWindowExW(None, Some(hwnd), w!("WorkerW"), PCWSTR::null())
                    {
                        if !workerw.0.is_null() {
                            let target = lparam.0 as *mut HWND;
                            *target = workerw;
                            return BOOL(0);
                        }
                    }
                    // Fallback (Windows 11 24H2+ where SHELLDLL_DefView may sit directly under Progman)
                    let target = lparam.0 as *mut HWND;
                    *target = hwnd;
                    return BOOL(0);
                }
            }
            BOOL(1)
        }
    }

    fn resolve_desktop_owner() -> Option<HWND> {
        unsafe {
            let Ok(progman) = FindWindowW(w!("Progman"), PCWSTR::null()) else {
                return None;
            };
            if progman.0.is_null() {
                return None;
            }
            // Spawn WorkerW behind desktop icons if not yet created
            let _ = SendMessageTimeoutW(
                progman,
                0x052C,
                WPARAM(0x0D),
                LPARAM(0x1),
                SMTO_NORMAL,
                1000,
                None,
            );

            let mut workerw = HWND(std::ptr::null_mut());
            let _ = EnumWindows(
                Some(find_workerw_proc),
                LPARAM(&mut workerw as *mut HWND as isize),
            );

            if !workerw.0.is_null() {
                return Some(workerw);
            }
            if let Ok(child_worker) =
                FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null())
            {
                if !child_worker.0.is_null() {
                    return Some(child_worker);
                }
            }
            Some(progman)
        }
    }

    pub fn apply_layer(window: &tauri::WebviewWindow, layer: &str) -> Result<(), String> {
        let raw_hwnd = window
            .hwnd()
            .map_err(|e| format!("Failed to get window HWND: {e}"))?;
        let hwnd = HWND(raw_hwnd.0);

        unsafe {
            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex_style | (WS_EX_TOOLWINDOW.0 as isize));

            match layer {
                "always-on-top" => {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, 0);
                    SetWindowPos(
                        hwnd,
                        Some(HWND_TOPMOST),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    )
                    .map_err(|e| format!("SetWindowPos topmost failed: {e}"))?;
                }
                "normal" => {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, 0);
                    SetWindowPos(
                        hwnd,
                        Some(HWND_NOTOPMOST),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    )
                    .map_err(|e| format!("SetWindowPos normal failed: {e}"))?;
                }
                _ => {
                    // "desktop": above wallpaper, below all apps, survives Win+D
                    if let Some(owner) = resolve_desktop_owner() {
                        SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, owner.0 as isize);
                    }
                    SetWindowPos(
                        hwnd,
                        Some(HWND_BOTTOM),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    )
                    .map_err(|e| format!("SetWindowPos bottom failed: {e}"))?;
                }
            }
        }
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    pub fn apply_layer(_window: &tauri::WebviewWindow, _layer: &str) -> Result<(), String> {
        Ok(())
    }
}

pub fn apply_widget_layer(window: &tauri::WebviewWindow, layer: &str) -> Result<(), String> {
    win_impl::apply_layer(window, layer)
}

pub fn pin_widget_window(window: &tauri::WebviewWindow) -> Result<(), String> {
    win_impl::apply_layer(window, "desktop")
}
