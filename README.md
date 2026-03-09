# SmartRoute AI – AI Route Optimization Engine for Logistics

Full-stack web application to optimize delivery routes for logistics operations.

## Tech Stack

- Frontend: React + TailwindCSS + Leaflet + OpenStreetMap
- Backend: Python + FastAPI
- Optimization: Google OR-Tools (TSP)
- Location Search: Nominatim (OpenStreetMap)
- Distances/Routes: OSRM (public server by default)

## Project Structure

```
smartroute-ai/
  frontend/
  backend/
```

## Prerequisites

- Node.js 18+
- Python 3.10+

## Backend Setup (FastAPI)

```bash
python -m venv .venv
# Windows PowerShell
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
uvicorn backend.app.main:app --reload --port 8000
```

Backend runs at `http://localhost:8000`.

## Frontend Setup (React)

```bash
cd frontend
npm install
npm run dev
```

Frontend runs at the URL shown by Vite (typically `http://localhost:5173`).

## Usage

1. Select a warehouse using the search box.
2. Add multiple delivery stops.
3. Choose vehicle type (Bike/Van/Truck).
4. Click **Optimize Route**.
5. View optimized order list and route polyline on the map.

## Deployment

### Frontend Deployment (Netlify)
The frontend is a static Vite React app.

1. Build the frontend:
   ```bash
   cd frontend
   npm run build
   ```

2. Deploy to Netlify:
   - Sign up at [Netlify](https://netlify.com)
   - Drag and drop the `frontend/dist` folder to the Netlify dashboard, or use Netlify CLI:
     ```bash
     npm install -g netlify-cli
     netlify login
     cd frontend
     netlify deploy --prod --dir=dist
     ```

3. Update the frontend to use the deployed backend URL (replace `http://localhost:8000` with your backend URL in `frontend/src/App.jsx`).

### Backend Deployment (Railway)
The backend is a FastAPI Python app.

1. Sign up at [Railway](https://railway.app)

2. Create a new project and connect your GitHub repo, or deploy manually:
   - Install Railway CLI: `npm install -g @railway/cli`
   - Login: `railway login`
   - Link project: `railway link`
   - Deploy: `railway deploy`

3. Set environment variables if needed (e.g., for production databases).

4. Update CORS in `backend/app/main.py` to allow the deployed frontend URL.

### Alternative Backend Deployments
- **Render**: Connect GitHub repo, set build command to `pip install -r requirements.txt && uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT`
- **Heroku**: Use heroku.yml or Procfile.

### Production Notes
- Update API base URL in frontend from `http://localhost:8000` to your deployed backend URL.
- Ensure CORS allows your frontend domain.
- For OSRM, the public demo server may have rate limits; consider self-hosting for production.
