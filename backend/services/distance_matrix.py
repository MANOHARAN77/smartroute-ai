from __future__ import annotations

from typing import List, Tuple

import httpx

from backend.app.schemas.optimize import Point, VehicleType


_OSRM_PROFILE_BY_VEHICLE = {
    VehicleType.bike: "routed-bike",
    VehicleType.van: "routed-car",
    VehicleType.truck: "routed-car",
}


def build_osrm_distance_matrix(points: List[Point], vehicle: VehicleType) -> List[List[int]]:
    durations, _distances = build_osrm_matrices(points=points, vehicle=vehicle)
    return durations


def build_osrm_matrices(points: List[Point], vehicle: VehicleType) -> Tuple[List[List[int]], List[List[int]]]:
    if len(points) < 2:
        return [[0]], [[0]]

    profile = _OSRM_PROFILE_BY_VEHICLE.get(vehicle, "routed-car")

    coords = ";".join([f"{p.lon},{p.lat}" for p in points])
    url = f"https://routing.openstreetmap.de/{profile}/table/v1/driving/{coords}"

    params = {
        "annotations": "duration,distance",
    }

    with httpx.Client(timeout=30) as client:
        r = client.get(url, params=params)
        r.raise_for_status()
        data = r.json()

    durations = data.get("durations")
    distances = data.get("distances")
    if durations is None:
        raise ValueError("OSRM response missing durations")
    if distances is None:
        raise ValueError("OSRM response missing distances")

    duration_matrix: List[List[int]] = []
    for row in durations:
        duration_matrix.append([0 if v is None else int(v) for v in row])

    distance_matrix: List[List[int]] = []
    for row in distances:
        distance_matrix.append([0 if v is None else int(v) for v in row])

    return duration_matrix, distance_matrix
