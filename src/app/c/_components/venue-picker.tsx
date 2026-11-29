"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Crosshair, Loader2, LocateFixed, MapPinOff } from "lucide-react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import { Button } from "@/components/ui/button";

const PIN_HTML = `<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 41 16 41s15-14 15-25.2C31 7.6 24.3 1 16 1z" fill="#1d5a33" stroke="#fbf8f1" stroke-width="2"/><circle cx="16" cy="15.5" r="5.5" fill="#f0b135"/></svg>`;

const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * Leaflet + OpenStreetMap pin picker. Degrades gracefully: if tiles can't load (offline,
 * blocked network) it shows a notice and the caller's manual lat/lng inputs remain the source
 * of truth. "Use my current location" works either way.
 */
export function VenuePicker({
  lat,
  lng,
  onChange,
}: {
  lat: number;
  lng: number;
  onChange: (lat: number, lng: number) => void;
}) {
  const t = useTranslations("eventForm");
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const marker = useRef<Leaflet.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState(false);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Init once.
  useEffect(() => {
    let cancelled = false;
    let loaded = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      const L = await import("leaflet");
      if (cancelled || !el.current) return;
      const start: [number, number] = valid(lat, lng) ? [lat, lng] : [11.8745, 75.3704];
      const m = L.map(el.current, { zoomControl: true, attributionControl: true }).setView(
        start,
        15,
      );
      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap",
      });
      tiles.on("tileload", () => {
        loaded += 1;
        setState("ready");
      });
      tiles.on("tileerror", () => {
        if (loaded === 0) setState("unavailable");
      });
      tiles.addTo(m);
      timer = setTimeout(() => loaded === 0 && setState("unavailable"), 8000);
      const icon = L.divIcon({
        html: PIN_HTML,
        className: "",
        iconSize: [32, 42],
        iconAnchor: [16, 41],
      });
      const mk = L.marker(start, { draggable: true, icon, keyboard: true }).addTo(m);
      mk.on("dragend", () => {
        const p = mk.getLatLng();
        onChangeRef.current(round(p.lat), round(p.lng));
      });
      m.on("click", (e: Leaflet.LeafletMouseEvent) => {
        mk.setLatLng(e.latlng);
        onChangeRef.current(round(e.latlng.lat), round(e.latlng.lng));
      });
      map.current = m;
      marker.current = mk;
    })().catch(() => setState("unavailable"));
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      map.current?.remove();
      map.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialise once; later moves sync below
  }, []);

  // Keep the pin in sync with manual input.
  useEffect(() => {
    if (!map.current || !marker.current || !valid(lat, lng)) return;
    const cur = marker.current.getLatLng();
    if (Math.abs(cur.lat - lat) < 1e-7 && Math.abs(cur.lng - lng) < 1e-7) return;
    marker.current.setLatLng([lat, lng]);
    map.current.panTo([lat, lng]);
  }, [lat, lng]);

  function locate() {
    if (!("geolocation" in navigator)) return setLocError(true);
    setLocating(true);
    setLocError(false);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        onChange(round(p.coords.latitude), round(p.coords.longitude));
      },
      () => {
        setLocating(false);
        setLocError(true);
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  return (
    <div className="space-y-2">
      <div className="bg-muted relative isolate h-60 overflow-hidden rounded-2xl border sm:h-72">
        <div ref={el} className="absolute inset-0 z-0" aria-label={t("pin")} role="application" />
        {state !== "ready" && (
          <div className="bg-muted/95 absolute inset-0 z-[500] flex flex-col items-center justify-center gap-2 p-5 text-center">
            {state === "loading" ? (
              <>
                <Loader2 className="text-primary size-6 animate-spin" aria-hidden />
                <p className="text-muted-foreground text-sm font-medium">{t("mapLoading")}</p>
              </>
            ) : (
              <>
                <MapPinOff className="text-muted-foreground size-7" aria-hidden />
                <p className="max-w-xs text-sm font-medium">{t("mapUnavailable")}</p>
                {valid(lat, lng) && (
                  <p className="tabular text-muted-foreground flex items-center gap-1 text-xs font-semibold">
                    <Crosshair className="size-3.5" aria-hidden />
                    {lat.toFixed(5)}, {lng.toFixed(5)}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        onClick={locate}
        disabled={locating}
      >
        {locating ? <Loader2 className="animate-spin" aria-hidden /> : <LocateFixed aria-hidden />}
        {locating ? t("locating") : t("useMyLocation")}
      </Button>
      {locError && <p className="text-bad text-sm font-semibold">{t("locationFailed")}</p>}
    </div>
  );
}

function round(n: number) {
  return Math.round(n * 1e6) / 1e6;
}

/** Pull "lat,lng" out of common Google Maps URL shapes. Short links can't be parsed. */
export function coordsFromMapsUrl(url: string): { lat: number; lng: number } | null {
  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
  ];
  let text = url;
  try {
    text = decodeURIComponent(url);
  } catch {
    // keep raw
  }
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (valid(lat, lng)) return { lat, lng };
    }
  }
  return null;
}
