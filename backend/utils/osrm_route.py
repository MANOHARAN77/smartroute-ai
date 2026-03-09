from __future__ import annotations

from typing import List

import httpx

from backend.app.schemas.optimize import Point, VehicleType


_OSRM_PROFILE_BY_VEHICLE = {
    VehicleType.bike: "routed-bike",
    VehicleType.van: "routed-car",
    VehicleType.truck: "routed-car",
}


def fetch_osrm_route_geometry(route_points: List[Point], vehicle: VehicleType) -> List[List[float]]:
    if len(route_points) < 2:
        return []

    profile = _OSRM_PROFILE_BY_VEHICLE.get(vehicle, "routed-car")
    coords = ";".join([f"{p.lon},{p.lat}" for p in route_points])

    url = f"https://routing.openstreetmap.de/{profile}/route/v1/driving/{coords}"
    params = {
        "overview": "full",
        "geometries": "geojson",
    }

    with httpx.Client(timeout=30) as client:
        r = client.get(url, params=params)
        r.raise_for_status()
        data = r.json()

    routes = data.get("routes")
    if not routes:
        return []

    geometry = routes[0].get("geometry")
    if not geometry:
        return []

    coords = geometry.get("coordinates", [])

    polyline_latlon: List[List[float]] = []
    for lon, lat in coords:
        polyline_latlon.append([float(lat), float(lon)])

    return polyline_latlon
