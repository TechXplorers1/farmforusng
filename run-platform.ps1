# FresVeg Platform PowerShell Launcher
param(
    [ValidateSet("frontend", "backend", "docker", "all")]
    [string]$Mode = "all"
)

Write-Host "===================================================" -ForegroundColor Green
Write-Host "          FresVeg Platform Launcher" -ForegroundColor Cyan
Write-Host "  Frontend: Fresveg (Port 5173)" -ForegroundColor Yellow
Write-Host "  Backend:  fresh-veg API Gateway (Port 8080)" -ForegroundColor Yellow
Write-Host "===================================================" -ForegroundColor Green

$RootPath = Split-Path -Parent $MyInvocation.MyCommand.Path

if ($Mode -eq "all") {
    Write-Host "`nStarting Backend API Gateway in a new PowerShell window..." -ForegroundColor Magenta
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "Set-Location '$RootPath\fresh-veg'; mvn -pl api-gateway spring-boot:run `"-Dspring-boot.run.profiles=local`""
    
    Write-Host "Starting Frontend in this session..." -ForegroundColor Green
    Set-Location "$RootPath\Fresveg"
    npm run dev
} elseif ($Mode -eq "frontend") {
    Set-Location "$RootPath\Fresveg"
    npm run dev
} elseif ($Mode -eq "backend") {
    Set-Location "$RootPath\fresh-veg"
    mvn -pl api-gateway spring-boot:run "-Dspring-boot.run.profiles=local"
} elseif ($Mode -eq "docker") {
    Set-Location "$RootPath\fresh-veg"
    docker compose up --build
}
