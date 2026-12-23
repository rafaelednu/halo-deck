use serde::Serialize;
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Instant;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordGuild {
    pub id: String,
    pub name: String,
    pub icon_url: Option<String>,
    pub initials: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordChannel {
    pub id: String,
    pub guild_id: String,
    pub name: String,
    pub kind: String,
    pub user_count: Option<u32>,
    pub parent_id: Option<String>,
    pub category_name: Option<String>,
    pub position: i32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordVoiceParticipant {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    pub avatar_url: Option<String>,
    pub volume: u32,
    pub muted: bool,
    pub deafened: bool,
    pub speaking: bool,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordSelfUser {
    pub user_id: String,
    pub username: String,
    pub display_name: String,
    pub avatar_url: Option<String>,
    pub muted: bool,
    pub deafened: bool,
    pub status: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordState {
    pub connected: bool,
    pub connecting: bool,
    pub latency_ms: Option<u64>,
    pub error: Option<String>,
    pub guilds: Vec<DiscordGuild>,
    pub selected_guild_id: Option<String>,
    pub channels: Vec<DiscordChannel>,
    pub active_voice_channel_id: Option<String>,
    pub active_voice_channel_name: Option<String>,
    pub participants: Vec<DiscordVoiceParticipant>,
    pub self_user: Option<DiscordSelfUser>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordAuthorizeResult {
    pub access_token: String,
    pub state: DiscordState,
}

fn url_encode_form(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for byte in input.bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(byte as char);
            }
            b' ' => out.push('+'),
            _ => {
                out.push_str(&format!("%{byte:02X}"));
            }
        }
    }
    out
}

impl DiscordState {
    pub fn disconnected(error: Option<String>) -> Self {
        Self {
            connected: false,
            connecting: false,
            latency_ms: None,
            error,
            guilds: Vec::new(),
            selected_guild_id: None,
            channels: Vec::new(),
            active_voice_channel_id: None,
            active_voice_channel_name: None,
            participants: Vec::new(),
            self_user: None,
        }
    }
}

fn guild_initials(name: &str) -> String {
    let words: Vec<&str> = name.split_whitespace().collect();
    if words.is_empty() {
        return "D".to_string();
    }
    let mut out = String::new();
    for word in words.iter().take(2) {
        if let Some(ch) = word.chars().next() {
            out.push(ch.to_ascii_uppercase());
        }
    }
    if out.is_empty() {
        "D".to_string()
    } else {
        out
    }
}

fn build_avatar_url(user_id: &str, avatar_hash: Option<&str>) -> Option<String> {
    let raw = avatar_hash?.trim();
    if raw.is_empty() || user_id.is_empty() {
        return None;
    }
    if raw.starts_with("https://") || raw.starts_with("http://") || raw.starts_with("data:") {
        return Some(raw.to_string());
    }
    let ext = if raw.starts_with("a_") { "gif" } else { "png" };
    Some(format!(
        "https://cdn.discordapp.com/avatars/{user_id}/{raw}.{ext}?size=64"
    ))
}

fn build_guild_icon_url(guild_id: &str, icon_hash: Option<&str>) -> Option<String> {
    let raw = icon_hash?.trim();
    if raw.is_empty() || guild_id.is_empty() {
        return None;
    }
    if raw.starts_with("https://") || raw.starts_with("http://") || raw.starts_with("data:") {
        return Some(raw.to_string());
    }
    let ext = if raw.starts_with("a_") { "gif" } else { "png" };
    Some(format!(
        "https://cdn.discordapp.com/icons/{guild_id}/{raw}.{ext}?size=64"
    ))
}

#[cfg(target_os = "windows")]
mod ipc_impl {
    use super::*;
    use serde_json::{Value, json};
    use std::fs::{File, OpenOptions};
    use std::io::{Read, Write};

    const OP_HANDSHAKE: u32 = 0;
    const OP_FRAME: u32 = 1;
    const OP_CLOSE: u32 = 2;
    const OP_PING: u32 = 3;
    const OP_PONG: u32 = 4;

    pub struct IpcConnection {
        pipe: File,
        nonce_counter: u64,
        authenticated: bool,
        client_id: String,
        selected_guild_id: Option<String>,
        last_voice_guild_id: Option<String>,
        subscribed_voice_channel_id: Option<String>,
        speaking_users: HashSet<String>,
        cached_guilds: Vec<DiscordGuild>,
        guilds_fetched_at: Option<Instant>,
        cached_channels_guild_id: Option<String>,
        cached_channels: Vec<DiscordChannel>,
        channels_fetched_at: Option<Instant>,
        self_user_id: Option<String>,
        self_username: Option<String>,
        self_display_name: Option<String>,
        self_avatar_url: Option<String>,
    }

    impl IpcConnection {
        fn open_pipe() -> Result<File, String> {
            for idx in 0..10 {
                let pipe_path = format!(r"\\.\pipe\discord-ipc-{idx}");
                if let Ok(file) = OpenOptions::new().read(true).write(true).open(&pipe_path) {
                    return Ok(file);
                }
            }
            Err("No se detectó Discord Desktop abierto (pipe discord-ipc-0..9 no disponible).".to_string())
        }

        fn write_frame(&mut self, opcode: u32, payload: &Value) -> Result<(), String> {
            let body = serde_json::to_vec(payload)
                .map_err(|e| format!("Error serializando payload RPC: {e}"))?;
            let mut header = [0u8; 8];
            header[0..4].copy_from_slice(&opcode.to_le_bytes());
            header[4..8].copy_from_slice(&(body.len() as u32).to_le_bytes());
            self.pipe
                .write_all(&header)
                .map_err(|e| format!("Error escribiendo cabecera IPC: {e}"))?;
            self.pipe
                .write_all(&body)
                .map_err(|e| format!("Error escribiendo cuerpo IPC: {e}"))?;
            self.pipe
                .flush()
                .map_err(|e| format!("Error enviando trama IPC: {e}"))?;
            Ok(())
        }

        fn read_frame(&mut self) -> Result<(u32, Value), String> {
            let mut header = [0u8; 8];
            self.pipe
                .read_exact(&mut header)
                .map_err(|e| format!("Conexión Discord IPC cerrada: {e}"))?;
            let opcode = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
            let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
            if len > 4 * 1024 * 1024 {
                return Err("Trama Discord IPC excede el límite permitido.".to_string());
            }
            let mut buf = vec![0u8; len];
            self.pipe
                .read_exact(&mut buf)
                .map_err(|e| format!("Error leyendo cuerpo Discord IPC: {e}"))?;
            let val: Value = serde_json::from_slice(&buf)
                .map_err(|e| format!("JSON inválido desde Discord IPC: {e}"))?;
            Ok((opcode, val))
        }

        fn next_nonce(&mut self) -> String {
            self.nonce_counter = self.nonce_counter.wrapping_add(1);
            format!("halo-{}", self.nonce_counter)
        }

        fn process_dispatch_event(&mut self, frame: &Value) {
            let evt = frame.get("evt").and_then(Value::as_str).unwrap_or("");
            let data = frame.get("data");
            match evt {
                "SPEAKING_START" => {
                    if let Some(uid) = data
                        .and_then(|d| d.get("user_id"))
                        .and_then(Value::as_str)
                    {
                        self.speaking_users.insert(uid.to_string());
                    }
                }
                "SPEAKING_STOP" => {
                    if let Some(uid) = data
                        .and_then(|d| d.get("user_id"))
                        .and_then(Value::as_str)
                    {
                        self.speaking_users.remove(uid);
                    }
                }
                _ => {}
            }
        }

        fn send_cmd(
            &mut self,
            cmd: &str,
            args: Option<Value>,
            evt: Option<&str>,
        ) -> Result<Value, String> {
            self.send_cmd_max_frames(cmd, args, evt, 24)
        }

        fn send_cmd_max_frames(
            &mut self,
            cmd: &str,
            args: Option<Value>,
            evt: Option<&str>,
            max_frames: usize,
        ) -> Result<Value, String> {
            let nonce = self.next_nonce();
            let mut payload = json!({
                "cmd": cmd,
                "nonce": nonce,
            });
            if let Some(a) = args {
                payload["args"] = a;
            }
            if let Some(e) = evt {
                payload["evt"] = Value::String(e.to_string());
            }
            self.write_frame(OP_FRAME, &payload)?;

            for _ in 0..max_frames {
                let (op, frame) = self.read_frame()?;
                if op == OP_PING {
                    let _ = self.write_frame(OP_PONG, &frame);
                    continue;
                }
                if op == OP_CLOSE {
                    let msg = frame
                        .get("message")
                        .and_then(Value::as_str)
                        .unwrap_or("Discord cerró la sesión IPC.");
                    return Err(msg.to_string());
                }
                if frame.get("nonce").and_then(Value::as_str) == Some(nonce.as_str()) {
                    if frame.get("evt").and_then(Value::as_str) == Some("ERROR") {
                        let err_msg = frame
                            .get("data")
                            .and_then(|d| d.get("message"))
                            .and_then(Value::as_str)
                            .unwrap_or("Error RPC de Discord");
                        return Err(err_msg.to_string());
                    }
                    return Ok(frame);
                }
                self.process_dispatch_event(&frame);
            }
            Err(format!("Tiempo de espera agotado esperando respuesta RPC de {cmd}."))
        }

        pub fn authorize_code(client_id: &str) -> Result<String, String> {
            let clean_client = client_id.trim();
            if clean_client.is_empty() {
                return Err(
                    "Ingresa primero tu Discord Client ID en Ajustes de Widget Studio."
                        .to_string(),
                );
            }
            let pipe = Self::open_pipe()?;
            let mut conn = Self {
                pipe,
                nonce_counter: 0,
                authenticated: false,
                client_id: clean_client.to_string(),
                selected_guild_id: None,
                last_voice_guild_id: None,
                subscribed_voice_channel_id: None,
                speaking_users: HashSet::new(),
                cached_guilds: Vec::new(),
                guilds_fetched_at: None,
                cached_channels_guild_id: None,
                cached_channels: Vec::new(),
                channels_fetched_at: None,
                self_user_id: None,
                self_username: None,
                self_display_name: None,
                self_avatar_url: None,
            };

            conn.write_frame(
                OP_HANDSHAKE,
                &json!({
                    "v": 1,
                    "client_id": clean_client
                }),
            )?;

            let (op, ready) = conn.read_frame()?;
            if op == OP_CLOSE {
                let msg = ready
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("Handshake rechazado por Discord (verifica el Client ID).");
                return Err(msg.to_string());
            }

            let resp = conn.send_cmd_max_frames(
                "AUTHORIZE",
                Some(json!({
                    "client_id": clean_client,
                    "scopes": ["rpc", "rpc.voice.read", "rpc.voice.write"]
                })),
                None,
                120,
            )?;

            let code = resp
                .get("data")
                .and_then(|d| d.get("code"))
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    "Discord no devolvió código de autorización. Acepta el diálogo en Discord Desktop."
                        .to_string()
                })?;

            Ok(code.to_string())
        }

        pub fn connect(client_id: &str, access_token: Option<&str>) -> Result<Self, String> {
            let clean_client = client_id.trim();
            if clean_client.is_empty() {
                return Err(
                    "Configura el Client ID de Discord en Widget Studio para conectar vía IPC."
                        .to_string(),
                );
            }
            let pipe = Self::open_pipe()?;
            let mut conn = Self {
                pipe,
                nonce_counter: 0,
                authenticated: false,
                client_id: clean_client.to_string(),
                selected_guild_id: None,
                last_voice_guild_id: None,
                subscribed_voice_channel_id: None,
                speaking_users: HashSet::new(),
                cached_guilds: Vec::new(),
                guilds_fetched_at: None,
                cached_channels_guild_id: None,
                cached_channels: Vec::new(),
                channels_fetched_at: None,
                self_user_id: None,
                self_username: None,
                self_display_name: None,
                self_avatar_url: None,
            };

            conn.write_frame(
                OP_HANDSHAKE,
                &json!({
                    "v": 1,
                    "client_id": clean_client
                }),
            )?;

            let (op, ready) = conn.read_frame()?;
            if op == OP_CLOSE {
                let msg = ready
                    .get("message")
                    .and_then(Value::as_str)
                    .unwrap_or("Handshake rechazado por Discord (verifica el Client ID).");
                return Err(msg.to_string());
            }

            if let Some(user) = ready.get("data").and_then(|d| d.get("user")) {
                let uid = user
                    .get("id")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                let username = user
                    .get("username")
                    .and_then(Value::as_str)
                    .unwrap_or("Usuario")
                    .to_string();
                let display_name = user
                    .get("global_name")
                    .and_then(Value::as_str)
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or(&username)
                    .to_string();
                let avatar_url = build_avatar_url(
                    &uid,
                    user.get("avatar").and_then(Value::as_str),
                );
                conn.self_user_id = Some(uid);
                conn.self_username = Some(username);
                conn.self_display_name = Some(display_name);
                conn.self_avatar_url = avatar_url;
            }

            if let Some(tok) = access_token.map(str::trim).filter(|s| !s.is_empty()) {
                let auth_res = conn.send_cmd(
                    "AUTHENTICATE",
                    Some(json!({ "access_token": tok })),
                    None,
                )?;
                if let Some(user) = auth_res.get("data").and_then(|d| d.get("user")) {
                    let uid = user
                        .get("id")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    let username = user
                        .get("username")
                        .and_then(Value::as_str)
                        .unwrap_or("Usuario")
                        .to_string();
                    let display_name = user
                        .get("global_name")
                        .and_then(Value::as_str)
                        .filter(|s| !s.trim().is_empty())
                        .unwrap_or(&username)
                        .to_string();
                    conn.self_avatar_url = build_avatar_url(
                        &uid,
                        user.get("avatar").and_then(Value::as_str),
                    );
                    conn.self_user_id = Some(uid);
                    conn.self_username = Some(username);
                    conn.self_display_name = Some(display_name);
                }
                conn.authenticated = true;
            }

            Ok(conn)
        }

        fn ensure_speaking_subscription(&mut self, voice_channel_id: Option<&str>) {
            let next_id = voice_channel_id.map(str::to_string);
            if self.subscribed_voice_channel_id == next_id {
                return;
            }
            if let Some(prev) = self.subscribed_voice_channel_id.take() {
                let _ = self.send_cmd(
                    "UNSUBSCRIBE",
                    Some(json!({ "channel_id": prev })),
                    Some("SPEAKING_START"),
                );
                let _ = self.send_cmd(
                    "UNSUBSCRIBE",
                    Some(json!({ "channel_id": prev })),
                    Some("SPEAKING_STOP"),
                );
                self.speaking_users.clear();
            }
            if let Some(ch_id) = next_id {
                let _ = self.send_cmd(
                    "SUBSCRIBE",
                    Some(json!({ "channel_id": ch_id })),
                    Some("SPEAKING_START"),
                );
                let _ = self.send_cmd(
                    "SUBSCRIBE",
                    Some(json!({ "channel_id": ch_id })),
                    Some("SPEAKING_STOP"),
                );
                self.subscribed_voice_channel_id = Some(ch_id);
            }
        }

        pub fn fetch_state(&mut self, requested_guild_id: Option<&str>) -> Result<DiscordState, String> {
            let started = Instant::now();
            if let Some(gid) = requested_guild_id {
                if !gid.trim().is_empty() {
                    self.selected_guild_id = Some(gid.trim().to_string());
                }
            }

            if !self.authenticated {
                let self_user = self.self_user_id.as_ref().map(|uid| DiscordSelfUser {
                    user_id: uid.clone(),
                    username: self.self_username.clone().unwrap_or_else(|| "Usuario".into()),
                    display_name: self
                        .self_display_name
                        .clone()
                        .unwrap_or_else(|| "Usuario".into()),
                    avatar_url: self.self_avatar_url.clone(),
                    muted: false,
                    deafened: false,
                    status: "active".to_string(),
                });
                return Ok(DiscordState {
                    connected: true,
                    connecting: false,
                    latency_ms: Some(started.elapsed().as_millis().max(1) as u64),
                    error: Some(
                        "Conectado a Discord IPC. Añade un Access Token OAuth2 (scope rpc) en Widget Studio para controlar voz y canales."
                            .to_string(),
                    ),
                    guilds: Vec::new(),
                    selected_guild_id: None,
                    channels: Vec::new(),
                    active_voice_channel_id: None,
                    active_voice_channel_name: None,
                    participants: Vec::new(),
                    self_user,
                });
            }

            // 1. Voice settings (self mute / deaf)
            let voice_settings = self.send_cmd("GET_VOICE_SETTINGS", None, None).ok();
            let self_muted = voice_settings
                .as_ref()
                .and_then(|v| v.get("data"))
                .and_then(|d| d.get("mute"))
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let self_deaf = voice_settings
                .as_ref()
                .and_then(|v| v.get("data"))
                .and_then(|d| d.get("deaf"))
                .and_then(Value::as_bool)
                .unwrap_or(false);

            // 2. Selected voice channel + participants
            let voice_ch_frame = self.send_cmd("GET_SELECTED_VOICE_CHANNEL", None, None)?;
            let latency_ms = started.elapsed().as_millis().max(1) as u64;
            let voice_data = voice_ch_frame.get("data").filter(|d| !d.is_null());

            let active_voice_channel_id = voice_data
                .and_then(|d| d.get("id"))
                .and_then(Value::as_str)
                .map(str::to_string);
            let active_voice_channel_name = voice_data
                .and_then(|d| d.get("name"))
                .and_then(Value::as_str)
                .map(str::to_string);
            let voice_guild_id = voice_data
                .and_then(|d| d.get("guild_id"))
                .and_then(Value::as_str)
                .map(str::to_string);

            self.ensure_speaking_subscription(active_voice_channel_id.as_deref());

            let mut participants = Vec::new();
            if let Some(states) = voice_data
                .and_then(|d| d.get("voice_states"))
                .and_then(Value::as_array)
            {
                for st in states {
                    let user = match st.get("user") {
                        Some(u) => u,
                        None => continue,
                    };
                    let uid = user
                        .get("id")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .to_string();
                    if uid.is_empty() {
                        continue;
                    }
                    let username = user
                        .get("username")
                        .and_then(Value::as_str)
                        .unwrap_or("Usuario")
                        .to_string();
                    let display_name = st
                        .get("nick")
                        .and_then(Value::as_str)
                        .filter(|s| !s.trim().is_empty())
                        .or_else(|| {
                            user.get("global_name")
                                .and_then(Value::as_str)
                                .filter(|s| !s.trim().is_empty())
                        })
                        .unwrap_or(&username)
                        .to_string();
                    let avatar_url = build_avatar_url(
                        &uid,
                        user.get("avatar").and_then(Value::as_str),
                    );
                    let volume = st
                        .get("volume")
                        .and_then(Value::as_f64)
                        .map(|v| v.round().clamp(0.0, 200.0) as u32)
                        .unwrap_or(100);
                    let local_mute = st.get("mute").and_then(Value::as_bool).unwrap_or(false);
                    let vs = st.get("voice_state");
                    let remote_mute = vs
                        .and_then(|v| v.get("self_mute"))
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                        || vs
                            .and_then(|v| v.get("mute"))
                            .and_then(Value::as_bool)
                            .unwrap_or(false);
                    let deafened = vs
                        .and_then(|v| v.get("self_deaf"))
                        .and_then(Value::as_bool)
                        .unwrap_or(false)
                        || vs
                            .and_then(|v| v.get("deaf"))
                            .and_then(Value::as_bool)
                            .unwrap_or(false);
                    let speaking = self.speaking_users.contains(&uid);

                    participants.push(DiscordVoiceParticipant {
                        user_id: uid,
                        username,
                        display_name,
                        avatar_url,
                        volume,
                        muted: local_mute || remote_mute,
                        deafened,
                        speaking,
                    });
                }
            }

            // 3. Guilds (cached 10s so fast voice/speaking polls stay <2ms)
            let guilds_stale = self
                .guilds_fetched_at
                .map(|t| t.elapsed().as_secs() >= 10)
                .unwrap_or(true)
                || self.cached_guilds.is_empty();

            if guilds_stale {
                let mut fresh_guilds = Vec::new();
                if let Ok(guilds_frame) = self.send_cmd("GET_GUILDS", None, None) {
                    if let Some(arr) = guilds_frame
                        .get("data")
                        .and_then(|d| d.get("guilds"))
                        .and_then(Value::as_array)
                    {
                        for g in arr {
                            let id = g
                                .get("id")
                                .and_then(Value::as_str)
                                .unwrap_or("")
                                .to_string();
                            if id.is_empty() {
                                continue;
                            }
                            let name = g
                                .get("name")
                                .and_then(Value::as_str)
                                .unwrap_or("Servidor")
                                .to_string();
                            let icon_url = build_guild_icon_url(
                                &id,
                                g.get("icon_url")
                                    .and_then(Value::as_str)
                                    .or_else(|| g.get("icon").and_then(Value::as_str)),
                            );
                            fresh_guilds.push(DiscordGuild {
                                id,
                                initials: guild_initials(&name),
                                name,
                                icon_url,
                            });
                        }
                    }
                }
                if !fresh_guilds.is_empty() {
                    self.cached_guilds = fresh_guilds;
                    self.guilds_fetched_at = Some(Instant::now());
                }
            }
            let guilds = self.cached_guilds.clone();

            // Auto-follow the server when user joins or switches voice channel in Discord Desktop
            if requested_guild_id.is_none() {
                if let Some(ref vgid) = voice_guild_id {
                    if self.last_voice_guild_id.as_deref() != Some(vgid.as_str()) {
                        self.selected_guild_id = Some(vgid.clone());
                    }
                }
            }
            self.last_voice_guild_id = voice_guild_id.clone();

            if self.selected_guild_id.is_none() {
                self.selected_guild_id = voice_guild_id
                    .or_else(|| guilds.first().map(|g| g.id.clone()));
            }

            // 4. Channels of selected guild (cached 10s per guild, preserving categories & position order)
            let channels_stale = self.cached_channels_guild_id != self.selected_guild_id
                || self
                    .channels_fetched_at
                    .map(|t| t.elapsed().as_secs() >= 10)
                    .unwrap_or(true);

            if channels_stale {
                let mut fresh_channels = Vec::new();
                if let Some(gid) = self.selected_guild_id.clone() {
                    if let Ok(ch_frame) =
                        self.send_cmd("GET_CHANNELS", Some(json!({ "guild_id": gid })), None)
                    {
                        if let Some(arr) = ch_frame
                            .get("data")
                            .and_then(|d| d.get("channels"))
                            .and_then(Value::as_array)
                        {
                            // First pass: collect categories (type == 4) with their name & position
                            let mut categories: std::collections::HashMap<String, (String, i32)> =
                                std::collections::HashMap::new();
                            for c in arr {
                                if c.get("type").and_then(Value::as_u64) == Some(4) {
                                    let cid = c
                                        .get("id")
                                        .and_then(Value::as_str)
                                        .unwrap_or("")
                                        .to_string();
                                    let cname = c
                                        .get("name")
                                        .and_then(Value::as_str)
                                        .unwrap_or("")
                                        .to_string();
                                    let cpos = c
                                        .get("position")
                                        .and_then(Value::as_i64)
                                        .unwrap_or(0) as i32;
                                    if !cid.is_empty() && !cname.is_empty() {
                                        categories.insert(cid, (cname, cpos));
                                    }
                                }
                            }

                            // Second pass: collect text & voice channels with category & position
                            let mut sortable: Vec<(i32, i32, i32, DiscordChannel)> = Vec::new();
                            for c in arr {
                                let ctype = c.get("type").and_then(Value::as_u64).unwrap_or(99);
                                let (kind, kind_rank) = match ctype {
                                    0 | 5 => ("text", 0),
                                    2 | 13 => ("voice", 1),
                                    _ => continue,
                                };
                                let id = c
                                    .get("id")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .to_string();
                                let name = c
                                    .get("name")
                                    .and_then(Value::as_str)
                                    .unwrap_or("")
                                    .to_string();
                                if id.is_empty() || name.is_empty() {
                                    continue;
                                }
                                let position = c
                                    .get("position")
                                    .and_then(Value::as_i64)
                                    .unwrap_or(0) as i32;
                                let parent_id = c
                                    .get("parent_id")
                                    .and_then(Value::as_str)
                                    .map(str::trim)
                                    .filter(|s| !s.is_empty())
                                    .map(str::to_string);
                                let (category_name, cat_pos) = parent_id
                                    .as_ref()
                                    .and_then(|pid| categories.get(pid))
                                    .map(|(cname, cpos)| (Some(cname.clone()), *cpos))
                                    .unwrap_or((None, i32::MIN));

                                sortable.push((
                                    cat_pos,
                                    kind_rank,
                                    position,
                                    DiscordChannel {
                                        id,
                                        guild_id: gid.clone(),
                                        name,
                                        kind: kind.to_string(),
                                        user_count: None,
                                        parent_id,
                                        category_name,
                                        position,
                                    },
                                ));
                            }

                            sortable.sort_by(|a, b| {
                                a.0.cmp(&b.0)
                                    .then_with(|| a.1.cmp(&b.1))
                                    .then_with(|| a.2.cmp(&b.2))
                                    .then_with(|| a.3.name.to_lowercase().cmp(&b.3.name.to_lowercase()))
                            });
                            fresh_channels = sortable.into_iter().map(|(_, _, _, ch)| ch).collect();
                        }
                    }
                    self.cached_channels_guild_id = Some(gid);
                    self.cached_channels = fresh_channels;
                    self.channels_fetched_at = Some(Instant::now());
                }
            }

            let channels: Vec<DiscordChannel> = self
                .cached_channels
                .iter()
                .map(|c| {
                    let mut ch = c.clone();
                    ch.user_count = if active_voice_channel_id.as_deref() == Some(ch.id.as_str()) {
                        Some(participants.len() as u32)
                    } else {
                        None
                    };
                    ch
                })
                .collect();

            let status = if self_deaf {
                "deafened"
            } else if self_muted {
                "muted"
            } else {
                "active"
            };

            let self_user = self.self_user_id.as_ref().map(|uid| DiscordSelfUser {
                user_id: uid.clone(),
                username: self.self_username.clone().unwrap_or_else(|| "Usuario".into()),
                display_name: self
                    .self_display_name
                    .clone()
                    .unwrap_or_else(|| "Usuario".into()),
                avatar_url: self.self_avatar_url.clone(),
                muted: self_muted,
                deafened: self_deaf,
                status: status.to_string(),
            });

            Ok(DiscordState {
                connected: true,
                connecting: false,
                latency_ms: Some(latency_ms),
                error: None,
                guilds,
                selected_guild_id: self.selected_guild_id.clone(),
                channels,
                active_voice_channel_id,
                active_voice_channel_name,
                participants,
                self_user,
            })
        }

        pub fn set_mute(&mut self, muted: bool) -> Result<DiscordState, String> {
            self.send_cmd("SET_VOICE_SETTINGS", Some(json!({ "mute": muted })), None)?;
            self.fetch_state(None)
        }

        pub fn set_deafen(&mut self, deafened: bool) -> Result<DiscordState, String> {
            self.send_cmd("SET_VOICE_SETTINGS", Some(json!({ "deaf": deafened })), None)?;
            self.fetch_state(None)
        }

        pub fn select_voice_channel(
            &mut self,
            channel_id: Option<&str>,
        ) -> Result<DiscordState, String> {
            let args = match channel_id {
                Some(id) if !id.trim().is_empty() => {
                    json!({ "channel_id": id.trim(), "force": true })
                }
                _ => json!({ "channel_id": Value::Null, "force": true }),
            };
            self.send_cmd("SELECT_VOICE_CHANNEL", Some(args), None)?;
            self.fetch_state(None)
        }

        pub fn set_user_volume(
            &mut self,
            user_id: &str,
            volume: u32,
        ) -> Result<DiscordState, String> {
            let clamped = volume.min(200);
            self.send_cmd(
                "SET_USER_VOICE_SETTINGS",
                Some(json!({ "user_id": user_id, "volume": clamped })),
                None,
            )?;
            self.fetch_state(None)
        }

        pub fn set_user_mute(&mut self, user_id: &str, muted: bool) -> Result<DiscordState, String> {
            self.send_cmd(
                "SET_USER_VOICE_SETTINGS",
                Some(json!({ "user_id": user_id, "mute": muted })),
                None,
            )?;
            self.fetch_state(None)
        }

        pub fn client_id(&self) -> &str {
            &self.client_id
        }

        pub fn is_authenticated(&self) -> bool {
            self.authenticated
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod ipc_impl {
    use super::*;

    pub struct IpcConnection;

    impl IpcConnection {
        pub fn authorize_code(_client_id: &str) -> Result<String, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn connect(_client_id: &str, _access_token: Option<&str>) -> Result<Self, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn fetch_state(&mut self, _guild_id: Option<&str>) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn set_mute(&mut self, _muted: bool) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn set_deafen(&mut self, _deafened: bool) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn select_voice_channel(&mut self, _channel_id: Option<&str>) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn set_user_volume(&mut self, _user_id: &str, _volume: u32) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn set_user_mute(&mut self, _user_id: &str, _muted: bool) -> Result<DiscordState, String> {
            Err("Discord Local IPC solo está disponible en Windows.".to_string())
        }
        pub fn client_id(&self) -> &str {
            ""
        }
        pub fn is_authenticated(&self) -> bool {
            false
        }
    }
}

#[derive(Clone)]
pub struct DiscordManager {
    conn: Arc<Mutex<Option<ipc_impl::IpcConnection>>>,
}

impl DiscordManager {
    pub fn new() -> Self {
        Self {
            conn: Arc::new(Mutex::new(None)),
        }
    }

    fn connect_sync(&self, client_id: &str, access_token: Option<&str>) -> DiscordState {
        let mut guard = match self.conn.lock() {
            Ok(g) => g,
            Err(_) => return DiscordState::disconnected(Some("Error interno de bloqueo IPC.".into())),
        };
        let wants_auth = access_token
            .map(|t| !t.trim().is_empty())
            .unwrap_or(false);
        if let Some(existing) = guard.as_mut() {
            if existing.client_id() == client_id.trim()
                && (!wants_auth || existing.is_authenticated())
            {
                if let Ok(state) = existing.fetch_state(None) {
                    return state;
                }
            }
        }
        match ipc_impl::IpcConnection::connect(client_id, access_token) {
            Ok(mut conn) => match conn.fetch_state(None) {
                Ok(state) => {
                    *guard = Some(conn);
                    state
                }
                Err(err) => {
                    *guard = None;
                    DiscordState::disconnected(Some(err))
                }
            },
            Err(err) => {
                *guard = None;
                DiscordState::disconnected(Some(err))
            }
        }
    }

    fn reconnect_sync(&self, client_id: &str, access_token: Option<&str>) -> DiscordState {
        if let Ok(mut guard) = self.conn.lock() {
            *guard = None;
        }
        self.connect_sync(client_id, access_token)
    }

    fn with_conn<F>(&self, f: F) -> DiscordState
    where
        F: FnOnce(&mut ipc_impl::IpcConnection) -> Result<DiscordState, String>,
    {
        let mut guard = match self.conn.lock() {
            Ok(g) => g,
            Err(_) => return DiscordState::disconnected(Some("Error interno de bloqueo IPC.".into())),
        };
        let Some(conn) = guard.as_mut() else {
            return DiscordState::disconnected(Some(
                "No conectado a Discord Desktop.".to_string(),
            ));
        };
        match f(conn) {
            Ok(state) => state,
            Err(err) => {
                if err.contains("cerrada") || err.contains("cerró") {
                    *guard = None;
                    DiscordState::disconnected(Some(err))
                } else {
                    let mut fallback = conn
                        .fetch_state(None)
                        .unwrap_or_else(|_| DiscordState::disconnected(None));
                    fallback.error = Some(err);
                    fallback
                }
            }
        }
    }

    fn disconnect_sync(&self) -> DiscordState {
        if let Ok(mut guard) = self.conn.lock() {
            *guard = None;
        }
        DiscordState::disconnected(None)
    }
}

#[tauri::command]
pub async fn discord_authorize(
    state: tauri::State<'_, DiscordManager>,
    client_id: String,
    client_secret: String,
    redirect_uri: Option<String>,
) -> Result<DiscordAuthorizeResult, String> {
    let clean_client = client_id.trim().to_string();
    let clean_secret = client_secret.trim().to_string();
    if clean_client.is_empty() {
        return Err("Falta tu Discord Client ID. Configúralo en Ajustes de Widget Studio.".to_string());
    }
    if clean_secret.is_empty() {
        return Err("Falta tu Discord Client Secret. Cópialo desde OAuth2 en Discord Developer Portal y pégalo en Ajustes.".to_string());
    }
    let clean_redirect = redirect_uri
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("http://127.0.0.1")
        .to_string();

    // 1. Trigger native Discord Desktop OAuth2 prompt over local IPC pipe
    let client_for_ipc = clean_client.clone();
    let code = tauri::async_runtime::spawn_blocking(move || {
        ipc_impl::IpcConnection::authorize_code(&client_for_ipc)
    })
    .await
    .map_err(|e| format!("discord_authorize IPC task error: {e}"))??;

    // 2. Exchange authorization code for access_token via strict HTTPS TLS
    let body = format!(
        "grant_type=authorization_code&client_id={}&client_secret={}&code={}&redirect_uri={}",
        url_encode_form(&clean_client),
        url_encode_form(&clean_secret),
        url_encode_form(&code),
        url_encode_form(&clean_redirect),
    );

    let http = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("Error inicializando cliente HTTP: {e}"))?;

    let resp = http
        .post("https://discord.com/api/oauth2/token")
        .header("Content-Type", "application/x-www-form-urlencoded")
        .body(body)
        .send()
        .await
        .map_err(|e| format!("Error conectando con discord.com/api/oauth2/token: {e}"))?;

    let status = resp.status();
    let payload: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Respuesta inválida desde Discord OAuth2 (HTTP {status}): {e}"))?;

    if !status.is_success() {
        let detail = payload
            .get("error_description")
            .and_then(serde_json::Value::as_str)
            .or_else(|| payload.get("error").and_then(serde_json::Value::as_str))
            .or_else(|| payload.get("message").and_then(serde_json::Value::as_str))
            .unwrap_or("Error de autenticación OAuth2");
        return Err(format!(
            "Discord rechazó el intercambio de token ({detail}). Verifica Client Secret y que el Redirect URI '{clean_redirect}' esté añadido en Discord Developer Portal -> OAuth2 -> Redirects."
        ));
    }

    let access_token = payload
        .get("access_token")
        .and_then(serde_json::Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Discord OAuth2 no devolvió access_token.".to_string())?
        .to_string();

    // 3. Reconnect and authenticate local IPC with the new access_token
    let manager = state.inner().clone();
    let token_for_ipc = access_token.clone();
    let discord_state = tauri::async_runtime::spawn_blocking(move || {
        manager.reconnect_sync(&clean_client, Some(&token_for_ipc))
    })
    .await
    .map_err(|e| format!("discord_authorize connect task error: {e}"))?;

    Ok(DiscordAuthorizeResult {
        access_token,
        state: discord_state,
    })
}

#[tauri::command]
pub async fn discord_connect(
    state: tauri::State<'_, DiscordManager>,
    client_id: String,
    access_token: Option<String>,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.connect_sync(&client_id, access_token.as_deref())
    })
    .await
    .map_err(|e| format!("discord_connect task error: {e}"))
}

#[tauri::command]
pub async fn discord_get_state(
    state: tauri::State<'_, DiscordManager>,
    guild_id: Option<String>,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.with_conn(|c| c.fetch_state(guild_id.as_deref()))
    })
    .await
    .map_err(|e| format!("discord_get_state task error: {e}"))
}

