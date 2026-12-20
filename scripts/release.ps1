param(
    [Parameter(Mandatory = $true)]
    [string]$Version,
    [string]$Message = "",
    [switch]$Push,
    [switch]$SkipChecks,
    [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if ($Version -notmatch '^\d+\.\d+\.\d+$') {
    throw "La versión '$Version' debe seguir SemVer (ej: 0.2.3)."
}

$repoRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Push-Location $repoRoot
try {
    $tag = "v$Version"
    if ([string]::IsNullOrWhiteSpace($Message)) {
        $Message = "Halo Deck $tag"
    }

    Write-Host "==> Preparando release $tag en $repoRoot" -ForegroundColor Cyan

    # 1. Comprobar que el tag no exista
    $existingTag = git tag -l $tag
    if ($existingTag) {
        throw "El tag '$tag' ya existe en el repositorio."
    }

    # 2. Verificar que no haya archivos sensibles rastreados o staged
    $forbiddenRegex = '(^|/)(secrets\.json|state\.json|\.env(\..+)?|.*\.halolayout|.*\.halowidget)$'
    $tracked = @((git ls-files) + (git diff --cached --name-only)) | Where-Object { $_ } | Sort-Object -Unique
    $leaked = @($tracked | Where-Object { $_ -match $forbiddenRegex })
    if ($leaked.Count -gt 0) {
        throw "Archivos privados o locales detectados en Git: $($leaked -join ', '). Quítalos antes del release."
    }

    # 3. Verificar que no haya cambios ajenos sin commitear
    $allowedDirty = @(
        "package.json",
        "src-tauri/tauri.conf.json",
        "src-tauri/Cargo.toml",
        "src-tauri/Cargo.lock",
        "CHANGELOG.md"
    )
    $dirtyFiles = @()
    $porcelain = @(git status --porcelain)
    foreach ($line in $porcelain) {
        if (-not [string]::IsNullOrWhiteSpace($line) -and $line.Length -gt 3) {
            $dirtyFiles += $line.Substring(3).Trim()
        }
    }
    $unexpected = @($dirtyFiles | Where-Object { $allowedDirty -notcontains $_ })
    if ($unexpected.Count -gt 0) {
        $msg = "Hay archivos con cambios ajenos al release: $($unexpected -join ', ')"
        if ($DryRun) {
            Write-Warning "[DryRun] $msg (en ejecución real abortaría)."
        } else {
            throw "$msg. Haz commit o stash de esos cambios antes de ejecutar release.ps1."
        }
    }

    # 4. Revisar sección en CHANGELOG.md
    $changelogPath = Join-Path $repoRoot "CHANGELOG.md"
    if (Test-Path $changelogPath) {
        $hasSection = Select-String -Path $changelogPath -Pattern "^## \[$([regex]::Escape($Version))\]" -Quiet
        if (-not $hasSection) {
            Write-Warning "CHANGELOG.md aún no tiene una sección '## [$Version]'. Actualízalo antes de publicar."
        }
    } else {
        Write-Warning "No se encontró CHANGELOG.md."
    }

    if ($DryRun) {
        Write-Host "[DryRun] Archivos que se actualizarían a '$Version':" -ForegroundColor Yellow
        Write-Host "  - package.json"
        Write-Host "  - src-tauri/tauri.conf.json"
        Write-Host "  - src-tauri/Cargo.toml"
        Write-Host "  - src-tauri/Cargo.lock (mediante cargo check)"
        if (-not $SkipChecks) {
            Write-Host "[DryRun] Checks que se ejecutarían: npm run build, npm run lint, cargo check" -ForegroundColor Yellow
        }
        Write-Host "[DryRun] Commit: chore(release): $tag" -ForegroundColor Yellow
        Write-Host "[DryRun] Tag anotado: $tag ($Message)" -ForegroundColor Yellow
        if ($Push) {
            Write-Host "[DryRun] Push a origin: rama actual + tag $tag" -ForegroundColor Yellow
        }
        Write-Host "OK: DryRun completado sin modificar archivos ni crear tags." -ForegroundColor Green
        return
    }

    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)

    # 5. Actualizar versión en package.json
    $pkgPath = Join-Path $repoRoot "package.json"
    $pkgText = [System.IO.File]::ReadAllText($pkgPath, $utf8NoBom)
    $pkgUpdated = [regex]::Replace($pkgText, '("version"\s*:\s*")\d+\.\d+\.\d+(")', "`${1}$Version`${2}", 1)
    [System.IO.File]::WriteAllText($pkgPath, $pkgUpdated, $utf8NoBom)

    # 6. Actualizar versión en src-tauri/tauri.conf.json
    $tauriPath = Join-Path $repoRoot "src-tauri\tauri.conf.json"
    $tauriText = [System.IO.File]::ReadAllText($tauriPath, $utf8NoBom)
    $tauriUpdated = [regex]::Replace($tauriText, '("version"\s*:\s*")\d+\.\d+\.\d+(")', "`${1}$Version`${2}", 1)
    [System.IO.File]::WriteAllText($tauriPath, $tauriUpdated, $utf8NoBom)

    # 7. Actualizar versión en src-tauri/Cargo.toml ([package])
    $cargoPath = Join-Path $repoRoot "src-tauri\Cargo.toml"
    $cargoText = [System.IO.File]::ReadAllText($cargoPath, $utf8NoBom)
    $cargoUpdated = [regex]::Replace($cargoText, '(?m)(^version\s*=\s*")\d+\.\d+\.\d+(")', "`${1}$Version`${2}", 1)
    [System.IO.File]::WriteAllText($cargoPath, $cargoUpdated, $utf8NoBom)

    Write-Host "OK: Versión sincronizada a $Version en package.json, tauri.conf.json y Cargo.toml." -ForegroundColor Green

    # 8. Ejecutar validaciones espejo de CI (y actualizar Cargo.lock)
    if (-not $SkipChecks) {
        Write-Host "==> Ejecutando npm run build..." -ForegroundColor Cyan
        npm run build
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run build." }

        Write-Host "==> Ejecutando npm run lint..." -ForegroundColor Cyan
        npm run lint
        if ($LASTEXITCODE -ne 0) { throw "Falló npm run lint." }

        Write-Host "==> Ejecutando cargo check..." -ForegroundColor Cyan
        cargo check --manifest-path src-tauri/Cargo.toml
        if ($LASTEXITCODE -ne 0) { throw "Falló cargo check." }
    } else {
        Write-Warning "Se omitieron las validaciones (-SkipChecks)."
    }

    # 9. Stage exclusivo de archivos de release + commit + tag anotado
    git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
    if (Test-Path $changelogPath) {
        git add CHANGELOG.md
    }

    $stagedRelease = @(git diff --cached --name-only)
    if ($stagedRelease.Count -gt 0) {
        git commit -m "chore(release): $tag"
        if ($LASTEXITCODE -ne 0) { throw "Falló git commit para $tag." }
        Write-Host "OK: Commit 'chore(release): $tag' creado." -ForegroundColor Green
    }

    git tag -a $tag -m $Message
    if ($LASTEXITCODE -ne 0) { throw "Falló la creación del tag $tag." }
    Write-Host "OK: Tag anotado '$tag' creado." -ForegroundColor Green

    # 10. Push opcional (dispara .github/workflows/release.yml)
    $branch = (git branch --show-current).Trim()
    if ($Push) {
        git push origin $branch
        if ($LASTEXITCODE -ne 0) { throw "Falló git push origin $branch." }
        git push origin $tag
        if ($LASTEXITCODE -ne 0) { throw "Falló git push origin $tag." }
        Write-Host "OK: Rama '$branch' y tag '$tag' subidos a origin." -ForegroundColor Green
    }

    Write-Host ""
    Write-Host "GitHub Actions:  https://github.com/rafaelednu/halo-deck/actions" -ForegroundColor Cyan
    Write-Host "GitHub Releases: https://github.com/rafaelednu/halo-deck/releases/tag/$tag" -ForegroundColor Cyan
}
finally {
    Pop-Location
}