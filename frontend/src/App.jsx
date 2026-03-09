import { useState, useEffect, useRef } from 'react'
import axios from 'axios'
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import L from 'leaflet'
import { Search, MapPin, Truck, Bike, Car, Zap, Plus, X, CloudRain, Sun, CloudLightning, Wind } from 'lucide-react'

// Fix leaflet marker icons
delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
})

function App() {
  const [warehouse, setWarehouse] = useState(null)
  const [stops, setStops] = useState([])
  const [vehicleType, setVehicleType] = useState('van')
  const [trafficLevel, setTrafficLevel] = useState('low')
  const [optimized, setOptimized] = useState(null)
  const [loading, setLoading] = useState(false)

  const [totalDistanceKm, setTotalDistanceKm] = useState(null)
  const [etaMinutes, setEtaMinutes] = useState(null)
  
  // Sustainability Metrics
  const [fuelSavedLiters, setFuelSavedLiters] = useState(null)
  const [timeSavedMinutes, setTimeSavedMinutes] = useState(null)
  const [co2ReducedKg, setCo2ReducedKg] = useState(null)

  const [warehouseQuery, setWarehouseQuery] = useState('')
  const [stopQuery, setStopQuery] = useState('')
  const [warehouseResults, setWarehouseResults] = useState([])
  const [stopResults, setStopResults] = useState([])

  const warehouseTimeoutRef = useRef(null)
  const stopTimeoutRef = useRef(null)

  const [debouncedWarehouseQuery, setDebouncedWarehouseQuery] = useState('')
  const [debouncedStopQuery, setDebouncedStopQuery] = useState('')

  // Weather State
  const [weatherCondition, setWeatherCondition] = useState('Clear')
  const [weatherLoading, setWeatherLoading] = useState(true)

  // Fetch Live Weather for Coimbatore, Tamil Nadu
  useEffect(() => {
    const fetchWeather = async () => {
      try {
        setWeatherLoading(true)
        // coordinates for Coimbatore
        const res = await axios.get('https://api.open-meteo.com/v1/forecast?latitude=11.0168&longitude=76.9558&current=precipitation,weather_code&timezone=Asia%2FKolkata')
        const current = res.data.current
        
        let condition = 'Clear'
        if (current.precipitation > 0 || [51, 53, 55, 61, 63, 65, 80, 81, 82].includes(current.weather_code)) {
          condition = 'Rain'
        } else if ([71, 73, 75, 77, 85, 86].includes(current.weather_code)) {
          condition = 'Extreme' // Snow/Hail fallback
        } else if (current.weather_code >= 95) {
          condition = 'Thunderstorm'
        }
        
        setWeatherCondition(condition)
      } catch (err) {
        console.error("Failed to fetch weather", err)
        setWeatherCondition('Clear') // fallback
      } finally {
        setWeatherLoading(false)
      }
    }
    fetchWeather()
  }, [])

  const searchPlaces = async (query, setResults) => {
    if (!query.trim()) {
      setResults([])
      return
    }
    try {
      const response = await axios.get('https://nominatim.openstreetmap.org/search', {
        params: {
          format: 'json',
          q: `${query} Tamil Nadu`,
          countrycodes: 'IN',
          limit: 5,
        },
      })
      setResults(response.data)
    } catch (error) {
      console.error('Search error:', error)
      setResults([])
    }
  }

  useEffect(() => {
    if (debouncedWarehouseQuery) {
      searchPlaces(debouncedWarehouseQuery, setWarehouseResults)
    } else {
      setWarehouseResults([])
    }
  }, [debouncedWarehouseQuery])

  useEffect(() => {
    if (debouncedStopQuery) {
      searchPlaces(debouncedStopQuery, setStopResults)
    } else {
      setStopResults([])
    }
  }, [debouncedStopQuery])

  const handleOptimize = async () => {
    if (!warehouse || stops.length === 0) {
      alert('Please select a warehouse and add at least one stop.')
      return
    }
    setLoading(true)
    try {
      const response = await axios.post('http://localhost:8000/api/optimize', {
        warehouse,
        stops,
        vehicle_type: vehicleType,
      })
      setOptimized(response.data)

      const order = response.data?.visit_order || []
      const durationMatrix = response.data?.distance_matrix || []
      const distanceMatrixMeters = response.data?.distance_matrix_meters || []
      
      // Calculate normal unoptimized route (sequential order as added: 0 -> 1 -> 2 -> ... -> 0)
      let normalSeconds = 0
      let normalMeters = 0
      const unoptimizedOrder = Array.from({ length: stops.length + 1 }, (_, i) => i)
      unoptimizedOrder.push(0) // Return to warehouse
      for (let i = 0; i < unoptimizedOrder.length - 1; i++) {
        const a = unoptimizedOrder[i]
        const b = unoptimizedOrder[i + 1]
        const dur = durationMatrix?.[a]?.[b]
        const dist = distanceMatrixMeters?.[a]?.[b]
        if (typeof dur === 'number') normalSeconds += dur
        if (typeof dist === 'number') normalMeters += dist
      }

      // Calculate optimized route
      let optimizedSeconds = 0
      let optimizedMeters = 0
      for (let i = 0; i < order.length - 1; i++) {
        const a = order[i]
        const b = order[i + 1]
        const dur = durationMatrix?.[a]?.[b]
        const dist = distanceMatrixMeters?.[a]?.[b]
        if (typeof dur === 'number') optimizedSeconds += dur
        if (typeof dist === 'number') optimizedMeters += dist
      }

      const speedByVehicleKmph = {
        bike: 35,
        van: 45,
        truck: 30,
      }
      
      const vehicleFuelEfficiencyKmpl = {
        bike: 40,
        van: 14,
        truck: 5,
      }
      
      const vehicleEmissionFactorKgPerL = {
        bike: 2.31,
        van: 2.68,
        truck: 2.68,
      }
      
      const trafficMultipliers = {
        low: 1.0,
        medium: 1.2,
        high: 1.5,
      }

      // Dynamic Weather Multipliers
      // Rain hurts bikes a lot, vans slightly. Thunderstorm hurts everything.
      const weatherMultipliers = {
        Clear: { bike: 1.0, van: 1.0, truck: 1.0 },
        Rain: { bike: 1.4, van: 1.1, truck: 1.05 },
        Thunderstorm: { bike: 1.6, van: 1.3, truck: 1.2 },
        Extreme: { bike: 2.0, van: 1.5, truck: 1.5 },
      }
      
      const speed = speedByVehicleKmph[vehicleType] || 45
      const fuelEfficiency = vehicleFuelEfficiencyKmpl[vehicleType] || 14
      const emissionFactor = vehicleEmissionFactorKgPerL[vehicleType] || 2.68
      const trafficMultiplier = trafficMultipliers[trafficLevel] || 1.0
      
      const weatherConditionFactor = weatherMultipliers[weatherCondition] ? weatherMultipliers[weatherCondition][vehicleType] : 1.0;
      
      const combinedMultiplier = trafficMultiplier * weatherConditionFactor;
      const effectiveSpeed = speed / combinedMultiplier

      // Optimized metrics
      const optDistKm = optimizedMeters > 0 ? optimizedMeters / 1000 : 0
      const etaMin = optDistKm > 0 ? Math.round((optDistKm / effectiveSpeed) * 60) : (optimizedSeconds > 0 ? Math.round((optimizedSeconds / 60) * combinedMultiplier) : 0)

      setTotalDistanceKm(Number(optDistKm.toFixed(1)))
      setEtaMinutes(etaMin)
      
      // Unoptimized metrics
      const normalDistKm = normalMeters > 0 ? normalMeters / 1000 : 0
      const normalEtaMin = normalDistKm > 0 ? Math.round((normalDistKm / effectiveSpeed) * 60) : (normalSeconds > 0 ? Math.round((normalSeconds / 60) * combinedMultiplier) : 0)

      // Sustainability computations
      const distSaved = Math.max(0, normalDistKm - optDistKm)
      const timeSaved = Math.max(0, normalEtaMin - etaMin)
      
      const fSavedLiters = distSaved / fuelEfficiency
      const cReducedKg = fSavedLiters * emissionFactor
      
      setFuelSavedLiters(Number(fSavedLiters.toFixed(2)))
      setTimeSavedMinutes(timeSaved)
      setCo2ReducedKg(Number(cReducedKg.toFixed(2)))

    } catch (error) {
      console.error('Optimize error:', error)
      alert('Optimization failed. Check console.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (stops.length === 0) {
      setTotalDistanceKm(null)
      setEtaMinutes(null)
      setOptimized(null)
    }
  }, [stops.length])

  const defaultCenter = [11.1271, 78.6569] // Tamil Nadu center
  const defaultZoom = 8

  const FitBounds = ({ optimized, points }) => {
    const map = useMap()
    useEffect(() => {
      if (points.length > 0) {
        const bounds = L.latLngBounds(points.map(p => [p.lat, p.lon]))
        map.fitBounds(bounds, { padding: [20, 20] })
      }
    }, [points, map])
    useEffect(() => {
      if (optimized && optimized.route_geometry.length > 0) {
        const polylineBounds = L.latLngBounds(optimized.route_geometry.map(([lat, lon]) => [lat, lon]))
        map.fitBounds(polylineBounds, { padding: [20, 20] })
      }
    }, [optimized, map])
    return null
  }

  const WeatherIcon = () => {
    switch (weatherCondition) {
      case 'Rain': return <CloudRain className="w-3 h-3" />
      case 'Thunderstorm': return <CloudLightning className="w-3 h-3" />
      case 'Extreme': return <Wind className="w-3 h-3" />
      default: return <Sun className="w-3 h-3" />
    }
  }

  return (
    <div className="h-screen flex flex-col bg-slate-50">
      <header className="sticky top-0 z-10 bg-gradient-to-r from-blue-600 to-indigo-600 text-white">
        <div className="px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight">SmartRoute AI</h1>
            <p className="text-xs md:text-sm text-white/80">AI Route Optimization Engine for Logistics</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-xs font-medium text-white shadow-sm border border-white/10">
              {weatherLoading ? (
                <span className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin"></span>
              ) : (
                <WeatherIcon />
              )}
              {weatherLoading ? 'Loading Weather...' : `TN Weather: ${weatherCondition}`}
            </div>
            <div className="hidden md:flex items-center gap-2 text-xs text-white/80 pl-3 border-l border-white/20">
              <span className="px-2 py-1 rounded-full bg-white/10">OSM + OSRM</span>
              <span className="px-2 py-1 rounded-full bg-white/10">OR-Tools TSP</span>
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[360px_1fr] overflow-hidden">
        <aside className="border-r bg-white overflow-y-auto">
          <div className="p-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Plan Inputs</h2>
                <span className="text-xs text-slate-500">Tamil Nadu focused</span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Warehouse</label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={warehouseQuery}
                      onChange={(e) => {
                        setWarehouseQuery(e.target.value)
                        if (warehouseTimeoutRef.current) clearTimeout(warehouseTimeoutRef.current)
                        warehouseTimeoutRef.current = setTimeout(() => setDebouncedWarehouseQuery(e.target.value), 300)
                      }}
                      placeholder="Search warehouse location"
                      className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {(warehouseQuery.trim().length > 0) && (
                      <div className="absolute z-50 left-0 right-0 mt-2 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                        {warehouseResults.length > 0 ? (
                          warehouseResults.map((place) => (
                            <button
                              key={place.place_id}
                              type="button"
                              onClick={() => {
                                setWarehouse({
                                  name: place.display_name,
                                  lat: parseFloat(place.lat),
                                  lon: parseFloat(place.lon),
                                })
                                setWarehouseQuery('')
                                setDebouncedWarehouseQuery('')
                                setWarehouseResults([])
                              }}
                              className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 border-b last:border-b-0"
                            >
                              {place.display_name}
                            </button>
                          ))
                        ) : (
                          <div className="px-3 py-2 text-sm text-slate-500">No results. Try a more specific name.</div>
                        )}
                      </div>
                    )}
                  </div>
                  {warehouse && (
                    <div className="mt-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2">
                      Selected: {warehouse.name}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1 flex items-center gap-1">
                    <Plus className="w-4 h-4" /> Add to Delivery Queue
                  </label>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      value={stopQuery}
                      onChange={(e) => {
                        setStopQuery(e.target.value)
                        if (stopTimeoutRef.current) clearTimeout(stopTimeoutRef.current)
                        stopTimeoutRef.current = setTimeout(() => setDebouncedStopQuery(e.target.value), 300)
                      }}
                      placeholder="Search delivery location"
                      className="w-full pl-10 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    {(stopQuery.trim().length > 0) && (
                      <div className="absolute z-50 left-0 right-0 mt-2 rounded-xl border border-slate-200 bg-white shadow-lg overflow-hidden max-h-60 overflow-y-auto">
                        {stopResults.length > 0 ? (
                          stopResults.map((place) => (
                            <button
                              key={place.place_id}
                              type="button"
                              onClick={() => {
                                setStops([
                                  ...stops,
                                  {
                                    name: place.display_name,
                                    lat: parseFloat(place.lat),
                                    lon: parseFloat(place.lon),
                                  },
                                ])
                                setStopQuery('')
                                setDebouncedStopQuery('')
                                setStopResults([])
                              }}
                              className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 border-b last:border-b-0"
                            >
                              {place.display_name}
                            </button>
                          ))
                        ) : (
                          <div className="px-3 py-2 text-sm text-slate-500">No results. Try a more specific name.</div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Vehicle</label>
                    <div className="flex rounded-xl border border-slate-200 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setVehicleType('bike')}
                        className={`flex-1 px-3 py-2 text-[11px] font-medium flex items-center justify-center gap-1 ${vehicleType === 'bike' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                      >
                        <Bike className="w-3 h-3" /> Bike
                      </button>
                      <button
                        type="button"
                        onClick={() => setVehicleType('van')}
                        className={`flex-1 px-3 py-2 text-[11px] font-medium flex items-center justify-center gap-1 ${vehicleType === 'van' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                      >
                        <Car className="w-3 h-3" /> Van
                      </button>
                      <button
                        type="button"
                        onClick={() => setVehicleType('truck')}
                        className={`flex-1 px-3 py-2 text-[11px] font-medium flex items-center justify-center gap-1 ${vehicleType === 'truck' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}
                      >
                        <Truck className="w-3 h-3" /> Truck
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Traffic</label>
                    <select
                      value={trafficLevel}
                      onChange={(e) => setTrafficLevel(e.target.value)}
                      className="w-full px-3 py-2 text-[13px] rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                    >
                      <option value="low">Low Traffic</option>
                      <option value="medium">Medium Traffic</option>
                      <option value="high">Heavy Traffic</option>
                    </select>
                  </div>
                </div>
                <div className="pt-2">
                  <button
                    onClick={handleOptimize}
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300"
                  >
                    <Zap className="w-4 h-4" /> {loading ? 'Optimizing…' : 'Optimize Route'}
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">Delivery Queue</h3>
                <span className="text-xs text-slate-500">{stops.length} added</span>
              </div>
              <div className="space-y-2">
                {stops.length === 0 && (
                  <div className="text-sm text-slate-500">Add locations to build a delivery queue.</div>
                )}
                {stops.map((stop, index) => (
                  <div
                    key={index}
                    className="flex items-start gap-2 rounded-xl border border-slate-200 px-3 py-2"
                  >
                    <div className="mt-0.5 w-6 h-6 flex items-center justify-center rounded-lg bg-slate-900 text-white text-xs font-semibold">
                      {index + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-slate-900 truncate">{stop.name}</div>
                    </div>
                    <button
                      onClick={() => setStops(stops.filter((_, i) => i !== index))}
                      className="text-slate-400 hover:text-red-600"
                      title="Remove"
                      type="button"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </aside>

        <main className="relative">
          <div className="absolute left-4 right-4 top-4 z-[1000] pointer-events-none">
            <div className="rounded-2xl border border-slate-200 bg-white/95 backdrop-blur shadow-sm p-4 pointer-events-auto">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-semibold text-slate-900">Route Summary</h2>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 shadow-sm">
                  <p className="text-xs text-slate-500">Total Deliveries</p>
                  <h2 className="text-xl font-bold text-slate-900">{stops.length}</h2>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 shadow-sm">
                  <p className="text-xs text-slate-500">Estimated Distance</p>
                  <h2 className="text-xl font-bold text-slate-900">{totalDistanceKm != null ? `${totalDistanceKm} km` : '—'}</h2>
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 shadow-sm relative overflow-hidden">
                  <p className="text-xs text-slate-500">Estimated ETA</p>
                  <h2 className="text-xl font-bold text-slate-900">{etaMinutes != null ? `${etaMinutes} min` : '—'}</h2>
                  {etaMinutes != null && weatherCondition !== 'Clear' && (
                    <div className="absolute top-2 right-2 text-[10px] bg-red-100 text-red-700 px-1.5 py-0.5 rounded font-medium flex items-center gap-1">
                      <WeatherIcon /> Delayed
                    </div>
                  )}
                </div>
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 shadow-sm">
                  <p className="text-xs text-slate-500">Selected Vehicle</p>
                  <h2 className="text-xl font-bold text-slate-900">{vehicleType === 'truck' ? 'Lorry' : vehicleType.charAt(0).toUpperCase() + vehicleType.slice(1)}</h2>
                </div>
              </div>
              
              {/* Sustainability Impact Section */}
              {optimized && (
                <div className="mt-4 pt-4 border-t border-slate-200">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="flex h-5 w-5 rounded-full bg-emerald-100 items-center justify-center text-emerald-600">
                      <Zap className="h-3 w-3" />
                    </span>
                    <h3 className="text-sm font-semibold text-emerald-800">Sustainability Impact</h3>
                  </div>
                  <div className="grid grid-cols-3 gap-3 mb-3">
                    <div className="rounded-xl bg-emerald-50/50 border border-emerald-100 p-3 text-center">
                      <p className="text-[10px] sm:text-xs font-medium text-emerald-700 uppercase tracking-wider mb-1">Fuel Saved</p>
                      <h4 className="text-lg font-bold text-emerald-900">{fuelSavedLiters != null ? `${fuelSavedLiters} L` : '—'}</h4>
                    </div>
                    <div className="rounded-xl bg-emerald-50/50 border border-emerald-100 p-3 text-center">
                      <p className="text-[10px] sm:text-xs font-medium text-emerald-700 uppercase tracking-wider mb-1">Time Saved</p>
                      <h4 className="text-lg font-bold text-emerald-900">{timeSavedMinutes != null ? `${timeSavedMinutes} min` : '—'}</h4>
                    </div>
                    <div className="rounded-xl bg-emerald-50/50 border border-emerald-100 p-3 text-center">
                      <p className="text-[10px] sm:text-xs font-medium text-emerald-700 uppercase tracking-wider mb-1">CO₂ Reduced</p>
                      <h4 className="text-lg font-bold text-emerald-900">{co2ReducedKg != null ? `${co2ReducedKg} kg` : '—'}</h4>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-center shadow-inner">
                    <p className="text-xs font-medium text-slate-600 italic">
                      “AI optimization reduced distance, saved delivery time, lowered fuel usage, and reduced carbon emissions for this route.”
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {loading && (
            <div className="absolute inset-0 z-20 bg-white/60 backdrop-blur-sm flex items-center justify-center">
              <div className="rounded-2xl border border-slate-200 bg-white shadow-sm px-4 py-3 text-sm text-slate-700">
                Optimizing route…
              </div>
            </div>
          )}
          <div className="absolute inset-0 pt-28">
            <MapContainer center={defaultCenter} zoom={defaultZoom} className="h-full w-full">
              <TileLayer
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              />
              <FitBounds optimized={optimized} points={[warehouse, ...stops].filter(Boolean)} />
              {warehouse && (
                <Marker position={[warehouse.lat, warehouse.lon]}>
                  <Popup>Warehouse: {warehouse.name}</Popup>
                </Marker>
              )}
              {/* If optimized route is present, show numbered markers in the optimized order */}
              {optimized && optimized.ordered_points ? (
                optimized.ordered_points.map((point, index) => {
                  if (index === 0) return null; // Skip warehouse which is index 0
                  // Also optionally skip the last point if it returns back to the warehouse
                  if (index === optimized.ordered_points.length - 1 && point.name === warehouse.name) return null;
                  const icon = L.divIcon({
                    className: 'custom-div-icon',
                    html: `<div style="background-color: #2563eb; color: white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 12px; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">${index}</div>`,
                    iconSize: [24, 24],
                    iconAnchor: [12, 12]
                  });
                  return (
                    <Marker key={`opt-${index}`} position={[point.lat, point.lon]} icon={icon}>
                      <Popup>Delivery {index}: {point.name}</Popup>
                    </Marker>
                  );
                })
              ) : (
                /* Otherwise just show regular markers for unoptimized stops */
                stops.map((stop, index) => {
                  const icon = L.divIcon({
                    className: 'custom-div-icon',
                    html: `<div style="background-color: #64748b; color: white; border-radius: 50%; width: 24px; height: 24px; display: flex; align-items: center; justify-content: center; font-weight: bold; font-size: 12px; border: 2px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);">${index + 1}</div>`,
                    iconSize: [24, 24],
                    iconAnchor: [12, 12]
                  });
                  return (
                    <Marker key={`stop-${index}`} position={[stop.lat, stop.lon]} icon={icon}>
                      <Popup>Delivery {index + 1}: {stop.name}</Popup>
                    </Marker>
                  )
                })
              )}
              {optimized && optimized.route_geometry && (
                <Polyline
                  positions={optimized.route_geometry.map(([lat, lon]) => [lat, lon])}
                  color="#2563eb"
                  weight={5}
                  opacity={0.9}
                />
              )}
            </MapContainer>
          </div>

          {optimized && (
            <div className="absolute left-4 right-4 bottom-4 z-[1000] pointer-events-none">
              <div className="rounded-2xl border border-slate-200 bg-white/95 backdrop-blur shadow-sm p-4 pointer-events-auto">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">Optimized Delivery Order</h3>
                  <span className="text-xs text-slate-500">{stops.length} deliveries</span>
                </div>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {optimized.ordered_points.map((point, index) => {
                    let label = `Delivery ${index}`
                    if (index === 0) label = "Start: Warehouse"
                    else if (index === optimized.ordered_points.length - 1) label = "End: Warehouse"
                    
                    return (
                      <div
                        key={index}
                        className={`shrink-0 rounded-xl border ${index === 0 || index === optimized.ordered_points.length - 1 ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'} px-3 py-2`}
                        title={point.name}
                      >
                        <div className={`text-[11px] ${index === 0 || index === optimized.ordered_points.length - 1 ? 'text-amber-700 font-semibold' : 'text-slate-500'}`}>{label}</div>
                        <div className="text-sm font-medium text-slate-900 max-w-[240px] truncate">{point.name}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

export default App
