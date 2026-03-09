from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.routers import optimize

app = FastAPI(title="SmartRoute AI API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174", "http://localhost:5175", "http://127.0.0.1:5175"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)

app.include_router(optimize.router, prefix="/api")


@app.get("/health")
def health():
    return {"status": "ok"}
