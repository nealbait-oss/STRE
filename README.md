# STRE — Strategic Task & Resource Engine

![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-33-47848F?logo=electron&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_%2B_RLS_%2B_Realtime-3FCF8E?logo=supabase&logoColor=white)

Plataforma empresarial multi-tenant para **gestión operativa, control de tareas con evidencia fotográfica, asistencia y comunicación interna**, construida sobre una arquitectura compartida (`src/`) que compila tanto a **Web Responsiva / PWA** como a **aplicación de escritorio nativa para Windows (`.exe`)**.

> **Nota sobre la demo online:** La instancia pública de Supabase utilizada durante las pruebas se encuentra actualmente pausada para evitar costos de infraestructura. El repositorio incluye el esquema completo de base de datos ([`supabase/schema.sql`](supabase/schema.sql)) y las migraciones incrementales ([`supabase/migrations/`](supabase/migrations/)) para levantar el proyecto localmente con cualquier cuenta gratuita de Supabase en pocos minutos.

---

## Capturas de Pantalla

### Panel de Inicio y KPIs en Tiempo Real (Escritorio / Windows `.exe`)
![Panel de Inicio STRE](docs/screenshots/desktop-dashboard.png)

### Validación de Tareas con Evidencia Fotográfica, Sello Temporal y Comparador de Entregas
![Detalle de Tarea y Evidencias](docs/screenshots/desktop-tasks-evidence.png)

### Jerarquía de Roles y Permisos Granulares (Estilo Discord)
![Configuración de Roles y Permisos RBAC](docs/screenshots/desktop-rbac-roles.png)

### Gobernanza de Canales (`Mensajes` vs. `Anuncios`)
![Canales de Anuncios](docs/screenshots/desktop-channels-announcements.png)

### Vista Móvil PWA (`< 768px` con Barra de Navegación Inferior)
<p align="center">
  <img src="docs/screenshots/mobile-pwa-dashboard.png" alt="STRE Vista Móvil PWA" width="300" />
</p>

---

## Características Principales

### 1. Seguridad RBAC Jerárquica Anti-Escalación (Estilo Discord)
- **Propiedad absoluta (`owner_id`):** El creador de la empresa tiene control total sobre roles, permisos, miembros y ciclo de vida de la organización; nadie puede editarlo ni degradarlo.
- **Rangos dinámicos ordenables (`rank_order`) y delegación explícita (`manageable_role_ids`):** Ningún usuario puede modificar ni asignar roles de rango igual o superior al suyo ni otorgar permisos que no posee.
- **Validación estricta en backend y frontend:** Reglas aplicadas tanto en políticas **Row Level Security (RLS)** y funciones **RPC** de PostgreSQL como en la capa de servicios TypeScript.

### 2. Planeación, Tareas y Evidencias Fotográficas
- **Metas y seguimiento de KPIs:** Creación de objetivos, desglose en tareas y actualización automática de progreso y métricas por departamento y rol.
- **Aprobación estrictamente ascendente:** Bloqueo de auto-aprobación (salvo el `owner_id`); una tarea en validación solo puede ser aprobada u observada por un superior de rango estrictamente mayor.
- **Evidencias con trazabilidad:** Carga de fotografías desde escritorio o cámara móvil, **sello temporal exacto (`DD/MM/YYYY · HH:mm`)** con autor y comparador de lotes (`Entrega #1`, `Entrega #2`, etc.) tras observaciones.
- **Detección de vencimientos y reasignación masiva:** Etiqueta automática `Vencida` (por fecha y hora límite), filtro rápido de tareas vencidas y reasignación en bloque de pendientes por ausencia de personal.

### 3. Control de Turnos y Asistencia
- **Marcación en 1 toque** desde el panel de Inicio con registro de tardanzas y dispositivo (`Escritorio Windows`, `Móvil PWA` o `Navegador Web`).
- **Auto-cierre silencioso de turnos olvidados:** Cierra automáticamente jornadas abiertas de días anteriores o superiores a 12 horas fijando el horario programado de salida (o `+8h` como respaldo), con aviso descartable al usuario e insignia `Cierre automático` más cierre manual para supervisores.

