# Phase 4: Platform Settings Router
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.database import get_db
from app.services.setting_service import get_platform_setting, set_platform_setting

router = APIRouter(prefix="/admin/settings", tags=["Platform Settings"])

@router.get("/")
def read_settings(db: Session = Depends(get_db)):
    ceiling = get_platform_setting(db, "price_ceiling", "150.0")
    cities = get_platform_setting(db, "supported_cities", "Lahore, Islamabad, Karachi")
    return {
        "price_ceiling": float(ceiling),
        "supported_cities": cities.split(",")
    }

@router.put("/")
def update_setting(key: str, value: str, db: Session = Depends(get_db)):
    setting = set_platform_setting(db, key, value)
    return {"message": f"Setting {key} successfully updated", "key": setting.key, "value": setting.value}