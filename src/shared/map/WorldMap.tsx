import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, MapPin, Play, Skull, Star, CheckCircle2, Globe } from 'lucide-react';
import { DEFAULT_WORLD_REGIONS, WORLD_VIEWBOX } from './worldData';
import { canLaunchStage } from '../../game/stageAccess';
import type { CityCheckpointDef, CityStatus, WorldMapProps, WorldRegionId } from './types';
import {
  LABEL_CHAR_W,
  LABEL_CHAR_W_AR,
  labelFor,
  neighbourOf,
  placeCityLabels,
  viewBoxFor,
  zoomBand,
  type LabelSlot,
  type ZoomLevel,
} from './zoom';
import './world-map.css';

function buildRoutePath(cities: CityCheckpointDef[]): string {
  if (cities.length < 2) return '';
  const ordered = [...cities].sort((a, b) => a.order - b.order);
  return ordered.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
}

export const WorldMap: React.FC<WorldMapProps> = ({
  regions = DEFAULT_WORLD_REGIONS,
  initialFocus = 'africa',
  cityStatuses = {},
  cityStars = {},
  highestStage,
  selectedCityId,
  isAr = false,
  onSelectCity,
  onLaunchCity,
  className = '',
}) => {
  const [focus, setFocus] = useState<WorldRegionId | 'world'>(initialFocus);
  const [zoom, setZoom] = useState<ZoomLevel>('all');
  // The invisible tap target is a fixed 44px on screen, so it has to be converted back into map
  // units using the size the SVG is actually rendered at. In map units it shrank with every zoom.
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [svgBox, setSvgBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      setSvgBox({ w: r.width, h: r.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const [internalCityId, setInternalCityId] = useState<string | null>(() => {
    const firstOpen = regions.find((r) => r.unlocked)?.cities[0];
    return firstOpen?.id ?? null;
  });

  const activeCityId = selectedCityId !== undefined ? selectedCityId : internalCityId;

  const focusedRegion = useMemo(
    () => (focus === 'world' ? null : regions.find((r) => r.id === focus) ?? null),
    [focus, regions],
  );

  const sliceBand = useMemo(
    () =>
      focusedRegion && zoom !== 'all'
        ? zoomBand(focusedRegion.viewBox, zoom, focusedRegion.cities)
        : null,
    [focusedRegion, zoom]
  );

  const viewBox = focusedRegion
    ? viewBoxFor(focusedRegion.viewBox, zoom, focusedRegion.cities)
    : WORLD_VIEWBOX;

  const allCities = useMemo(() => regions.flatMap((r) => r.cities), [regions]);

  const resolveStatus = (city: CityCheckpointDef): CityStatus => {
    const explicit = cityStatuses[city.id];
    if (explicit) return explicit;
    const region = regions.find((r) => r.id === city.regionId);
    if (!region?.unlocked) return 'locked';
    return city.order === 1 ? 'active' : 'locked';
  };

  // One formatter for both measuring and painting: measuring "Kampala" and then drawing
  // "Kampala Floodway" is how a label ends up clipped at the map edge.
  // The label drawn is the label measured, and at a magnified zoom only a short name fits next to
  // its neighbours: the descriptor lives in the card, the stage number on the checkpoint.
  const cityLabel = (city: CityCheckpointDef) => labelFor(city, isAr);

  // Text in an SVG scales with the viewBox, so a zoom level magnified the names as well as the
  // map: at South they were twice the size and drifted a hundred pixels from their own dot. The
  // size is expressed in map units derived from the visible width, which keeps the rendered size
  // constant however far the map is zoomed.
  const viewBoxWidth = Number(viewBox.split(/\s+/)[2]) || 220;
  // preserveAspectRatio="meet" fits whichever side runs out first, so the scale is the smaller of
  // the two ratios; using the width alone over-sized the target on tall, narrow panels.
  const viewBoxHeight = Number(viewBox.split(/\s+/)[3]) || 270;
  const pxPerUnit =
    svgBox.w > 0 && svgBox.h > 0
      ? Math.min(svgBox.w / viewBoxWidth, svgBox.h / viewBoxHeight)
      : 1;
  const tapRadius = 22 / pxPerUnit;
  const labelFont = (9 * viewBoxWidth) / 220;

  const nodeRadius = (city: CityCheckpointDef) =>
    city.isBoss ? 10 : focus === 'world' ? 5.4 : 8.4;

  const labelSlots = useMemo(() => {
    if (focus === 'world' || zoom === 'all' || !focusedRegion || !sliceBand) return new Map<string, LabelSlot>();
    const inBand = new Set(
      focusedRegion.cities
        .filter((city) => !sliceBand || (city.y >= sliceBand.top && city.y <= sliceBand.bottom))
        .map((city) => city.id)
    );
    const sliceX = sliceBand?.left ?? 0;
    const sliceW = sliceBand?.width ?? 0;
    const sliceY = sliceBand?.top ?? 0;
    const sliceH = sliceBand ? sliceBand.bottom - sliceBand.top : 0;
    return placeCityLabels(
      focusedRegion.cities,
      nodeRadius,
      activeCityId,
      // The map needs the city, not the checkpoint's full title: "Kampala" fits where
      // "Kampala Floodway" collides, and the stage number already says which checkpoint it is.
      cityLabel,
      inBand,
      Number.isFinite(sliceX) && Number.isFinite(sliceW) ? sliceX + sliceW / 2 : undefined,
      // Horizontally the viewBox is exactly the visible width (preserveAspectRatio="meet" fits
      // the wider side), so a name outside it is clipped mid-word. Vertically the box is padded,
      // so a name may spill into the padding and still be readable.
      // A zoom level magnifies now, so the slice itself keeps names inside the frame; the edge
      // check only guards the seam, and a name that still does not fit is dropped below.
      Number.isFinite(sliceX) && Number.isFinite(sliceW)
        ? { left: sliceX + 1, right: sliceX + sliceW - 1 }
        : undefined,
      Number.isFinite(sliceY) && Number.isFinite(sliceH)
        ? { top: sliceY - sliceH * 0.3, bottom: sliceY + sliceH * 1.3 }
        : undefined,
      (isAr ? 0.62 : 0.58) * labelFont,
      isAr,
      labelFont * 1.35
    );
  }, [focus, zoom, focusedRegion, sliceBand, activeCityId, isAr]);

  const selectedCity = useMemo(
    () => allCities.find((c) => c.id === activeCityId) ?? null,
    [allCities, activeCityId],
  );

  const selectedRegion = selectedCity
    ? regions.find((r) => r.id === selectedCity.regionId) ?? null
    : null;
  const selectedStatus = selectedCity ? resolveStatus(selectedCity) : 'locked';
  const selectedStars = selectedCity ? cityStars[selectedCity.id] ?? 0 : 0;

  const handleCityTap = (city: CityCheckpointDef) => {
    setInternalCityId(city.id);
    if (focus === 'world') {
      setFocus(city.regionId);
    }
    onSelectCity?.(city);
  };

      const focusedCities = useMemo(() => {
    if (focus === 'world') return [];
    const region = regions.find((r) => r.id === focus);
    return region ? [...region.cities].sort((a, b) => a.order - b.order) : [];
  }, [focus, regions]);

  // One ordered route, so the card can step to the neighbouring city. Both arrows go through the
  // same handleCityTap a node tap uses, which is what keeps selectedStage the single source of truth.
  const orderedCities = focus === 'world' ? allCities : focusedCities;
  const selectedIndex = orderedCities.findIndex((c) => c.id === activeCityId);
  const stepCity = (delta: number) => {
    const next = neighbourOf(orderedCities, activeCityId, delta);
    if (next) handleCityTap(next);
  };


  return (
    <div className={`wm-root ${className}`} dir={isAr ? 'rtl' : 'ltr'}>
      {/* Region Focus Bar */}
      <div className="wm-tabs" role="tablist" aria-label={isAr ? 'مناطق العالم' : 'World regions'}>
        <button
          type="button"
          role="tab"
          aria-selected={focus === 'world'}
          className={`wm-tab ${focus === 'world' ? 'active' : ''}`}
          onClick={() => setFocus('world')}
        >
          <Globe size={13} />
          <span>{isAr ? 'العالم' : 'World'}</span>
        </button>
        {regions.map((region) => (
          <button
            key={region.id}
            type="button"
            role="tab"
            aria-selected={focus === region.id}
            className={`wm-tab ${focus === region.id ? 'active' : ''} ${region.unlocked ? '' : 'locked'}`}
            onClick={() => {
              setFocus(region.id);
              setZoom('all');
            }}
          >
            {!region.unlocked && <Lock size={11} />}
            <span>{isAr ? region.nameAr : region.nameEn}</span>
          </button>
        ))}
      </div>

      {focusedRegion && (
        <div className="wm-zoom" role="group" aria-label={isAr ? 'تكبير الخريطة' : 'Map zoom'}>
          {(['all', 'north', 'center', 'south'] as const).map((part) => (
            <button
              key={part}
              type="button"
              className={`wm-zoom-btn ${zoom === part ? 'active' : ''}`}
              onClick={() => setZoom(part)}
            >
              {isAr
                ? part === 'all'
                  ? 'الكل'
                  : part === 'north'
                    ? 'شمال'
                    : part === 'center'
                      ? 'وسط'
                      : 'جنوب'
                : part === 'all'
                  ? 'All'
                  : part === 'north'
                    ? 'North'
                    : part === 'center'
                      ? 'Center'
                      : 'South'}
            </button>
          ))}
        </div>
      )}

      {/* Interactive 2D SVG Map */}
      <div className="wm-stage">
        <svg
          ref={svgRef}
          className="wm-svg"
          viewBox={viewBox}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={isAr ? 'خريطة تحرير العالم' : 'World liberation map'}
        >
          <defs>
            <pattern id="wm-grid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(148,163,184,0.08)" strokeWidth="0.8" />
            </pattern>
            <filter id="wm-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect x="0" y="0" width="1000" height="520" fill="url(#wm-grid)" />

          {/* Continents */}
          {regions.map((region) => {
            const isFocused = focus === region.id;
            return (
              <g
                key={region.id}
                className={`wm-region ${region.unlocked ? 'unlocked' : 'locked'} ${isFocused ? 'focused' : ''}`}
                onClick={() => {
                  if (focus === 'world') setFocus(region.id);
                }}
              >
                {region.paths.map((d, idx) => (
                  <path key={idx} d={d} className="wm-land" />
                ))}
                {focus === 'world' && (
                  <text x={region.labelX} y={region.labelY} className="wm-region-label" textAnchor="middle">
                    {isAr ? region.nameAr : region.nameEn}
                  </text>
                )}
              </g>
            );
          })}

          {/* Liberation Routes */}
          {regions.map((region) => {
            const d = buildRoutePath(region.cities);
            if (!d) return null;
            return (
              <path
                key={`route-${region.id}`}
                d={d}
                className={`wm-route ${region.unlocked ? 'unlocked' : 'locked'}`}
              />
            );
          })}

          {/* City Checkpoints */}
          {allCities.map((city) => {
            const status = resolveStatus(city);
            const isSelected = city.id === activeCityId;
            // Bigger targets: the node is the smallest thing a thumb has to hit on a phone.
            const r = nodeRadius(city);
            return (
              <g
                key={city.id}
                className={`wm-node wm-node--${status} ${city.isBoss ? 'wm-node--boss' : ''} ${isSelected ? 'selected' : ''}`}
                transform={`translate(${city.x}, ${city.y})`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleCityTap(city);
                }}
              >
                <circle r={tapRadius} fill="transparent" />
                {status === 'active' && <circle r={r + 5} className="wm-pulse" />}
                {isSelected && <circle r={r + 3.5} className="wm-ring" />}
                <circle
                  r={r}
                  className="wm-dot"
                  filter={status === 'active' || status === 'liberated' ? 'url(#wm-glow)' : undefined}
                />
                {focus !== 'world' && (
                  <text className="wm-node-num" textAnchor="middle" dy="0.35em">
                    {city.stageNumber ?? city.order}
                  </text>
                )}
              </g>
            );
          })}

          {/* City names are painted after every checkpoint, in their own layer: inside the node
              group a later checkpoint drew its dot over an earlier city's name, which is how the
              selected city ended up as a grey smudge under Alexandria's marker. */}
          <g className="wm-labels">
            {allCities.map((city) => {
              const labelSlot = labelSlots.get(city.id);
              if (!labelSlot) return null;
              return (
                <text
                  key={`label-${city.id}`}
                  x={city.x + labelSlot.dx}
                  y={city.y + labelSlot.dy}
                  className="wm-city-label"
                  textAnchor={labelSlot.anchor}
                  // Inline, not an attribute: the stylesheet's font-size would win over it.
                  style={{ fontSize: labelFont }}
                >
                  {cityLabel(city)}
                </text>
              );
            })}
          </g>
        </svg>

        {focusedRegion && !focusedRegion.unlocked && (
          <div className="wm-region-lock-banner">
            <Lock size={13} />
            <span>
              {isAr ? 'منطقة مقفولة — قادمة قريباً' : 'Locked region — coming soon'}
            </span>
          </div>
        )}
      </div>

      {/* Quick-tap city pills so every node on the map can also be selected cleanly on small touch screens */}
      {focusedCities.length > 0 && (
        <div className="wm-tabs" aria-label={isAr ? 'مدن المنطقة' : 'Region cities'}>
          {focusedCities.map((city) => {
            const cStatus = resolveStatus(city);
            const isSel = city.id === activeCityId;
            return (
              <button
                key={city.id}
                type="button"
                className={`wm-tab ${isSel ? 'active' : ''} ${cStatus === 'locked' ? 'locked' : ''}`}
                onClick={() => handleCityTap(city)}
              >
                {city.isBoss ? (
                  <Skull size={11} />
                ) : cStatus === 'locked' ? (
                  <Lock size={11} />
                ) : cStatus === 'liberated' ? (
                  <CheckCircle2 size={11} />
                ) : (
                  <MapPin size={11} />
                )}
                <span>{isAr ? city.nameAr : city.nameEn}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected City Card */}
      {selectedCity && (
        <div className="wm-card">
          <div className="wm-card-main">
            <div className="wm-card-title-row">
              {selectedCity.isBoss ? (
                <Skull size={15} className="wm-icon-boss" />
              ) : selectedStatus === 'liberated' ? (
                <CheckCircle2 size={15} className="wm-icon-ok" />
              ) : selectedStatus === 'active' ? (
                <MapPin size={15} className="wm-icon-active" />
              ) : (
                <Lock size={14} className="wm-icon-lock" />
              )}
              <span className="wm-card-title">{isAr ? selectedCity.nameAr : selectedCity.nameEn}</span>
              {selectedRegion && (
                <span className="wm-card-region">{isAr ? selectedRegion.nameAr : selectedRegion.nameEn}</span>
              )}
            </div>
            {(selectedCity.taglineEn || selectedCity.taglineAr) && (
              <div className="wm-card-sub">
                {isAr ? selectedCity.taglineAr ?? selectedCity.taglineEn : selectedCity.taglineEn ?? selectedCity.taglineAr}
              </div>
            )}
            {selectedStars > 0 && (
              <div className="wm-card-stars" aria-label={`${selectedStars} / 5`}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={11}
                    fill={n <= selectedStars ? '#eab308' : 'none'}
                    stroke={n <= selectedStars ? '#eab308' : '#475569'}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="wm-nav">
            <button
              type="button"
              className="wm-nav-btn"
              disabled={selectedIndex <= 0}
              onClick={() => stepCity(-1)}
              aria-label={isAr ? 'المدينة السابقة' : 'Previous city'}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              type="button"
              className="wm-nav-btn"
              disabled={selectedIndex < 0 || selectedIndex >= orderedCities.length - 1}
              onClick={() => stepCity(1)}
              aria-label={isAr ? 'المدينة التالية' : 'Next city'}
            >
              <ChevronRight size={17} />
            </button>
          </div>

          {onLaunchCity && (() => {
            // Match canLaunchStage exactly: the map must not offer a stage the launch guard
            // refuses, and must not lock one the guard allows.
            const selectedStageNumber = selectedCity.stageNumber ?? selectedCity.order;
            const launchBlocked =
              highestStage !== undefined
                ? !canLaunchStage(selectedStageNumber, highestStage)
                : selectedStatus === 'locked';
            return (
            <button
              type="button"
              className={`wm-cta ${launchBlocked ? 'disabled' : ''}`}
              disabled={launchBlocked}
              onClick={() => onLaunchCity(selectedCity)}
            >
              {launchBlocked ? (
                <>
                  <Lock size={14} />
                  <span>{isAr ? 'مقفول' : 'Locked'}</span>
                </>
              ) : (
                <>
                  <Play size={14} />
                  <span>{selectedStatus === 'liberated' ? (isAr ? 'إعادة' : 'Replay') : isAr ? 'تحرير' : 'Deploy'}</span>
                </>
              )}
            </button>
            );
          })()}
        </div>
      )}
    </div>
  );
};
