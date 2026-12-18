use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSession {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_name: String,
    pub is_playing: bool,
    pub has_session: bool,
}

impl MediaSession {
    fn empty() -> Self {
        Self {
            title: "Sin reproducción".to_string(),
            artist: "".to_string(),
            album: "".to_string(),
            app_name: "".to_string(),
            is_playing: false,
            has_session: false,
        }
    }
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::MediaSession;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };

    pub fn get_session() -> MediaSession {
        let Ok(op) = GlobalSystemMediaTransportControlsSessionManager::RequestAsync() else {
            return MediaSession::empty();
        };
        let Ok(manager) = op.join() else {
            return MediaSession::empty();
        };
        let Ok(session) = manager.GetCurrentSession() else {
            return MediaSession::empty();
        };

        let app_name = session
            .SourceAppUserModelId()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();

        let is_playing = session
            .GetPlaybackInfo()
            .and_then(|info| info.PlaybackStatus())
            .map(|status| status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
            .unwrap_or(false);

        let (title, artist, album) = match session.TryGetMediaPropertiesAsync() {
            Ok(props_op) => match props_op.join() {
                Ok(props) => (
                    props.Title().map(|s| s.to_string_lossy()).unwrap_or_default(),
                    props.Artist().map(|s| s.to_string_lossy()).unwrap_or_default(),
                    props.AlbumTitle().map(|s| s.to_string_lossy()).unwrap_or_default(),
                ),
                Err(_) => (String::new(), String::new(), String::new()),
            },
            Err(_) => (String::new(), String::new(), String::new()),
        };

        if title.is_empty() && artist.is_empty() {
            return MediaSession {
                title: if app_name.is_empty() {
                    "Sin reproducción".to_string()
                } else {
                    app_name.clone()
                },
                artist: String::new(),
                album,
                app_name,
                is_playing,
                has_session: true,
            };
        }

        MediaSession {
            title,
            artist,
            album,
            app_name,
            is_playing,
            has_session: true,
        }
    }

    pub fn control(action: &str) -> Result<(), String> {
        let op = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|e| format!("SMTC RequestAsync error: {e}"))?;
        let manager = op
            .join()
            .map_err(|e| format!("SMTC Manager join error: {e}"))?;
        let session = manager
            .GetCurrentSession()
            .map_err(|_| "No active media session".to_string())?;

        match action {
            "play_pause" => {
                let res = session
                    .TryTogglePlayPauseAsync()
                    .map_err(|e| format!("TryTogglePlayPauseAsync error: {e}"))?;
                let _ = res.join();
            }
            "next" => {
                let res = session
                    .TrySkipNextAsync()
                    .map_err(|e| format!("TrySkipNextAsync error: {e}"))?;
                let _ = res.join();
            }
            "previous" => {
                let res = session
                    .TrySkipPreviousAsync()
                    .map_err(|e| format!("TrySkipPreviousAsync error: {e}"))?;
                let _ = res.join();
            }
            other => return Err(format!("Unknown media action: {other}")),
        }
        Ok(())
    }
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    use super::MediaSession;

    pub fn get_session() -> MediaSession {
        MediaSession::empty()
    }

    pub fn control(_action: &str) -> Result<(), String> {
        Ok(())
    }
}

#[tauri::command]
pub async fn media_session() -> Result<MediaSession, String> {
    tauri::async_runtime::spawn_blocking(win_impl::get_session)
        .await
        .map_err(|e| format!("media_session task error: {e}"))
}

#[tauri::command]
pub async fn media_control(action: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || win_impl::control(&action))
        .await
        .map_err(|e| format!("media_control task error: {e}"))?
}
