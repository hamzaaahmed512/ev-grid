"""Category-specific specification metadata and validation.

Vehicle and part specifications are stored in two places:

* dedicated columns on ``marketplace_vehicle_specs`` / ``marketplace_part_specs``
* the ``extra_attributes`` JSON object for category-specific fields

This module is the single source of truth for which fields a category supports,
which fields are required before a listing can be published, and how values are
validated. The same metadata is exposed through the API so clients can render
the correct form for each category.
"""

from dataclasses import dataclass, replace
from decimal import Decimal
import math
from typing import Any, Literal, Optional

from fastapi import HTTPException, status

SpecValueType = Literal["integer", "number", "string", "boolean"]
SpecStorage = Literal["column", "extra"]

_VEHICLE_COLUMN_KEYS = (
    "model_year",
    "battery_capacity_kwh",
    "range_km",
    "mileage_km",
    "battery_health_percent",
    "charging_type",
    "battery_voltage_v",
    "motor_power_kw",
    "charging_time_hours",
)

_PART_COLUMN_KEYS = (
    "part_number",
    "compatibility",
    "quantity",
    "warranty_months",
)


@dataclass(frozen=True)
class SpecField:
    key: str
    label: str
    value_type: SpecValueType
    storage: SpecStorage = "column"
    required: bool = False
    unit: Optional[str] = None
    options: tuple[str, ...] = ()
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    description: Optional[str] = None

    def as_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "label": self.label,
            "type": self.value_type,
            "storage": self.storage,
            "required": self.required,
            "unit": self.unit,
            "options": list(self.options),
            "min_value": self.min_value,
            "max_value": self.max_value,
            "description": self.description,
        }


_VEHICLE_FIELDS: dict[str, SpecField] = {
    "model_year": SpecField(
        "model_year",
        "Model year",
        "integer",
        unit="year",
        min_value=1950,
        max_value=2100,
    ),
    "battery_capacity_kwh": SpecField(
        "battery_capacity_kwh",
        "Battery capacity",
        "number",
        unit="kWh",
        min_value=0,
        max_value=9999.99,
    ),
    "range_km": SpecField(
        "range_km",
        "Range",
        "integer",
        unit="km",
        min_value=0,
    ),
    "mileage_km": SpecField(
        "mileage_km",
        "Mileage",
        "integer",
        unit="km",
        min_value=0,
    ),
    "battery_health_percent": SpecField(
        "battery_health_percent",
        "Battery health",
        "number",
        unit="%",
        min_value=0,
        max_value=100,
    ),
    "charging_type": SpecField(
        "charging_type",
        "Charging type",
        "string",
        options=(
            "AC",
            "DC",
            "AC/DC",
            "CCS2",
            "Type 2",
            "CHAdeMO",
            "GB/T",
            "Other",
        ),
    ),
    "battery_voltage_v": SpecField(
        "battery_voltage_v",
        "Battery voltage",
        "number",
        unit="V",
        min_value=0,
    ),
    "motor_power_kw": SpecField(
        "motor_power_kw",
        "Motor power",
        "number",
        unit="kW",
        min_value=0,
    ),
    "charging_time_hours": SpecField(
        "charging_time_hours",
        "Charging time",
        "number",
        unit="h",
        min_value=0,
    ),
}

_PART_FIELDS: dict[str, SpecField] = {
    "part_number": SpecField("part_number", "Part number", "string"),
    "compatibility": SpecField("compatibility", "Compatibility", "string"),
    "quantity": SpecField(
        "quantity",
        "Quantity",
        "integer",
        min_value=0,
    ),
    "warranty_months": SpecField(
        "warranty_months",
        "Warranty",
        "integer",
        unit="months",
        min_value=0,
    ),
    "battery_capacity_kwh": SpecField(
        "battery_capacity_kwh",
        "Battery capacity",
        "number",
        storage="extra",
        unit="kWh",
        min_value=0,
    ),
    "battery_voltage_v": SpecField(
        "battery_voltage_v",
        "Battery voltage",
        "number",
        storage="extra",
        unit="V",
        min_value=0,
    ),
    "capacity_ah": SpecField(
        "capacity_ah",
        "Capacity",
        "number",
        storage="extra",
        unit="Ah",
        min_value=0,
    ),
    "battery_chemistry": SpecField(
        "battery_chemistry",
        "Battery chemistry",
        "string",
        storage="extra",
        options=("Li-ion", "LFP", "NMC", "Lead-acid", "Other"),
    ),
    "max_current_a": SpecField(
        "max_current_a",
        "Maximum current",
        "number",
        storage="extra",
        unit="A",
        min_value=0,
    ),
    "cell_count": SpecField(
        "cell_count",
        "Cell count",
        "integer",
        storage="extra",
        min_value=1,
    ),
    "motor_power_kw": SpecField(
        "motor_power_kw",
        "Motor power",
        "number",
        storage="extra",
        unit="kW",
        min_value=0,
    ),
    "motor_type": SpecField(
        "motor_type",
        "Motor type",
        "string",
        storage="extra",
        options=("BLDC", "PMSM", "Hub", "Other"),
    ),
    "controller_type": SpecField(
        "controller_type",
        "Controller type",
        "string",
        storage="extra",
        options=("Sine wave", "Square wave", "FOC", "Other"),
    ),
    "charger_power_kw": SpecField(
        "charger_power_kw",
        "Charger power",
        "number",
        storage="extra",
        unit="kW",
        min_value=0,
    ),
    "input_voltage_v": SpecField(
        "input_voltage_v",
        "Input voltage",
        "number",
        storage="extra",
        unit="V",
        min_value=0,
    ),
    "output_voltage_v": SpecField(
        "output_voltage_v",
        "Output voltage",
        "number",
        storage="extra",
        unit="V",
        min_value=0,
    ),
    "connector_type": SpecField(
        "connector_type",
        "Connector type",
        "string",
        storage="extra",
        options=("Type 2", "CCS2", "CHAdeMO", "GB/T", "Schuko", "Other"),
    ),
    "cable_length_m": SpecField(
        "cable_length_m",
        "Cable length",
        "number",
        storage="extra",
        unit="m",
        min_value=0,
    ),
    "inverter_power_kw": SpecField(
        "inverter_power_kw",
        "Inverter power",
        "number",
        storage="extra",
        unit="kW",
        min_value=0,
    ),
    "converter_power_kw": SpecField(
        "converter_power_kw",
        "Converter power",
        "number",
        storage="extra",
        unit="kW",
        min_value=0,
    ),
}

