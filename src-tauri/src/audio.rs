use serde::Serialize;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AudioDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioState {
    pub volume: f32,
    pub muted: bool,
    pub default_device_id: String,
    pub default_device_name: String,
    pub devices: Vec<AudioDevice>,
}

#[cfg(target_os = "windows")]
mod win_impl {
    use super::{AudioDevice, AudioState};
    use std::ffi::c_void;
    use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        DEVICE_STATE_ACTIVE, ERole, IMMDevice, IMMDeviceEnumerator, MMDeviceEnumerator, eConsole,
        eRender,
    };
    use windows::Win32::System::Com::StructuredStorage::{
        PropVariantClear, PropVariantToStringAlloc,
    };
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree,
        STGM_READ,
    };
    use windows::core::{GUID, HRESULT, IUnknown, PCWSTR};

    // PolicyConfigClient CLSID: {870af99c-171d-4f9e-af0d-e63df40c2bc9}
    const CLSID_POLICY_CONFIG_CLIENT: GUID =
        GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);

    // Undocumented COM interface IPolicyConfig ({f8679f50-850a-41cf-9c72-430f290290c8})
    windows::core::interface_decl! {
        unsafe trait IPolicyConfig(IPolicyConfig_Vtbl, IPolicyConfig_Impl) : IUnknown
            = 0xf8679f50_850a_41cf_9c72_430f290290c8
        {
            unsafe fn GetMixFormat(&self, device_name: PCWSTR, format: *mut *mut c_void) -> HRESULT;
            unsafe fn GetDeviceFormat(&self, device_name: PCWSTR, default_flag: i32, format: *mut *mut c_void) -> HRESULT;
            unsafe fn ResetDeviceFormat(&self, device_name: PCWSTR) -> HRESULT;
            unsafe fn SetDeviceFormat(&self, device_name: PCWSTR, endpoint_format: *const c_void, mix_format: *const c_void) -> HRESULT;
            unsafe fn GetProcessingPeriod(&self, device_name: PCWSTR, default_flag: i32, default_period: *mut i64, min_period: *mut i64) -> HRESULT;
            unsafe fn SetProcessingPeriod(&self, device_name: PCWSTR, period: *const i64) -> HRESULT;
            unsafe fn GetShareMode(&self, device_name: PCWSTR, mode: *mut c_void) -> HRESULT;
            unsafe fn SetShareMode(&self, device_name: PCWSTR, mode: *const c_void) -> HRESULT;
            unsafe fn GetPropertyValue(&self, device_name: PCWSTR, fx_store: i32, key: *const c_void, value: *mut c_void) -> HRESULT;
            unsafe fn SetPropertyValue(&self, device_name: PCWSTR, fx_store: i32, key: *const c_void, value: *const c_void) -> HRESULT;
            unsafe fn SetDefaultEndpoint(&self, wsz_device_id: PCWSTR, role: ERole) -> HRESULT;
            unsafe fn SetEndpointVisibility(&self, wsz_device_id: PCWSTR, visible: i32) -> HRESULT;
        }
    }

    fn init_com() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
    }

    fn get_enumerator() -> Result<IMMDeviceEnumerator, String> {
        init_com();
        unsafe {
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("CoCreateInstance(MMDeviceEnumerator) failed: {e}"))
        }
    }

    fn get_device_id(device: &IMMDevice) -> Result<String, String> {
        unsafe {
            let pwstr = device
                .GetId()
                .map_err(|e| format!("IMMDevice::GetId failed: {e}"))?;
            let id = pwstr.to_string().unwrap_or_default();
            CoTaskMemFree(Some(pwstr.0 as *const c_void));
            Ok(id)
        }
    }

    fn get_device_friendly_name(device: &IMMDevice) -> String {
        unsafe {
            let Ok(store) = device.OpenPropertyStore(STGM_READ) else {
                return "Dispositivo de audio".to_string();
            };
            let Ok(mut prop) = store.GetValue(&PKEY_Device_FriendlyName) else {
                return "Dispositivo de audio".to_string();
            };
            let name = match PropVariantToStringAlloc(&prop) {
                Ok(pwstr) => {
                    let s = pwstr.to_string().unwrap_or_default();
                    CoTaskMemFree(Some(pwstr.0 as *const c_void));
                    s
                }
                Err(_) => String::new(),
            };
            let _ = PropVariantClear(&mut prop);
            if name.is_empty() {
                "Dispositivo de audio".to_string()
            } else {
                name
            }
        }
    }

    fn get_default_endpoint_volume(
        enumerator: &IMMDeviceEnumerator,
    ) -> Result<(String, String, IAudioEndpointVolume), String> {
        unsafe {
            let device = enumerator
                .GetDefaultAudioEndpoint(eRender, eConsole)
                .map_err(|e| format!("GetDefaultAudioEndpoint failed: {e}"))?;
            let id = get_device_id(&device)?;
            let name = get_device_friendly_name(&device);
            let vol = device
                .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
                .map_err(|e| format!("Activate(IAudioEndpointVolume) failed: {e}"))?;
            Ok((id, name, vol))
        }
    }

    pub fn get_audio_state() -> Result<AudioState, String> {
        let enumerator = get_enumerator()?;
        let (default_id, default_name, endpoint_vol) = get_default_endpoint_volume(&enumerator)?;

        let (volume, muted) = unsafe {
            let v = endpoint_vol.GetMasterVolumeLevelScalar().unwrap_or(0.5);
            let m = endpoint_vol
                .GetMute()
                .map(|b| b.as_bool())
                .unwrap_or(false);
            (v, m)
        };

        let mut devices = Vec::new();
        unsafe {
            if let Ok(collection) = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE) {
                let count = collection.GetCount().unwrap_or(0);
                for idx in 0..count {
                    if let Ok(dev) = collection.Item(idx) {
                        if let Ok(id) = get_device_id(&dev) {
                            let name = get_device_friendly_name(&dev);
                            let is_default = id == default_id;
                            devices.push(AudioDevice {
                                id,
                                name,
                                is_default,
                            });
                        }
                    }
                }
            }
        }

        Ok(AudioState {
            volume,
            muted,
            default_device_id: default_id,
            default_device_name: default_name,
            devices,
        })
    }

    pub fn set_volume(volume: f32) -> Result<AudioState, String> {
        let enumerator = get_enumerator()?;
        let (_, _, endpoint_vol) = get_default_endpoint_volume(&enumerator)?;
        let clamped = volume.clamp(0.0, 1.0);
        unsafe {
            endpoint_vol
                .SetMasterVolumeLevelScalar(clamped, std::ptr::null())
                .map_err(|e| format!("SetMasterVolumeLevelScalar failed: {e}"))?;
            if clamped > 0.0 {
                let _ = endpoint_vol.SetMute(false, std::ptr::null());
            }
        }
        get_audio_state()
    }

    pub fn step_volume(delta: f32) -> Result<AudioState, String> {
        let enumerator = get_enumerator()?;
        let (_, _, endpoint_vol) = get_default_endpoint_volume(&enumerator)?;
        unsafe {
            let current = endpoint_vol
                .GetMasterVolumeLevelScalar()
                .map_err(|e| format!("GetMasterVolumeLevelScalar failed: {e}"))?;
            let next = (current + delta).clamp(0.0, 1.0);
            endpoint_vol
                .SetMasterVolumeLevelScalar(next, std::ptr::null())
                .map_err(|e| format!("SetMasterVolumeLevelScalar failed: {e}"))?;
            if next > 0.0 && delta > 0.0 {
                let _ = endpoint_vol.SetMute(false, std::ptr::null());
            }
        }
        get_audio_state()
    }

    pub fn toggle_mute() -> Result<AudioState, String> {
        let enumerator = get_enumerator()?;
        let (_, _, endpoint_vol) = get_default_endpoint_volume(&enumerator)?;
        unsafe {
            let muted = endpoint_vol
                .GetMute()
                .map(|b| b.as_bool())
                .unwrap_or(false);
            endpoint_vol
                .SetMute(!muted, std::ptr::null())
                .map_err(|e| format!("SetMute failed: {e}"))?;
        }
        get_audio_state()
    }

    pub fn set_default_device(device_id: &str) -> Result<AudioState, String> {
        init_com();
        let wide: Vec<u16> = device_id.encode_utf16().chain(std::iter::once(0)).collect();
        unsafe {
            let policy: IPolicyConfig =
                CoCreateInstance(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL)
                    .map_err(|e| format!("CoCreateInstance(PolicyConfig) failed: {e}"))?;
            // Apply to eConsole (0), eMultimedia (1), and eCommunications (2)
            for role_id in 0..=2 {
                let hr = policy.SetDefaultEndpoint(PCWSTR(wide.as_ptr()), ERole(role_id));
                if hr.is_err() {
                    return Err(format!("SetDefaultEndpoint failed: {hr:?}"));
                }
            }
        }
        get_audio_state()
    }
}

