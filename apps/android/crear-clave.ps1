# Crea la clave con la que se firman las dos apps y la guarda en GitHub, sin mostrarla.
# Se corre una sola vez, en la PC del dueño. Si la clave ya existe, usa la misma.
param(
    [string]$Carpeta = (Join-Path $HOME 'Clave de Wapsell'),
    [string]$Repo = 'fmonfasani/otrarondamas'
)
$ErrorActionPreference = 'Stop'

function Assert-Ok([string]$Mensaje) {
    if ($LASTEXITCODE -ne 0) { throw $Mensaje }
}
function Read-Password([string]$Texto) {
    [Net.NetworkCredential]::new('', (Read-Host $Texto -AsSecureString)).Password
}

$keytool = Get-ChildItem 'C:\Program Files*\*\j*\bin\keytool.exe' -ErrorAction SilentlyContinue |
    Select-Object -First 1 -ExpandProperty FullName
if (-not $keytool) { throw 'No encontré Java en esta PC.' }
gh auth status | Out-Null
Assert-Ok 'Falta entrar a GitHub en esta PC: gh auth login'

$archivo = Join-Path $Carpeta 'wapsell-subida.p12'
$yaExiste = Test-Path $archivo
if ($yaExiste) {
    Write-Host 'La clave ya existe: escribí su contraseña.'
    $clave = Read-Password 'Contraseña'
}
else {
    Write-Host 'Inventá una contraseña: 12 o más letras sin acento y números. No se ve mientras la escribís.'
    $clave = Read-Password 'Contraseña'
    if ($clave -cnotmatch '^[A-Za-z0-9]{12,}$') { throw 'Tiene que tener 12 o más letras sin acento o números. Empezá de nuevo.' }
    if ($clave -cne (Read-Password 'Otra vez')) { throw 'Las dos contraseñas no son iguales. Empezá de nuevo.' }
}

$certificado = [IO.Path]::GetTempFileName()
$env:WAPSELL_CLAVE = $clave
try {
    if (-not $yaExiste) {
        New-Item -ItemType Directory -Force $Carpeta | Out-Null
        & $keytool -genkeypair -alias wapsell -keyalg RSA -keysize 4096 -validity 10950 -storetype PKCS12 `
            -keystore $archivo -storepass:env WAPSELL_CLAVE -dname 'CN=Wapsell'
        Assert-Ok 'No se pudo crear la clave.'
    }
    Remove-Item $certificado
    & $keytool -exportcert -alias wapsell -keystore $archivo -storetype PKCS12 -storepass:env WAPSELL_CLAVE -file $certificado | Out-Null
    Assert-Ok 'La contraseña no abre la clave.'

    # Only main can use the secrets of this environment.
    '{"deployment_branch_policy":{"protected_branches":true,"custom_branch_policies":false}}' |
        gh api --method PUT "repos/$Repo/environments/google-play" --input - | Out-Null
    Assert-Ok 'GitHub no dejó preparar el lugar de la clave.'
    [Convert]::ToBase64String([IO.File]::ReadAllBytes($archivo)) |
        gh secret set ANDROID_KEYSTORE_BASE64 --env google-play --repo $Repo
    Assert-Ok 'GitHub no guardó la clave.'
    $clave | gh secret set ANDROID_KEYSTORE_PASSWORD --env google-play --repo $Repo
    Assert-Ok 'GitHub no guardó la contraseña.'

    $huella = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($certificado))).Replace('-', ':')
}
finally {
    Remove-Item Env:WAPSELL_CLAVE
    Remove-Item $certificado -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'Listo. La clave está guardada en:' $archivo
Write-Host 'Hacé una copia de esa carpeta en un pendrive y anotá la contraseña en un lugar seguro.'
Write-Host 'No se la mandes a nadie. Lo único que se puede compartir es esta huella:'
Write-Host $huella
