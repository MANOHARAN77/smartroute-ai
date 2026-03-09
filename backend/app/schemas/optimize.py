from __future__ import annotations

from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, Field


class VehicleType(str, Enum):
    bike = "bike"
    van = "van"
    truck = "truck"


class Point(BaseModel):
    name: str = Field(..., description="Human readable label")
    lat: float
    lon: float


class OptimizeRequest(BaseModel):
    warehouse: Optional[Point] = None
    stops: List[Point] = Field(default_factory=list)
    vehicle_type: VehicleType = VehicleType.van


class OptimizeResponse(BaseModel):
    visit_order: List[int] = Field(..., description="Indices into [warehouse]+stops")
    ordered_points: List[Point]
    distance_matrix: List[List[int]] = Field(..., description="OSRM durations in seconds")
    distance_matrix_meters: List[List[int]] = Field(..., description="OSRM distances in meters")
    route_geometry: List[List[float]] = Field(
        ..., description="Polyline as list of [lat, lon] points"
    )
