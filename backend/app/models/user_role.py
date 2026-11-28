from sqlalchemy import Column, String, DateTime, Uuid
from app.database import Base


class UserRole(Base):
    __tablename__ = "user_roles"
    user_id = Column(Uuid(as_uuid=False), primary_key=True)
    role = Column(String(32), primary_key=True)
    granted_at = Column(DateTime(timezone=True))
    granted_by = Column(Uuid(as_uuid=False))
    revoked_at = Column(DateTime(timezone=True))
