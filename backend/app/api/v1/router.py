from fastapi import APIRouter

from . import contests, media, snow_globe, upload

api_router = APIRouter()
api_router.include_router(upload.router)
api_router.include_router(media.router)
api_router.include_router(contests.router)
api_router.include_router(snow_globe.router)