_VEHICLE_CATEGORY_FIELDS: dict[str, tuple[str, ...]] = {
    "electric-cars": (
        "model_year",
        "battery_capacity_kwh",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_type",
        "battery_voltage_v",
        "motor_power_kw",
        "charging_time_hours",
    ),
    "electric-motorcycles": (
        "model_year",
        "battery_voltage_v",
        "battery_capacity_kwh",
        "motor_power_kw",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_time_hours",
    ),
    "electric-scooters": (
        "model_year",
        "battery_voltage_v",
        "battery_capacity_kwh",
        "motor_power_kw",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_time_hours",
    ),
    "electric-bicycles": (
        "model_year",
        "battery_capacity_kwh",
        "battery_voltage_v",
        "motor_power_kw",
        "range_km",
        "mileage_km",
        "charging_time_hours",
    ),
    "electric-three-wheelers": (
        "model_year",
        "battery_capacity_kwh",
        "battery_voltage_v",
        "motor_power_kw",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_time_hours",
    ),
    "other-evs": (
        "model_year",
        "battery_capacity_kwh",
        "battery_voltage_v",
        "motor_power_kw",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_type",
        "charging_time_hours",
    ),
    "_default": (
        "model_year",
        "battery_capacity_kwh",
        "range_km",
        "mileage_km",
        "battery_health_percent",
        "charging_type",
        "battery_voltage_v",
        "motor_power_kw",
        "charging_time_hours",
    ),
}

_VEHICLE_REQUIRED: dict[str, frozenset[str]] = {
    "electric-cars": frozenset(
        {
            "model_year",
            "battery_capacity_kwh",
            "range_km",
            "mileage_km",
            "battery_health_percent",
            "charging_type",
        }
    ),
    "electric-motorcycles": frozenset(
        {
            "battery_voltage_v",
            "battery_capacity_kwh",
            "motor_power_kw",
            "range_km",
            "charging_time_hours",
        }
    ),
    "electric-scooters": frozenset(
        {
            "battery_voltage_v",
            "battery_capacity_kwh",
            "motor_power_kw",
            "range_km",
            "charging_time_hours",
        }
    ),
    "electric-bicycles": frozenset(
        {
            "battery_voltage_v",
            "battery_capacity_kwh",
            "motor_power_kw",
            "range_km",
        }
    ),
    "electric-three-wheelers": frozenset(
        {
            "battery_capacity_kwh",
            "battery_voltage_v",
            "motor_power_kw",
            "range_km",
        }
    ),
    "other-evs": frozenset({"battery_capacity_kwh", "range_km"}),
    "_default": frozenset({"battery_capacity_kwh", "range_km"}),
}

_PART_CATEGORY_FIELDS: dict[str, tuple[str, ...]] = {
    "batteries": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "battery_capacity_kwh",
        "battery_voltage_v",
        "capacity_ah",
        "battery_chemistry",
    ),
    "bms": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "battery_voltage_v",
        "max_current_a",
        "cell_count",
        "battery_chemistry",
    ),
    "motors": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "motor_power_kw",
        "battery_voltage_v",
        "motor_type",
    ),
    "controllers": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "battery_voltage_v",
        "max_current_a",
        "controller_type",
    ),
    "chargers": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "charger_power_kw",
        "input_voltage_v",
        "connector_type",
    ),
    "charging-cables": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "max_current_a",
        "connector_type",
        "cable_length_m",
    ),
    "inverters": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "inverter_power_kw",
        "input_voltage_v",
        "output_voltage_v",
    ),
    "converters": (
        "compatibility",
        "quantity",
        "part_number",
        "warranty_months",
        "converter_power_kw",
        "input_voltage_v",
        "output_voltage_v",
    ),
    "spare-parts": ("compatibility", "quantity", "part_number", "warranty_months"),
    "accessories": ("compatibility", "quantity", "warranty_months"),
    "_default": ("compatibility", "quantity", "part_number", "warranty_months"),
}

