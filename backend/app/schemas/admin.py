# Phase 4: Platform Settings and Admin Edit Schemas
from pydantic import BaseModel, Field
from typing import Optional, List

class PlatformSettingsUpdate(BaseModel):
    price_ceiling: float = Field(..., description="Maximum allowed price per kWh across platform")
    supported_cities: List[str] = Field(..., description="List of authorized operating cities in Pakistan")
    default_currency: str = "PKR"

class AdminStationEdit(BaseModel):
    display_name: Optional[str] = None
    price_per_kwh: Optional[float] = None
    open_time: Optional[str] = None
    close_time: Optional[str] = None
    status: Optional[str] = Field(None, description="Pending, Live, Suspended, Decommissioned")