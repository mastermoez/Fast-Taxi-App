import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import * as Location from "expo-location";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Asset } from "expo-asset";
import { File, Directory, Paths } from "expo-file-system";
import { Map, Camera, Marker, UserLocation } from "@maplibre/maplibre-react-native";

const MAP_STYLE = "https://tiles.openfreemap.org/styles/dark";

function createOfflineStyle(fileUri, glyphsDirectoryUri) {
  const absolutePath = String(fileUri).replace(/^file:\/\//, "");

  return {
    version: 8,
    name: "Fast Taxi Myanmar Offline",
    center: [95.9, 19.0],
    zoom: 6,
    glyphs: `${glyphsDirectoryUri}/{fontstack}/{range}.pbf`,
    sources: {
      shortbread: {
        type: "vector",
        url: `mbtiles://${absolutePath}`,
        minzoom: 0,
        maxzoom: 14,
        attribution: "© OpenStreetMap contributors",
      },
    },
    layers: [
      {
        id: "background",
        type: "background",
        paint: { "background-color": "#08111F" },
      },
      {
        id: "land",
        type: "fill",
        source: "shortbread",
        "source-layer": "land",
        paint: { "fill-color": "#172536" },
      },
      {
        id: "ocean",
        type: "fill",
        source: "shortbread",
        "source-layer": "ocean",
        paint: { "fill-color": "#0B2233" },
      },
      {
        id: "water-polygons",
        type: "fill",
        source: "shortbread",
        "source-layer": "water_polygons",
        paint: { "fill-color": "#123B55" },
      },
      {
        id: "water-lines",
        type: "line",
        source: "shortbread",
        "source-layer": "water_lines",
        paint: { "line-color": "#28708D", "line-width": 1.2 },
      },
      {
        id: "boundaries",
        type: "line",
        source: "shortbread",
        "source-layer": "boundaries",
        paint: {
          "line-color": "#71849A",
          "line-width": 1,
          "line-dasharray": [2, 2],
        },
      },
      {
        id: "street-polygons",
        type: "fill",
        source: "shortbread",
        "source-layer": "street_polygons",
        paint: { "fill-color": "#293B50" },
      },
      {
        id: "streets",
        type: "line",
        source: "shortbread",
        "source-layer": "streets",
        paint: {
          "line-color": "#8294A8",
          "line-width": [
            "interpolate", ["linear"], ["zoom"],
            5, 0.3, 10, 1, 14, 2.5
          ],
        },
      },
      {
        id: "bridges",
        type: "line",
        source: "shortbread",
        "source-layer": "bridges",
        paint: { "line-color": "#C0A66B", "line-width": 2 },
      },
      {
        id: "buildings",
        type: "fill",
        source: "shortbread",
        "source-layer": "buildings",
        paint: { "fill-color": "#34465B", "fill-opacity": 0.8 },
      },
      {
        id: "country-city-labels",
        type: "symbol",
        source: "shortbread",
        "source-layer": "boundary_labels",
        layout: {
          "text-field": ["coalesce", ["get", "name"], ["get", "name_en"]],
          "text-font": ["FastTaxiNoto"],
          "text-size": 13,
          "text-anchor": "center",
          "text-max-width": 9,
        },
        paint: {
          "text-color": "#F5DFA0",
          "text-halo-color": "#08111F",
          "text-halo-width": 1.5,
        },
      },
      {
        id: "place-labels",
        type: "symbol",
        source: "shortbread",
        "source-layer": "place_labels",
        layout: {
          "text-field": ["coalesce", ["get", "name"], ["get", "name_en"]],
          "text-font": ["FastTaxiNoto"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 5, 10, 10, 14, 14, 17],
          "text-anchor": "center",
          "text-max-width": 8,
          "text-allow-overlap": false,
        },
        paint: {
          "text-color": "#E5EDF7",
          "text-halo-color": "#08111F",
          "text-halo-width": 1.5,
        },
      },
      {
        id: "road-labels",
        type: "symbol",
        source: "shortbread",
        "source-layer": "street_labels",
        minzoom: 10,
        layout: {
          "symbol-placement": "line",
          "text-field": ["coalesce", ["get", "name"], ["get", "name_en"], ["get", "ref"]],
          "text-font": ["FastTaxiNoto"],
          "text-size": 10,
          "text-max-angle": 35,
          "text-keep-upright": true,
        },
        paint: {
          "text-color": "#C7D5E5",
          "text-halo-color": "#101C2B",
          "text-halo-width": 1.3,
        },
      },
      {
        id: "water-labels",
        type: "symbol",
        source: "shortbread",
        "source-layer": "water_polygons_labels",
        layout: {
          "text-field": ["coalesce", ["get", "name"], ["get", "name_en"]],
          "text-font": ["FastTaxiNoto"],
          "text-size": 11,
          "text-max-width": 8,
        },
        paint: {
          "text-color": "#83CBE8",
          "text-halo-color": "#0B2233",
          "text-halo-width": 1.2,
        },
      },
    ],
  };
}
const DEFAULT_CENTER = [96.1, 19.7];

export default function NativeOfflineMap({
  coords,
  pickup,
  stops = [],
  destination,
  activeTrip = false,
  onMapReady,
  onMapError,
  offlineMapPath,
}) {
  const cameraRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [places, setPlaces] = useState([]);
  const [glyphsDirectoryUri, setGlyphsDirectoryUri] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function prepareOfflineGlyphs() {
      const root = new Directory(Paths.document, "FastTaxiGlyphs");
      root.create({ idempotent: true, intermediates: true });

      const fontFolder = new Directory(root, "FastTaxiNoto");
      fontFolder.create({ idempotent: true, intermediates: true });

      const bundledGlyphs = [
        { range: "0-255", module: require("./assets/glyphs/FastTaxiNoto/0-255.pbf") },
        { range: "4096-4351", module: require("./assets/glyphs/FastTaxiNoto/4096-4351.pbf") },
        { range: "43520-43775", module: require("./assets/glyphs/FastTaxiNoto/43520-43775.pbf") },
      ];

      for (const item of bundledGlyphs) {
        const target = new File(fontFolder, item.range + ".pbf");

        if (target.exists && (target.size || 0) > 1000) continue;

        const asset = Asset.fromModule(item.module);
        await asset.downloadAsync();

        if (!asset.localUri) {
          throw new Error("Font asset localUri မရရှိပါ: " + item.range);
        }

        if (target.exists) target.delete();
        new File(asset.localUri).copy(target);

        if (!target.exists || (target.size || 0) < 1000) {
          throw new Error("Font ဖိုင်ကူးယူမှု မပြည့်စုံပါ: " + item.range);
        }
      }

      if (!cancelled) setGlyphsDirectoryUri(root.uri);
    }

    prepareOfflineGlyphs().catch(error => {
      console.warn("Fast Taxi Offline Glyphs:", error);
    });

    return () => { cancelled = true; };
  }, []);
  const mapStyle = useMemo(
    () => offlineMapPath && glyphsDirectoryUri ? createOfflineStyle(offlineMapPath, glyphsDirectoryUri) : MAP_STYLE,
    [offlineMapPath, glyphsDirectoryUri]
  );

  const gpsCoordinate = useMemo(() => {
    if (!coords) return null;
    return [coords.longitude, coords.latitude];
  }, [coords]);

  useEffect(() => {
    if (!mapReady) return;

    const coordinates = [
      ...places.map(place => place.coordinate),
      ...(gpsCoordinate ? [gpsCoordinate] : []),
    ].filter(point =>
      Array.isArray(point) &&
      point.length === 2 &&
      Number.isFinite(point[0]) &&
      Number.isFinite(point[1])
    );

    if (coordinates.length === 0) return;

    if (coordinates.length === 1) {
      cameraRef.current?.easeTo({
        center: coordinates[0],
        zoom: 15,
        duration: 700,
      });
      return;
    }

    const longitudes = coordinates.map(point => point[0]);
    const latitudes = coordinates.map(point => point[1]);

    const west = Math.min(...longitudes);
    const east = Math.max(...longitudes);
    const south = Math.min(...latitudes);
    const north = Math.max(...latitudes);

    if (east - west < 0.0001 && north - south < 0.0001) {
      cameraRef.current?.easeTo({
        center: [west, south],
        zoom: 15,
        duration: 700,
      });
      return;
    }

    cameraRef.current?.fitBounds(
      [west, south, east, north],
      {
        padding: { top: 45, right: 35, bottom: 45, left: 35 },
        duration: 700,
      }
    );
  }, [places, gpsCoordinate, mapReady]);

  useEffect(() => {
    let cancelled = false;

    async function resolvePlaces() {
      const entries = [
        { name: pickup, type: "PICKUP", color: "#F5C400" },
        ...stops.map((name, index) => ({
          name,
          type: `STOP ${index + 1}`,
          color: "#32D69A",
        })),
        { name: destination, type: "DROP", color: "#FF665C" },
      ];

      const resolved = [];
      const cacheKey = "fast_taxi_geocode_cache_v1";
      let coordinateCache = {};

      try {
        coordinateCache = JSON.parse(
          (await AsyncStorage.getItem(cacheKey)) || "{}"
        );
      } catch (error) {
        console.warn("Fast Taxi coordinate cache read:", error);
      }

      let cacheChanged = false;

      for (const entry of entries) {
        const name = String(entry.name || "").trim();
        if (!name) continue;

        if (
          name === "လက်ရှိတည်နေရာ" ||
          name.toLowerCase() === "current location"
        ) {
          if (gpsCoordinate) {
            resolved.push({ ...entry, coordinate: gpsCoordinate });
          }
          continue;
        }

        const normalizedName = name.toLowerCase();
        const cached = coordinateCache[normalizedName];

        if (
          Array.isArray(cached) &&
          cached.length === 2 &&
          Number.isFinite(cached[0]) &&
          Number.isFinite(cached[1])
        ) {
          resolved.push({ ...entry, coordinate: cached });
          continue;
        }

        try {
          const result = await Location.geocodeAsync(name);
          if (result?.length) {
            const coordinate = [
              result[0].longitude,
              result[0].latitude,
            ];

            resolved.push({ ...entry, coordinate });
            coordinateCache[normalizedName] = coordinate;
            cacheChanged = true;
          }
        } catch (error) {
          console.warn("Fast Taxi geocoding:", name, error);
        }
      }

      if (cacheChanged) {
        try {
          await AsyncStorage.setItem(
            cacheKey,
            JSON.stringify(coordinateCache)
          );
        } catch (error) {
          console.warn("Fast Taxi coordinate cache save:", error);
        }
      }

      if (!cancelled) setPlaces(resolved);
    }

    resolvePlaces();

    return () => {
      cancelled = true;
    };
  }, [pickup, stops, destination, gpsCoordinate]);

  const initialCenter = gpsCoordinate || DEFAULT_CENTER;

  return (
    <View style={styles.container}>
      <Map
        style={styles.map}
        androidView="texture"
        mapStyle={mapStyle}
        logo
        attribution
        tintColor="#F5C400"
        touchRotate
        touchZoom
        dragPan
        onDidFinishLoadingMap={() => {
          setMapReady(true);
          onMapReady?.();
        }}
        onDidFailLoadingMap={() => {
          setMapReady(false);
          onMapError?.();
        }}
      >
        <Camera
          ref={cameraRef}
          initialViewState={{
            center: initialCenter,
            zoom: gpsCoordinate ? 15 : 6,
          }}
        />

        <UserLocation
          animated
          accuracy
          heading={activeTrip}
          minDisplacement={2}
        />

        {gpsCoordinate && (
          <Marker id="fast-taxi-gps" lngLat={gpsCoordinate}>
            <View style={styles.gpsMarker}>
              <Text style={styles.gpsText}>🚕</Text>
            </View>
          </Marker>
        )}

        {places.map((place, index) => (
          <Marker
            key={`${place.type}-${index}`}
            id={`fast-taxi-place-${index}`}
            lngLat={place.coordinate}
          >
            <View style={[styles.placeMarker, { backgroundColor: place.color }]}>
              <Text style={styles.placeText}>{place.type}</Text>
            </View>
          </Marker>
        ))}
      </Map>

      {!mapReady && (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>FAST TAXI · MAP LOADING</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: "100%",
    height: 320,
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#080D18",
  },
  map: {
    flex: 1,
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#080D18",
  },
  loadingText: {
    color: "#F5C400",
    fontWeight: "bold",
  },
  gpsMarker: {
    width: 38,
    height: 38,
    borderRadius: 20,
    backgroundColor: "#F5C400",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  gpsText: {
    fontSize: 20,
  },
  placeMarker: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#FFFFFF",
  },
  placeText: {
    color: "#101827",
    fontSize: 11,
    fontWeight: "bold",
  },
});
