# STRE — Strategic Task & Resource Engine (Arquitectura Dual: Windows `.exe` + Web/Móvil PWA)

Plataforma empresarial de producción con código compartido (`src/`) conectado a **Supabase (PostgreSQL + Auth + Storage + RLS + Realtime)** para dos entregables:
1. **Aplicación de Escritorio Nativa para Windows (`.exe`)** en `dist-win/`.
2. **Módulo Web Responsivo + PWA (`dist/`)** optimizado para escritorio (`>= 768px`) y celulares táctiles (`< 768px`).

---

## Arquitectura Compartida (`src/`)

- **Servicios (`src/services/`):**
  - `supabaseClient.ts` · `authService.ts` · `teamService.ts` · `objectivesService.ts` · `tasksService.ts` · `evidenceService.ts` · `performanceService.ts` · `chatService.ts` · `aiService.ts`
- **Hooks (`src/hooks/`):**
  - `useAuthRole.ts` — Sesión y permisos por rol (`gerente`, `jefe`, `operario`).
  - `useRealtimeNotifications.ts` — Notificaciones nativas de escritorio (`.exe`) y Web ante nuevas entregas en validación o mensajes en canales asignados.

---

## Adaptación Dual (Escritorio Windows + Móvil PWA)

- **Escritorio (`>= 768px` y `.exe` Windows):**
  - Ventana sin bordes nativos pesados con barra de título minimalista integrada, pegado directo de evidencias con `Ctrl + V` y notificaciones de sistema Windows.
- **Móvil (`< 768px` y PWA):**
  - **Bottom Tab Bar fija** (`Inicio`, `Metas`, `Tareas`, `Canales`) + acceso rápido a `Equipo` en cabecera.
  - **Tareas y Validación con Cámara:** Tarjetas táctiles de ancho completo y captura directa con la cámara del celular (`capture="environment"`) hacia el bucket `task-evidences`.
  - **Chat Móvil a Pantalla Completa:** Transición fluida entre lista de canales y conversación con botón de retorno, subida de fotos y etiquetas `#T-XXXX`.

---

## Scripts de Desarrollo y Empaquetado

```powershell
# 1. Servidor Web Responsivo (accesible también desde celular en la red local)
npm run dev:web

# 2. Compilar Bundle Web + PWA en dist/ (listo para Vercel / Netlify)
npm run build:web

# 3. Ejecutar Ventana de Escritorio Windows en Modo Desarrollo
npm run dev:win

# 4. Compilar y Empaquetar Ejecutable e Instalador .exe para Windows en dist-win/
npm run build:win
```
