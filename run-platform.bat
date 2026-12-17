@echo off
setlocal enabledelayedexpansion

echo ===================================================
echo           FresVeg Platform Launcher
echo   Frontend: Fresveg (Port 5173)
echo   Backend:  fresh-veg API Gateway (Port 8080)
echo   Catalog:  fresh-veg Catalog Service (Port 8082)
echo ===================================================
echo.
echo Select an option:
echo   [1] Start Frontend (Vite on http://localhost:5173)
echo   [2] Start Backend API Gateway (Port 8080)
echo   [3] Start Catalog Service (Port 8082 - Products & Categories)
echo   [4] Start Both Frontend and API Gateway (Separate Windows)
echo   [5] Start Frontend + Gateway + Catalog Service
echo   [6] Run Liquibase Database Migrations (PostgreSQL)
echo   [7] Start Full Backend Stack via Docker Compose
echo.
set /p choice="Enter option [1-7] (default 1): "
if "%choice%"=="" set choice=1

if "%choice%"=="1" (
    echo Starting FresVeg Frontend...
    cd Fresveg
    npm run dev
    goto end
)

if "%choice%"=="2" (
    echo Starting fresh-veg API Gateway on port 8080...
    cd fresh-veg
    mvn -pl api-gateway spring-boot:run "-Dspring-boot.run.profiles=local"
    goto end
)

if "%choice%"=="3" (
    echo Starting fresh-veg Catalog Service on port 8082...
    cd fresh-veg
    mvn -pl catalog-service spring-boot:run "-Dspring-boot.run.profiles=local"
    goto end
)

if "%choice%"=="4" (
    echo Launching fresh-veg API Gateway in a new window...
    start "FresVeg Backend API Gateway" cmd /k "cd /d %~dp0fresh-veg && mvn -pl api-gateway spring-boot:run \"-Dspring-boot.run.profiles=local\""
    
    echo Launching FresVeg Frontend in this window...
    cd Fresveg
    npm run dev
    goto end
)

if "%choice%"=="5" (
    echo Launching API Gateway in a new window...
    start "FresVeg API Gateway (Port 8080)" cmd /k "cd /d %~dp0fresh-veg && mvn -pl api-gateway spring-boot:run \"-Dspring-boot.run.profiles=local\""
    
    echo Launching Catalog Service in a new window...
    start "FresVeg Catalog Service (Port 8082)" cmd /k "cd /d %~dp0fresh-veg && mvn -pl catalog-service spring-boot:run \"-Dspring-boot.run.profiles=local\""
    
    echo Launching Frontend in this window...
    cd Fresveg
    npm run dev
    goto end
)

if "%choice%"=="6" (
    echo Running Liquibase Database Migrations...
    call "%~dp0fresh-veg\scripts\run-migrations.bat" jdbc:postgresql://localhost:5432/fresveg postgres 091653
    pause
    goto end
)

if "%choice%"=="7" (
    echo Starting fresh-veg stack via Docker Compose...
    cd fresh-veg
    docker compose up --build
    goto end
)

:end