_PART_REQUIRED: dict[str, frozenset[str]] = {
    "_default": frozenset({"compatibility", "quantity"}),
}


def _lookup_category_entry(
    mapping: dict[str, Any],
    category_slug: str,
    fallback_slug: Optional[str] = None,
) -> Any:
    if category_slug in mapping:
        return mapping[category_slug]
    if fallback_slug and fallback_slug in mapping:
        return mapping[fallback_slug]
    return mapping["_default"]


def get_spec_fields(
    kind: str,
    category_slug: str,
    *,
    fallback_slug: Optional[str] = None,
) -> list[SpecField]:
    """Return the ordered field definitions for a category."""

    if kind == "vehicle":
        keys = _lookup_category_entry(
            _VEHICLE_CATEGORY_FIELDS, category_slug, fallback_slug
        )
        required = _lookup_category_entry(
            _VEHICLE_REQUIRED, category_slug, fallback_slug
        )
        definitions = _VEHICLE_FIELDS
    else:
        keys = _lookup_category_entry(
            _PART_CATEGORY_FIELDS, category_slug, fallback_slug
        )
        required = _lookup_category_entry(
            _PART_REQUIRED, category_slug, fallback_slug
        )
        definitions = _PART_FIELDS

    return [
        replace(definitions[key], required=key in required)
        for key in keys
        if key in definitions
    ]


def spec_object_to_dict(kind: str, spec: Any) -> dict[str, Any]:
    """Convert a SQLAlchemy specification row into a validation dictionary."""

    if spec is None:
        return {}

    keys = _VEHICLE_COLUMN_KEYS if kind == "vehicle" else _PART_COLUMN_KEYS
    data: dict[str, Any] = {}
    for key in keys:
        value = getattr(spec, key, None)
        if isinstance(value, Decimal):
            value = float(value)
        data[key] = value
    data["extra_attributes"] = getattr(spec, "extra_attributes", None) or {}
    return data


def _invalid(field: SpecField, message: str) -> HTTPException:
    return HTTPException(
        status.HTTP_400_BAD_REQUEST,
        f"{field.label} {message}.",
    )


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and not value.strip():
        return True
    return False


def _validate_value(field: SpecField, value: Any) -> None:
    if field.value_type == "integer":
        if isinstance(value, bool) or not isinstance(value, int):
            raise _invalid(field, "must be a whole number")
    elif field.value_type == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
            raise _invalid(field, "must be a number")
        if not math.isfinite(float(value)):
            raise _invalid(field, "must be a finite number")
    elif field.value_type == "string":
        if not isinstance(value, str):
            raise _invalid(field, "must be text")
        if field.options and value.strip() not in field.options:
            raise _invalid(field, f"must be one of: {', '.join(field.options)}")
    elif field.value_type == "boolean" and not isinstance(value, bool):
        raise _invalid(field, "must be true or false")

    if field.value_type in {"integer", "number"}:
        numeric = float(value)
        if field.min_value is not None and numeric < field.min_value:
            raise _invalid(field, f"must be at least {field.min_value:g}")
        if field.max_value is not None and numeric > field.max_value:
            raise _invalid(field, f"must be at most {field.max_value:g}")


def _extract_values(
    fields: list[SpecField],
    data: dict[str, Any],
) -> dict[str, Any]:
    extra = data.get("extra_attributes")
    if not isinstance(extra, dict):
        extra = {}
    return {
        field.key: data.get(field.key) if field.storage == "column" else extra.get(field.key)
        for field in fields
    }


def validate_spec_payload(
    kind: str,
    category_slug: str,
    data: dict[str, Any],
    *,
    require_complete: bool,
    fallback_slug: Optional[str] = None,
) -> None:
    """Validate specification values for a category.

    ``require_complete`` is used when a listing is published. Drafts may be
    incomplete, but any value that is supplied must always be valid.
    """

    fields = get_spec_fields(kind, category_slug, fallback_slug=fallback_slug)
    values = _extract_values(fields, data or {})

    if require_complete:
        missing = [
            field.label
            for field in fields
            if field.required and _is_missing(values.get(field.key))
        ]
        if missing:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Complete the required specifications before publishing: "
                + ", ".join(missing)
                + ".",
            )

    for field in fields:
        value = values.get(field.key)
        if _is_missing(value):
            continue
        _validate_value(field, value)
