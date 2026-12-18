(function () {
  var greetingEl = document.getElementById('greeting');
  var tempEl = document.getElementById('temp-value');
  var metaEl = document.getElementById('weather-meta');
  var syncEl = document.getElementById('sync-time');
  var cpuPanelEl = document.getElementById('cpu-panel');
  var cpuValueEl = document.getElementById('cpu-value');
  var cpuBarEl = document.getElementById('cpu-bar');
  var refreshBtn = document.getElementById('refresh-btn');

  var unsubscribeMetrics = null;

  function applySettings(settings) {
    var greeting =
      settings && typeof settings.greeting === 'string' && settings.greeting.trim()
        ? settings.greeting.trim()
        : '¡Hola desde Halo SDK!';
    greetingEl.textContent = greeting;

    var showCpu = settings ? settings.showCpu !== false : true;
    cpuPanelEl.classList.toggle('hidden', !showCpu);

    if (showCpu && !unsubscribeMetrics) {
      unsubscribeMetrics = halo.system.onMetrics(function (metrics) {
        if (!metrics || typeof metrics.cpuUsage !== 'number') return;
        var pct = Math.max(0, Math.min(100, Math.round(metrics.cpuUsage * 10) / 10));
        cpuValueEl.textContent = pct.toFixed(1) + '%';
        cpuBarEl.style.width = pct + '%';
      });
    } else if (!showCpu && unsubscribeMetrics) {
      unsubscribeMetrics();
      unsubscribeMetrics = null;
    }
  }

  function applyTheme(theme) {
    if (!theme) return;
    if (theme.accentColor) {
      tempEl.style.color = theme.accentColor;
      cpuBarEl.style.background = theme.accentColor;
    }
  }

  async function loadWeather() {
    metaEl.textContent = 'Actualizando Open-Meteo...';
    try {
      var res = await halo.fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=40.4168&longitude=-3.7038&current=temperature_2m,wind_speed_10m'
      );
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      var data = await res.json();
      var current = data && data.current ? data.current : null;
      if (!current) {
        throw new Error('Respuesta sin datos actuales');
      }
      var temp = Math.round(current.temperature_2m * 10) / 10;
      var wind = Math.round(current.wind_speed_10m);
      var stamp = new Date().toLocaleTimeString('es-ES', {
        hour: '2-digit',
        minute: '2-digit',
      });

      tempEl.textContent = temp + '°C';
      metaEl.textContent = 'Madrid · Viento ' + wind + ' km/h';
      syncEl.textContent = 'Sync ' + stamp;

      await halo.storage.set('lastWeather', {
        temp: temp,
        wind: wind,
        stamp: stamp,
      });
    } catch (err) {
      metaEl.textContent = err && err.message ? err.message : 'Error de red';
    }
  }

  async function init() {
    applyTheme(halo.theme);
    halo.onThemeChange(applyTheme);

    var initialSettings = await halo.getSettings();
    applySettings(initialSettings);
    halo.onSettingsChange(applySettings);

    try {
      var cached = await halo.storage.get('lastWeather');
      if (cached && typeof cached.temp === 'number') {
        tempEl.textContent = cached.temp + '°C';
        metaEl.textContent = 'Madrid · Viento ' + cached.wind + ' km/h';
        syncEl.textContent = 'Caché ' + cached.stamp;
      }
    } catch {
      // Ignorar si no hay caché previa
    }

    await loadWeather();
  }

  refreshBtn.addEventListener('click', function () {
    void loadWeather();
  });

  void init();
})();
