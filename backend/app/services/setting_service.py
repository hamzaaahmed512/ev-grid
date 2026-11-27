# Phase 4: Platform Settings Service
from sqlalchemy.orm import Session
from app.models.setting import PlatformSetting

def get_platform_setting(db: Session, key: str, default_value: str = ""):
    setting = db.query(PlatformSetting).filter(PlatformSetting.key == key).first()
    return setting.value if setting else default_value

def set_platform_setting(db: Session, key: str, value: str):
    setting = db.query(PlatformSetting).filter(PlatformSetting.key == key).first()
    if setting:
        setting.value = value
    else:
        setting = PlatformSetting(key=key, value=value)
        db.add(setting)
    db.commit()
    db.refresh(setting)
    return setting