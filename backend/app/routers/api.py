from fastapi import APIRouter

from app.routers import auth

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(auth.router)

# Future feature routers will be registered here:
# api_router.include_router(users.router)
# api_router.include_router(projects.router)
# api_router.include_router(tasks.router)
