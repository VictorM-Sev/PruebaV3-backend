<#
  entorno-vivo.ps1
  Mantiene WSL, Docker y los servicios del SIGCE arriba.

  - Arranca la distro Ubuntu-24.04 con un proceso que la mantiene despierta
    (WSL2 apaga la distro cuando no queda ningun proceso, y eso tumba Docker).
  - Levanta postgres, s3 y mailpit con docker compose.
  - Cada 60 segundos comprueba que Postgres responde; si no, lo vuelve a levantar.

  Se registra al iniciar sesion con:
    schtasks /create /tn "SIGCE entorno" /tr "powershell -NoProfile -ExecutionPolicy Bypass -File C:\devs\sigce-backend\scripts\entorno-vivo.ps1" /sc onlogon /rl highest /f
#>

param([switch]$UnaVez)
$ErrorActionPreference = 'Continue'
$distro  = 'Ubuntu-24.04'
$compose = '/mnt/c/devs/sigce-backend/infra'
$log     = 'C:\devs\sigce-backend\.entorno-vivo.log'

function Escribir($mensaje) {
    $linea = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss')  $mensaje"
    Add-Content -Path $log -Value $linea -Encoding utf8
}

$wslExe = Join-Path $env:SystemRoot 'System32\wsl.exe'

function Wsl($comando) {
    return & $wslExe -d $distro -u root -- bash -c $comando 2>&1
}

New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null
Escribir '--- arrancando entorno ---'

# 1. Proceso que mantiene la distro despierta.
$vivo = (Wsl "pgrep -f 'sleep infinity' | head -1").Trim()
if (-not $vivo) {
    Start-Process -FilePath $wslExe -ArgumentList "-d $distro -u root -- bash -c `"sleep infinity`"" -WindowStyle Hidden
    Start-Sleep -Seconds 3
    Escribir 'distro mantenida despierta'
} else {
    Escribir 'la distro ya estaba despierta'
}

# 2. Docker y servicios.
Wsl "systemctl start docker" | Out-Null
Start-Sleep -Seconds 4
$estado = Wsl "cd $compose && docker compose up -d postgres s3 mailpit 2>&1 | tail -1"
Escribir "compose: $estado"

if ($UnaVez) {
    $estadoFinal = Wsl "docker exec sigce-postgres-1 pg_isready -U sigce 2>/dev/null"
    Escribir "comprobacion: $estadoFinal"
    Escribir '--- modo una vez: fin ---'
    exit 0
}

# 3. Vigilancia: si Postgres deja de responder, se relevanta.
while ($true) {
    Start-Sleep -Seconds 60
    $ok = Wsl "docker exec sigce-postgres-1 pg_isready -U sigce 2>/dev/null; echo \$?"
    if ($ok -notmatch 'accepting connections') {
        Escribir 'Postgres no responde: relevando servicios'
        Wsl "systemctl start docker" | Out-Null
        Start-Sleep -Seconds 5
        Wsl "cd $compose && docker compose up -d postgres s3 mailpit" | Out-Null
        Start-Sleep -Seconds 10
        $reintento = Wsl "docker exec sigce-postgres-1 pg_isready -U sigce 2>/dev/null"
        if ($reintento -match 'accepting connections') { Escribir 'recuperado' } else { Escribir 'sigue caido: revisar a mano' }
    }
}
