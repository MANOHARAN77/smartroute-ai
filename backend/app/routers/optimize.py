from __future__ import annotations

from fastapi import APIRouter, HTTPException

from backend.app.schemas.optimize import OptimizeRequest, OptimizeResponse
from backend.services.distance_matrix import build_osrm_matrices
from backend.services.route_optimization import solve_tsp_ortools
from backend.utils.osrm_route import fetch_osrm_route_geometry

router = APIRouter(tags=["optimize"]) 


@router.post("/optimize", response_model=OptimizeResponse)
def optimize(req: OptimizeRequest):
    if req.warehouse is None:
        raise HTTPException(status_code=400, detail="Warehouse is required")
    if not req.stops:
        raise HTTPException(status_code=400, detail="At least one delivery stop is required")

    points = [req.warehouse] + req.stops
    print(f"Optimizing route for {len(points)} points")

    try:
        duration_matrix, distance_matrix_meters = build_osrm_matrices(points=points, vehicle=req.vehicle_type)
        print(
            f"Matrices built: {len(duration_matrix)}x{len(duration_matrix[0]) if duration_matrix else 0}"
        )
    except Exception as e:
        print(f"Matrix build error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to build distance matrix: {str(e)}")

    try:
        visit_order = solve_tsp_ortools(matrix=duration_matrix)
        print(f"Visit order: {visit_order}")
    except Exception as e:
        print(f"TSP solve error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to solve TSP: {str(e)}")

    route_points = [points[i] for i in visit_order]
    # Suppress printing route point names to avoid UnicodeEncodeError on Windows console
    # print(f"Route points: {[p.name for p in route_points]}")

    try:
        geometry = fetch_osrm_route_geometry(route_points=route_points, vehicle=req.vehicle_type)
        print(f"Geometry points: {len(geometry)}")
    except Exception as e:
        print(f"Geometry fetch error: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch route geometry: {str(e)}")

    return OptimizeResponse(
        visit_order=visit_order,
        ordered_points=route_points,
        distance_matrix=duration_matrix,
        distance_matrix_meters=distance_matrix_meters,
        route_geometry=geometry,
    )
