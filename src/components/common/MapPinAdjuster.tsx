import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Crosshair, Loader2, MapPin, Save } from 'lucide-react'

/**
 * Ajustar pin — mapa interativo para corrigir a coordenada de um endereço.
 * O pin arrastado/clicado pelo usuário é a FONTE da coordenada: nada aqui
 * passa por geocodificação. A gravação fica por conta da tela chamadora
 * (updateRecord padrão do PocketBase via SDK do app).
 */
export interface MapPinAdjusterProps {
  open: boolean
  title?: string
  initialLat?: number | null
  initialLng?: number | null
  onConfirm: (lat: number, lng: number) => void
  onClose: () => void
}

const DEFAULT_CENTER: [number, number] = [-14.235, -51.925] // centro do Brasil
const DEFAULT_ZOOM = 4

function pinIcon() {
  return L.divIcon({
    className: 'pin-ajustar-marker',
    html:
      '<div style="width:28px;height:28px;background:#dc2626;border:3px solid #fff;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center;">' +
      '<div style="width:8px;height:8px;background:#fff;border-radius:50%;"></div></div>',
    iconSize: [28, 28],
    iconAnchor: [14, 28],
  })
}

export function MapPinAdjuster({
  open,
  title = 'Ajustar pin',
  initialLat,
  initialLng,
  onConfirm,
  onClose,
}: MapPinAdjusterProps) {
  const mapDivRef = useRef<HTMLDivElement | null>(null)
  const mapRef = useRef<L.Map | null>(null)
  const markerRef = useRef<L.Marker | null>(null)
  const [lat, setLat] = useState<number | null>(typeof initialLat === 'number' ? initialLat : null)
  const [lng, setLng] = useState<number | null>(typeof initialLng === 'number' ? initialLng : null)
  const [gpsBusy, setGpsBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setLat(typeof initialLat === 'number' ? initialLat : null)
    setLng(typeof initialLng === 'number' ? initialLng : null)

    // deixa o Dialog montar o container antes de criar o mapa
    const timer = window.setTimeout(() => {
      if (!mapDivRef.current || mapRef.current) return
      const hasInitial =
        typeof initialLat === 'number' &&
        typeof initialLng === 'number' &&
        Number.isFinite(initialLat) &&
        Number.isFinite(initialLng)
      const center: [number, number] = hasInitial
        ? [initialLat as number, initialLng as number]
        : DEFAULT_CENTER

      const map = L.map(mapDivRef.current, {
        center,
        zoom: hasInitial ? 18 : DEFAULT_ZOOM,
        zoomControl: true,
      })
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      }).addTo(map)

      if (hasInitial) {
        markerRef.current = L.marker(center, {
          draggable: true,
          icon: pinIcon(),
        }).addTo(map)
      }

      map.on('click', (e: L.LeafletMouseEvent) => {
        setLat(e.latlng.lat)
        setLng(e.latlng.lng)
        if (markerRef.current) {
          markerRef.current.setLatLng(e.latlng)
        } else {
          markerRef.current = L.marker(e.latlng, { draggable: true, icon: pinIcon() }).addTo(map)
        }
      })

      if (markerRef.current) {
        markerRef.current.on('dragend', () => {
          const p = markerRef.current?.getLatLng()
          if (p) {
            setLat(p.lat)
            setLng(p.lng)
          }
        })
      }

      mapRef.current = map
      window.setTimeout(() => map.invalidateSize(), 150)
    }, 80)

    return () => {
      window.clearTimeout(timer)
      mapRef.current?.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, [open, initialLat, initialLng])

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return
    setGpsBusy(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const p: [number, number] = [pos.coords.latitude, pos.coords.longitude]
        setLat(p[0])
        setLng(p[1])
        mapRef.current?.flyTo(p, 18)
        if (markerRef.current) {
          markerRef.current.setLatLng(p)
        } else if (mapRef.current) {
          markerRef.current = L.marker(p, { draggable: true, icon: pinIcon() }).addTo(
            mapRef.current,
          )
        }
        setGpsBusy(false)
      },
      () => {
        setGpsBusy(false)
      },
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const handleSave = () => {
    if (lat == null || lng == null) return
    onConfirm(lat, lng)
    onClose()
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg w-[95vw] max-h-[92vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <MapPin className="h-4 w-4 text-red-600" />
            {title}
          </DialogTitle>
        </DialogHeader>

        <p className="text-xs text-slate-500 -mt-1">
          Arraste o pin ou toque no ponto exato no mapa. O que você marcar aqui é o que será gravado
          — sem geocodificação automática.
        </p>

        <div
          ref={mapDivRef}
          className="h-[46vh] min-h-[280px] w-full rounded-xl border border-slate-200 z-0"
        />

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-600">Latitude</Label>
            <Input
              type="number"
              step="any"
              value={lat != null ? lat : ''}
              onChange={(e) => setLat(e.target.value !== '' ? parseFloat(e.target.value) : null)}
              className="h-9 text-xs font-mono bg-slate-50"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold text-slate-600">Longitude</Label>
            <Input
              type="number"
              step="any"
              value={lng != null ? lng : ''}
              onChange={(e) => setLng(e.target.value !== '' ? parseFloat(e.target.value) : null)}
              className="h-9 text-xs font-mono bg-slate-50"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={gpsBusy}
            onClick={handleCaptureGps}
            className="min-h-[44px] text-xs"
          >
            {gpsBusy ? (
              <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
            ) : (
              <Crosshair className="h-3.5 w-3.5 mr-1 text-blue-600" />
            )}
            Usar GPS do aparelho
          </Button>
          {lat != null && lng != null && (
            <a
              href={`https://www.google.com/maps?q=${lat},${lng}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs underline font-semibold text-blue-800"
            >
              Conferir no Maps ↗
            </a>
          )}
        </div>

        <DialogFooter className="flex-row gap-2 justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            className="min-h-[44px] text-sm"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={lat == null || lng == null}
            onClick={handleSave}
            className="min-h-[44px] text-sm"
          >
            <Save className="h-4 w-4 mr-1" />
            Salvar coordenada
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
