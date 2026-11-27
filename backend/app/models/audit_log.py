from sqlalchemy import Column, Integer, String, Text, DateTime
from sqlalchemy.sql import func
from app.database import Base

class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now(), index=True)
    actor_id = Column(Integer, nullable=True)
    actor_email = Column(String(150), nullable=False)
    action = Column(String(100), nullable=False, index=True)
    target = Column(String(150), nullable=True)
    before_state = Column(Text, nullable=True)
    after_state = Column(Text, nullable=True)