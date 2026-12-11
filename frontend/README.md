# Slop Factory Frontend

React 19 dashboard for the YouTube and Reddit content pipelines. Switch between workspaces to discover videos, collect stories, render clips, and prepare uploads.

## Requirements

- Node.js 18 or newer
- The Slop Factory backend running at `http://localhost:8000`

## Install and Run

From this directory:

```powershell
npm install
npm run dev
```

Open `http://localhost:5173`. Vite provides hot module replacement during development.

## Commands

```powershell
npm run dev       # Start the Vite development server
npm run build     # Type-check and create a production bundle
npm run lint      # Run ESLint
npm run preview   # Preview the production bundle locally
```

## Dashboard Areas

The dashboard has two distinct workspaces, selected from the top bar:

- **YouTube** - Search or add video URLs, calculate trend scores, monitor the job queue, review processed clips, manage archived videos, and configure channels and settings.
- **Reddit Studio** - Add stories, manage a dedicated job queue, review rendered videos, and restore or delete archived stories. Background footage and subtitle styling are configured in the studio.

YouTube and Reddit keep their queues and archives separate. Reddit stories are only rendered when selected, and completed Reddit videos can be scheduled to connected YouTube channels.

### YouTube workspace

- **Ingestion** - Search YouTube with saved parameters or add a direct video URL.
- **Trend calculation** - Calculate scores for search results that have not been ranked.
- **Job queue** - Monitor job status and archive source videos.
- **Processing** - Download source media, transcribe with WhisperX, and generate clips with subtitle options.
- **Processed videos** - Review generated artifacts and prepare clips for upload.
- **YouTube channels** - Configure OAuth and manage connected upload channels.
- **Scheduling** - Preview and schedule clips at a selected rate, date, time, and timezone.
- **Settings** - Select LLM providers/models, edit search parameters, and provide missing API keys.

API requests are centralized in `src/services/api.ts`. The YouTube job queue uses the backend WebSocket at `/ws/jobs` for pull-based snapshots; Reddit has its own live queue connection and polling fallback.

## Backend Configuration

Start the backend before opening the dashboard:

```powershell
cd ..\backend
.venv\Scripts\Activate.ps1
fastapi dev src\backend\app\main.py
```

The frontend expects the backend at `http://localhost:8000`. If the backend uses another origin, update the API base URL in `src/services/api.ts` and add the origin to the backend CORS configuration.