#[tauri::command]
pub async fn discord_select_guild(
    state: tauri::State<'_, DiscordManager>,
    guild_id: String,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.with_conn(|c| c.fetch_state(Some(&guild_id)))
    })
    .await
    .map_err(|e| format!("discord_select_guild task error: {e}"))
}

#[tauri::command]
pub async fn discord_set_mute(
    state: tauri::State<'_, DiscordManager>,
    muted: bool,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.with_conn(|c| c.set_mute(muted)))
        .await
        .map_err(|e| format!("discord_set_mute task error: {e}"))
}

#[tauri::command]
pub async fn discord_set_deafen(
    state: tauri::State<'_, DiscordManager>,
    deafened: bool,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.with_conn(|c| c.set_deafen(deafened)))
        .await
        .map_err(|e| format!("discord_set_deafen task error: {e}"))
}

#[tauri::command]
pub async fn discord_select_voice_channel(
    state: tauri::State<'_, DiscordManager>,
    channel_id: Option<String>,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.with_conn(|c| c.select_voice_channel(channel_id.as_deref()))
    })
    .await
    .map_err(|e| format!("discord_select_voice_channel task error: {e}"))
}

#[tauri::command]
pub async fn discord_set_user_volume(
    state: tauri::State<'_, DiscordManager>,
    user_id: String,
    volume: u32,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.with_conn(|c| c.set_user_volume(&user_id, volume))
    })
    .await
    .map_err(|e| format!("discord_set_user_volume task error: {e}"))
}

#[tauri::command]
pub async fn discord_set_user_mute(
    state: tauri::State<'_, DiscordManager>,
    user_id: String,
    muted: bool,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        manager.with_conn(|c| c.set_user_mute(&user_id, muted))
    })
    .await
    .map_err(|e| format!("discord_set_user_mute task error: {e}"))
}

#[tauri::command]
pub async fn discord_disconnect_ipc(
    state: tauri::State<'_, DiscordManager>,
) -> Result<DiscordState, String> {
    let manager = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || manager.disconnect_sync())
        .await
        .map_err(|e| format!("discord_disconnect_ipc task error: {e}"))
}