### 4. Gobernanza de Canales en Tiempo Real
- **Canales de `Mensajes` vs. `Anuncios`:** Los canales de anuncios son de solo lectura para miembros generales; solo pueden publicar el creador del canal, el `owner_id` y los integrantes habilitados en `allowed_posters`.
- **Normalización automática de nombres:** Identificadores estrictos en minúsculas sin espacios ni acentos (`#nombre-del-canal`).

### 5. Arquitectura Dual: Escritorio Windows (`.exe`) + Web/Móvil PWA
- **Escritorio Windows (Electron):** Ventana frameless con barra de título minimalista integrada, compilación a ejecutable portable e instalador NSIS (`electron-builder`).
- **Móvil PWA (`< 768px`):** Navegación inferior fija (`Bottom Navigation Bar`) con `safe-area-inset-bottom`, altura dinámica `100dvh`, áreas táctiles `>= 44px`, listas adaptadas a tarjetas sin scroll horizontal y soporte de cola offline (`offlineQueueService.ts`).

---

## Stack Tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **Frontend** | React 18, TypeScript 5.6 (modo estricto), Vite 5, Tailwind CSS 3, Lucide React |
| **Estado y Offline** | Zustand 5, cola de sincronización offline (`useOfflineSync`) |
| **Backend / BaaS** | Supabase (PostgreSQL, Auth, Storage, Realtime, Row Level Security, RPC) |
| **Escritorio** | Electron 33 + `electron-builder` (Portable `.exe` e instalador NSIS x64) |
| **Despliegue Web** | Vercel (configuración incluida en `vercel.json` y `deploy-vercel.ps1`) |

---

## Arquitectura del Proyecto

```text
STRE/
├── electron/                  # Proceso principal y preload de Electron (Windows .exe)
├── public/                    # Íconos, favicon y manifest PWA
├── supabase/
│   ├── schema.sql             # Esquema completo: tablas, RPC, triggers y políticas RLS
│   └── migrations/            # Migraciones SQL incrementales
└── src/
    ├── components/
    │   ├── auth/              # Inicio de sesión, registro y creación/unión a empresa
    │   ├── chat/              # Canales de mensajes y anuncios en tiempo real
    │   ├── common/            # Modales, Configuración (Empresa, Roles y Permisos), Command Palette
    │   ├── control/           # Dashboard Inicio, control de turno y gráfico ejecutivo
    │   ├── direction/         # Gestión de tareas, tarjetas, drawer de detalle y evidencias
    │   ├── layout/            # Sidebar, Header y Bottom Navigation móvil
    │   ├── organization/      # Equipo, organigrama, departamentos y asistencia
    │   ├── planning/          # Metas, planes de acción y seguimiento
    │   ├── profile/           # Perfil de usuario y ciclo de vida de cuenta
    │   └── ui/                # Primitivas reutilizables (Button, Card, Drawer, DataTable, etc.)
    ├── hooks/                 # useAuthRole, useRealtimeNotifications, useOfflineSync
    ├── services/              # Capa de acceso a Supabase (auth, roles, tasks, attendance, chat, evidence, objectives, team, performance, sla, export, offlineQueue, ai)
    ├── store/                 # Store global tipado con Zustand (useStreStore.ts)
    └── types/                 # Tipos de dominio TypeScript (stre.ts)
```

---

## Instalación y Ejecución Local

### 1. Instalar dependencias
```bash
git clone https://github.com/nealbait-oss/STRE.git
cd STRE
npm install
```

### 2. Configurar Supabase
1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Abre el **SQL Editor** y ejecuta el archivo [`supabase/schema.sql`](supabase/schema.sql) para crear todas las tablas, funciones RPC, buckets y políticas RLS.
3. Copia `.env.example` a `.env` y completa tus credenciales públicas de Supabase:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
VITE_AI_PROVIDER=gemini
VITE_AI_API_KEY=tu-api-key-opcional
VITE_AI_MODEL=gemini-2.0-flash
```

### 3. Comandos disponibles
```bash
# Servidor web responsivo / PWA (accesible en red local)
npm run dev:web

# Verificación estricta de tipos TypeScript
npm run typecheck

# Compilar bundle Web + PWA en dist/
npm run build:web

# Ejecutar aplicación de escritorio Windows en desarrollo
npm run dev:win

# Empaquetar ejecutable portable e instalador .exe en dist-win/
npm run build:win
```
