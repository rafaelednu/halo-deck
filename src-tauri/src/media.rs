use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaSession {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub app_name: String,
    pub thumbnail: Option<String>,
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
            thumbnail: None,
            is_playing: false,
            has_session: false,
        }
    }
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::MediaSession;
    use std::sync::Mutex;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{DataReader, IInputStream};
    use windows::core::Interface;

    static THUMB_CACHE: Mutex<Option<(String, Option<String>)>> = Mutex::new(None);

    fn encode_base64(input: &[u8]) -> String {
        const TABLE: &[u8; 64] =
            b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
        for chunk in input.chunks(3) {
            let b0 = chunk[0] as u32;
            let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
            let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
            let n = (b0 << 16) | (b1 << 8) | b2;
            out.push(TABLE[((n >> 18) & 0x3F) as usize] as char);
            out.push(TABLE[((n >> 12) & 0x3F) as usize] as char);
            out.push(if chunk.len() > 1 {
                TABLE[((n >> 6) & 0x3F) as usize] as char
            } else {
                '='
            });
            out.push(if chunk.len() > 2 {
                TABLE[(n & 0x3F) as usize] as char
            } else {
                '='
            });
        }
        out
    }

    fn detect_image_mime(content_type: &str, bytes: &[u8]) -> &'static str {
        let ct = content_type.trim().to_ascii_lowercase();
        if ct.starts_with("image/png") || bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
            "image/png"
        } else if ct.starts_with("image/webp")
            || (bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP")
        {
            "image/webp"
        } else if ct.starts_with("image/gif") || bytes.starts_with(b"GIF8") {
            "image/gif"
        } else if ct.starts_with("image/bmp") || bytes.starts_with(b"BM") {
            "image/bmp"
        } else {
            "image/jpeg"
        }
    }

    fn read_thumbnail_data_url(
        props: &GlobalSystemMediaTransportControlsSessionMediaProperties,
    ) -> Option<String> {
        let thumb_ref = props.Thumbnail().ok()?;
        let stream = thumb_ref.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > 2_500_000 {
            return None;
        }
        let content_type = stream
            .ContentType()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        let input_stream = stream.cast::<IInputStream>().ok()?;
        let reader = DataReader::CreateDataReader(&input_stream).ok()?;
        let loaded = reader.LoadAsync(size as u32).ok()?.join().ok()?;
        if loaded == 0 {
            return None;
        }
        let mut buf = vec![0u8; loaded as usize];
        reader.ReadBytes(&mut buf).ok()?;
        let mime = detect_image_mime(&content_type, &buf);
        Some(format!("data:{mime};base64,{}", encode_base64(&buf)))
    }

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

        let (title, artist, album, thumbnail) = match session.TryGetMediaPropertiesAsync() {
            Ok(props_op) => match props_op.join() {
                Ok(props) => {
                    let title = props.Title().map(|s| s.to_string_lossy()).unwrap_or_default();
                    let artist = props.Artist().map(|s| s.to_string_lossy()).unwrap_or_default();
                    let album = props
                        .AlbumTitle()
                        .map(|s| s.to_string_lossy())
                        .unwrap_or_default();
                    let cache_key = format!("{app_name}|{title}|{artist}|{album}");
                    let cached = THUMB_CACHE
                        .lock()
                        .ok()
                        .and_then(|guard| match guard.as_ref() {
                            Some((k, v)) if *k == cache_key => Some(v.clone()),
                            _ => None,
                        });
                    let thumb = match cached {
                        Some(v) => v,
                        None => {
                            let loaded_thumb = read_thumbnail_data_url(&props);
                            if let Ok(mut guard) = THUMB_CACHE.lock() {
                                *guard = Some((cache_key, loaded_thumb.clone()));
                            }
                            loaded_thumb
                        }
                    };
                    (title, artist, album, thumb)
                }
                Err(_) => (String::new(), String::new(), String::new(), None),
            },
            Err(_) => (String::new(), String::new(), String::new(), None),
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
                thumbnail,
                is_playing,
                has_session: true,
            };
        }

        MediaSession {
            title,
            artist,
            album,
            app_name,
            thumbnail,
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
