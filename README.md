# FresVeg Fullstack Platform

FresVeg is a farm-fresh produce commerce platform consisting of a modern React frontend and a modular Spring Boot microservices backend.

## Project Structure

```
Fresveg/
├── Fresveg/                    # React 18 + Vite SPA (Frontend)
│   ├── src/
│   │   ├── services/api.js     # Unified API Client connected to API Gateway
│   │   ├── context/            # Auth, Cart, Product, Notification state
│   │   ├── pages/              # Marketplace, Checkout, Admin, Farms
│   │   └── components/         # Reusable UI components
│   ├── vite.config.js          # Proxies /api to http://127.0.0.1:8080
│   ├── .env                    # VITE_API_GATEWAY_URL & VITE_API_BASE_URL
│   └── package.json
│
├── fresh-veg/                  # Spring Boot Platform (Backend)
│   ├── api-gateway/            # Centralized API Gateway (Port 8080)
│   ├── account-service/        # Users, addresses, vendors, memberships (Port 8081)
│   ├── catalog-service/        # Products, categories, units, images (Port 8082)
│   ├── supply-service/         # Inventory, listings, locations, ledger (Port 8083)
│   ├── commerce-service/       # Carts, checkout preview, durable orders (Port 8084)
│   ├── fulfillment-service/    # Slots, shipments, tracking (Port 8085)
│   ├── platform-common/        # Shared models, HTTP correlation, security
│   ├── contracts/openapi/      # OpenAPI 3.1 contract specifications
│   └── pom.xml
│
├── run-platform.bat            # Quick Windows Command Launcher
├── run-platform.ps1            # PowerShell Platform Launcher
└── README.md
```

## How the Frontend Connects to the Backend

1. **API Gateway (`http://127.0.0.1:8080`)**:
   - The Spring Boot backend exposes a centralized gateway routing requests under `/api/v1`:
     - `/api/v1/catalog/**` → `catalog-service` (:8082)
     - `/api/v1/accounts/**` → `account-service` (:8081)
     - `/api/v1/supply/**` → `supply-service` (:8083)
     - `/api/v1/carts/**`, `/api/v1/orders/**`, `/api/v1/checkout/preview` → `commerce-service` (:8084)
     - `/api/v1/fulfillment/**` → `fulfillment-service` (:8085)

2. **Frontend Vite Proxy (`Fresveg/vite.config.js`)**:
   - In development, any requests to `/api/*` from the frontend are proxied directly to `http://127.0.0.1:8080` (API Gateway).
   - This bypasses CORS and keeps frontend code clean and portable.

3. **Frontend API Client (`Fresveg/src/services/api.js`)**:
   - Automatically prefixes paths with `/api/v1`.
   - Generates and attaches `X-Correlation-ID` to all HTTP requests.
   - Attaches Bearer JWT authorization tokens when available.
   - Automatically unboxes backend `{ data, pagination, meta }` response envelopes.
   - Parses RFC 9457 Problem Details (`application/problem+json`) error responses.

## Running the Platform

### Option 1: Quick Launcher (Recommended)
Double-click `run-platform.bat` or run:
```powershell
.\run-platform.ps1
```

### Option 2: Running Individually

**1. Start Backend API Gateway:**
```bash
cd fresh-veg
mvn -pl api-gateway spring-boot:run "-Dspring-boot.run.profiles=local"
```
*(Or start the entire stack via Docker Compose: `docker compose up --build`)*

**2. Start Frontend Dev Server:**
```bash
cd Fresveg
npm run dev
```
Open `http://localhost:5173` in your browser.
