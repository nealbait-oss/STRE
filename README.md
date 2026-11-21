# STRE — Strategic Task & Resource Engine

**STRE** es un sistema empresarial de gestión operativa, alineamiento estratégico y control de ejecución en tiempo real, diseñado bajo una arquitectura dual que comparte el mismo núcleo de servicios y base de datos en **Supabase (PostgreSQL + Auth + Storage + Realtime)** para operar simultáneamente como:

1. **Aplicación Nativa de Escritorio para Windows (`.exe`)**: cliente ligero sin bordes (`frameless`) con controles de ventana integrados y notificaciones nativas del sistema operativo.
2. **Aplicación Web Progresiva Responsiva (PWA Mobile-First)**: interfaz optimizada tanto para estaciones de trabajo como para dispositivos móviles en campo o planta.

---

## Características Principales

- **Control de Acceso Basado en Roles (RBAC) y Seguridad RLS:**
  - Tres niveles jerárquicos de operación (`Gerente`, `Jefe`, `Operario`) respaldados por políticas **Row Level Security (RLS)** directamente en PostgreSQL.
  - Visibilidad, creación, asignación y validación de registros restringidas según cadena de mando (`reports_to`) y departamento (`department_id`).

- **Alineamiento de Objetivos Estratégicos con Desglose Asistido por IA:**
  - Vinculación directa entre la visión corporativa, las metas cuantificables por área (`%`, `unidades`, `moneda`) y las tareas operativas.
  - Motor de Inteligencia Artificial integrado (compatible con **Gemini**, **Groq**, **OpenAI** y **DeepSeek**) para desglosar metas en planes de acción asignados al personal real y generar diagnósticos ejecutivos sobre cuellos de botella.

- **Flujo de Validación Obligatoria con Evidencia Visual:**
  - Ninguna tarea operativa pasa a estado `completado` sin respaldo fotográfico o documental (`task-evidences` en Supabase Storage) y aprobación del supervisor directo.
  - Soporte nativo para pegado directo de capturas desde el portapapeles (`Ctrl + V`) en escritorio, arrastrar y soltar archivos, o captura directa con cámara en dispositivos móviles.
  - Recálculo automático por *trigger* SQL del progreso de las metas únicamente cuando las tareas vinculadas son aprobadas.

- **Monitoreo de Presencia en Tiempo Real, Fichas de Personal y Horarios:**
  - Gestión de directorio corporativo y organigrama con fichas de referencia (código interno, identificación, contacto directo/emergencia, habilidades técnicas y notas privadas de supervisión).
  - Configuración de días laborables y turnos (`shift_start` / `shift_end`) con cálculo automático de estado de presencia en vivo (`En turno`, `Fuera de horario`, `Inactivo`).

- **Mensajería Interna por Canales Jerárquicos:**
  - Comunicación operativa en tiempo real mediante `Supabase Realtime` organizada por canales generales y departamentales, con soporte para adjuntar imágenes y vincular tareas específicas dentro de la conversación.

---

## Stack Tecnológico

| Capa | Tecnología |
| :--- | :--- |
| **Frontend & UI** | React 18, TypeScript, Vite, Tailwind CSS, Zustand, Lucide Icons |
| **Backend & Persistencia** | Supabase (PostgreSQL, Row Level Security, Auth, Storage, Realtime) |
| **Escritorio Windows (`.exe`)** | Electron (`electron-builder` Portable + NSIS) / Configuración Tauri v2 |
| **Módulo Web & Móvil** | PWA (`manifest.json` + Service Worker) desplegable en Vercel |
| **Inteligencia Artificial** | Integración multi-proveedor (Google Gemini, Groq, OpenAI, DeepSeek) |

---

## Estructura del Proyecto

```text
STRE/
├── electron/               # Proceso principal (main.cjs) y puente IPC seguro (preload.cjs)
├── public/                 # Activos estáticos, iconos corporativos, manifest.json y Service Worker
├── src/
│   ├── components/         # Vistas modulares (Inicio, Metas, Tareas, Equipo, Canales) y UI
│   ├── hooks/              # Hooks de rol/sesión (useAuthRole) y notificaciones Realtime
│   ├── services/           # Clientes y servicios de negocio (Supabase, Auth, Metas, Tareas, Chat, IA)
│   ├── store/              # Estado global reactivo sincronizado con Supabase Realtime
│   └── types/              # Contratos TypeScript de entidades y respuestas estructuradas
├── src-tauri/              # Configuración base para compilación alternativa con Tauri
├── supabase/
│   └── schema.sql          # Esquema completo PostgreSQL: tablas, triggers, RLS, Storage y Realtime
├── .env.example            # Plantilla limpia de variables de entorno
├── electron-builder.yml    # Configuración de empaquetado de ejecutable Windows (.exe)
├── vercel.json             # Reglas de enrutamiento SPA y cabeceras PWA para Vercel
└── vite.config.ts          # Configuración de compilación híbrida Web / Desktop
```

---

## Guía de Instalación Rápida

### 1. Clonar e instalar dependencias

```bash
npm install
```

### 2. Configurar variables de entorno

Copia el archivo `.env.example` a `.env` en la raíz del proyecto y completa tus credenciales de Supabase y proveedor de IA:

```bash
cp .env.example .env
```

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-anon-publica
VITE_AI_PROVIDER=gemini
VITE_AI_API_KEY=tu-api-key-opcional
VITE_AI_MODEL=gemini-2.0-flash
```

### 3. Inicializar la base de datos en Supabase

1. Abre el **SQL Editor** de tu proyecto en [Supabase](https://supabase.com/dashboard).
2. Copia y ejecuta íntegramente el contenido de [`supabase/schema.sql`](./supabase/schema.sql).
3. Este script creará automáticamente las 11 tablas del sistema, funciones auxiliares, *triggers* de progreso y auditoría, políticas RLS por rol, el bucket `task-evidences` en Storage y las publicaciones `supabase_realtime`.

### 4. Ejecutar en entorno de desarrollo

- **Modo Web Responsivo / PWA:**
  ```bash
  npm run dev:web
  ```
- **Modo Escritorio Windows (Electron + Vite HMR):**
  ```bash
  npm run dev:win
  ```

### 5. Compilar para producción

- **Generar compilación Web / PWA (`dist/`):**
  ```bash
  npm run build:web
  ```
- **Generar Ejecutable Portable e Instalador para Windows (`.exe` en `dist-win/`):**
  ```bash
  npm run build:win
  ```
