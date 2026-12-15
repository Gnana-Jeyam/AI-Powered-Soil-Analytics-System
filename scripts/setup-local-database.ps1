$ErrorActionPreference = "Stop"

$adminUser = Read-Host "PostgreSQL administrator username (press Enter for postgres)"
if ([string]::IsNullOrWhiteSpace($adminUser)) {
    $adminUser = "postgres"
}

$securePassword = Read-Host "Enter the local PostgreSQL administrator password" -AsSecureString
if ($securePassword.Length -eq 0) {
    throw "A PostgreSQL administrator password is required."
}

$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $env:SOIL_POSTGRES_ADMIN_USER = $adminUser
    $env:SOIL_POSTGRES_ADMIN_PASSWORD = $plainPassword
    node scripts/bootstrap-local-database.mjs
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}
finally {
    Remove-Item Env:\SOIL_POSTGRES_ADMIN_USER -ErrorAction SilentlyContinue
    Remove-Item Env:\SOIL_POSTGRES_ADMIN_PASSWORD -ErrorAction SilentlyContinue
    if ($passwordPointer -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
}