#[cfg(not(target_os = "windows"))]
mod win_impl {
    use super::{AudioDevice, AudioState};

    pub fn get_audio_state() -> Result<AudioState, String> {
        Ok(AudioState {
            volume: 0.7,
            muted: false,
            default_device_id: "default".to_string(),
            default_device_name: "Default Audio".to_string(),
            devices: vec![AudioDevice {
                id: "default".to_string(),
                name: "Default Audio".to_string(),
                is_default: true,
            }],
        })
    }

    pub fn set_volume(_volume: f32) -> Result<AudioState, String> {
        get_audio_state()
    }

    pub fn step_volume(_delta: f32) -> Result<AudioState, String> {
        get_audio_state()
    }

    pub fn toggle_mute() -> Result<AudioState, String> {
        get_audio_state()
    }

    pub fn set_default_device(_device_id: &str) -> Result<AudioState, String> {
        get_audio_state()
    }
}

#[tauri::command]
pub async fn audio_state() -> Result<AudioState, String> {
    tauri::async_runtime::spawn_blocking(win_impl::get_audio_state)
        .await
        .map_err(|e| format!("audio_state task error: {e}"))?
}

#[tauri::command]
pub async fn audio_set_volume(volume: f32) -> Result<AudioState, String> {
    tauri::async_runtime::spawn_blocking(move || win_impl::set_volume(volume))
        .await
        .map_err(|e| format!("audio_set_volume task error: {e}"))?
}

#[tauri::command]
pub async fn audio_step_volume(delta: f32) -> Result<AudioState, String> {
    tauri::async_runtime::spawn_blocking(move || win_impl::step_volume(delta))
        .await
        .map_err(|e| format!("audio_step_volume task error: {e}"))?
}

#[tauri::command]
pub async fn audio_toggle_mute() -> Result<AudioState, String> {
    tauri::async_runtime::spawn_blocking(win_impl::toggle_mute)
        .await
        .map_err(|e| format!("audio_toggle_mute task error: {e}"))?
}

#[tauri::command]
pub async fn audio_set_default_device(device_id: String) -> Result<AudioState, String> {
    tauri::async_runtime::spawn_blocking(move || win_impl::set_default_device(&device_id))
        .await
        .map_err(|e| format!("audio_set_default_device task error: {e}"))?
}
