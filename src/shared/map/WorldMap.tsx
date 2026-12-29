import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, MapPin, Play, Skull, Star, CheckCircle2, Globe } from 'lucide-react';
import { DEFAULT_WORLD_REGIONS, WORLD_VIEWBOX } from './worldData';
import { canLaunchStage } from '../../game/stageAccess';
import type { CityCheckpointDef, CityStatus, WorldMapProps, WorldRegionId } from './types';
import './world-map.css';

function buildRoutePath(cities: CityCheckpointDef[]): string {
  if (cities.length < 2) return '';
  const ordered = [...cities].sort((a, b) => a.order - b.order);
  return ordered.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
}

/**
 * The vertical third a zoom level shows. Width is decided in the component, because it is centred
 * on the cities of that third rather than on the whole continent: a window centred on the region
 * cuts off the left side and leaves the cities on it no room to name themselves.
 */
function sliceBandY(viewBox: string, part: 'north' | 'center' | 'south'): { top: number; height: number } | null {
  const [, y, , h] = viewBox.split(/\s+/).map(Number);
  if (![y, h].every((n) => Number.isFinite(n))) return null;
  const height = h * 0.34;
  const top = part === 'north' ? y : part === 'center' ? y + h * 0.33 : y + h * 0.66;
  return { top, height };
}

/** Rough box for an SVG label at the map's label size; used only to avoid collisions. */
const LABEL_CHAR_W = 5.5;
/** Arabic glyphs run wider than Latin ones at the same size; a shared width under-measures them. */
const LABEL_CHAR_W_AR = 9.2;
const LABEL_H = 12;

interface LabelSlot {
  dx: number;
  dy: number;
  anchor: 'start' | 'end';
}

/**
 * Choose which city names can be drawn without landing on each other or on a checkpoint.
 *
 * Two names on one continent, or a name across a neighbouring node, is what the map looked like
 * before: every city in the region was labelled because the region was focused, and the names
 * piled up. This places the selected city and the bosses first, tries four slots around each node,
 * and simply does not draw a name that fits nowhere. Numbers always stay, so nothing is lost.
 */
function placeCityLabels(
  cities: CityCheckpointDef[],
  radius: (city: CityCheckpointDef) => number,
  selectedId: string | null | undefined,
  labelOf: (city: CityCheckpointDef) => string,
  placeOnly?: Set<string>,
  centerX?: number,
  boundsX?: { left: number; right: number },
  boundsY?: { top: number; bottom: number },
  charWidth: number = LABEL_CHAR_W,
  rtl: boolean = false
): Map<string, LabelSlot> {
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  const nodes = cities.map((city) => {
    const r = radius(city);
    return { id: city.id, x: city.x - r, y: city.y - r, w: r * 2, h: r * 2 };
  });
  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number }
  ) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

  const order = [...cities].sort((a, b) => {
    if (a.id === selectedId) return -1;
    if (b.id === selectedId) return 1;
    if (Boolean(a.isBoss) !== Boolean(b.isBoss)) return a.isBoss ? -1 : 1;
    return a.order - b.order;
  });

  const placed = new Map<string, LabelSlot>();
  for (const city of order) {
    // Every checkpoint on screen is an obstacle, including the ones outside the band: a label
    // that lands on a neighbouring checkpoint is the same defect as a label on a label.
    if (placeOnly && !placeOnly.has(city.id) && city.id !== selectedId) continue;
    const r = radius(city);
    // Painted labels carry a 3px stroke halo, so the box the eye sees is wider than the glyphs.
    const w = labelOf(city).length * charWidth + 6;
    const slots: (LabelSlot & { box: { x: number; y: number; w: number; h: number } })[] = [
      // In an RTL run `text-anchor: start` grows leftwards, so the box has to mirror with it or
      // the model measures one side and the browser paints the other.
      {
        dx: r + 3,
        dy: -r - 4,
        anchor: 'start',
        box: { x: rtl ? city.x + r + 3 - w : city.x + r + 3, y: city.y - r - 4 - LABEL_H - 3, w, h: LABEL_H + 6 },
      },
      {
        dx: -r - 3,
        dy: -r - 4,
        anchor: 'end',
        box: { x: rtl ? city.x - r - 3 : city.x - r - 3 - w, y: city.y - r - 4 - LABEL_H - 3, w, h: LABEL_H + 6 },
      },
      {
        dx: r + 3,
        dy: r + 12,
        anchor: 'start',
        box: { x: rtl ? city.x + r + 3 - w : city.x + r + 3, y: city.y + r + 3, w, h: LABEL_H + 6 },
      },
      {
        dx: -r - 3,
        dy: r + 12,
        anchor: 'end',
        box: { x: rtl ? city.x - r - 3 : city.x - r - 3 - w, y: city.y + r + 3, w, h: LABEL_H + 6 },
      },
    ];
    // A name near the right edge runs off the map, so the slots that point inward come first.
    if (centerX !== undefined) {
      const wantsLeft = city.x > centerX;
      const inward = slots.filter((s) => (wantsLeft ? s.anchor === 'end' : s.anchor === 'start'));
      const outward = slots.filter((s) => (wantsLeft ? s.anchor === 'start' : s.anchor === 'end'));
      slots.length = 0;
      slots.push(...inward, ...outward);
    }
    const isSelected = city.id === selectedId;
    for (const slot of slots) {
      // A name that would run off the map edge is dropped rather than clipped in half.
      if (boundsX && (slot.box.x < boundsX.left || slot.box.x + slot.box.w > boundsX.right)) continue;
      if (boundsY && (slot.box.y < boundsY.top || slot.box.y + slot.box.h > boundsY.bottom)) continue;
      // The checkpoint the player picked is always named: an empty map is worse than a name
      // that sits close to a neighbour, and the selection is what the card underneath describes.
      if (!isSelected) {
        if (boxes.some((b) => overlaps(slot.box, b))) continue;
        if (nodes.some((n) => n.id !== city.id && overlaps(slot.box, n))) continue;
      }
      boxes.push(slot.box);
      placed.set(city.id, { dx: slot.dx, dy: slot.dy, anchor: slot.anchor });
      break;
    }
  }
  return placed;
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
  const [zoom, setZoom] = useState<'all' | 'north' | 'center' | 'south'>('all');
  const [internalCityId, setInternalCityId] = useState<string | null>(() => {
    const firstOpen = regions.find((r) => r.unlocked)?.cities[0];
    return firstOpen?.id ?? null;
  });

  const activeCityId = selectedCityId !== undefined ? selectedCityId : internalCityId;

  const focusedRegion = useMemo(
    () => (focus === 'world' ? null : regions.find((r) => r.id === focus) ?? null),
    [focus, regions],
  );

  const sliceBand = useMemo(() => {
    if (!focusedRegion || zoom === 'all') return null;
    const band = sliceBandY(focusedRegion.viewBox, zoom);
    if (!band) return null;
    const inside = focusedRegion.cities.filter(
      (city) => city.y >= band.top - 4 && city.y <= band.top + band.height + 4
    );
    const [regionX, , regionW] = focusedRegion.viewBox.split(/\s+/).map(Number);
    const width = regionW * 0.62;
    const meanX = inside.length
      ? inside.reduce((sum, city) => sum + city.x, 0) / inside.length
      : regionX + regionW / 2;
    const left = Math.min(Math.max(meanX - width / 2, regionX), regionX + regionW - width);
    return { top: band.top - 4, bottom: band.top + band.height + 4, left, width, height: band.height };
  }, [focusedRegion, zoom]);

  const viewBox = focusedRegion
    ? zoom === 'all' || !sliceBand
      ? focusedRegion.viewBox
      : `${sliceBand.left} ${sliceBand.top + 4} ${sliceBand.width} ${sliceBand.height}`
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
  const cityLabel = (city: CityCheckpointDef) =>
    isAr ? city.shortAr ?? city.nameAr : city.shortEn ?? city.nameEn;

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
      isAr ? LABEL_CHAR_W_AR : LABEL_CHAR_W,
      isAr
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
    const next = orderedCities[selectedIndex + delta];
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
            // Fifteen names on one continent collide into mush. The overview shows the stage
            // number on each checkpoint; a zoom level names only the checkpoints inside the band
            // it is showing, which is the whole point of zooming in.
            const labelSlot = labelSlots.get(city.id);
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
                <circle r={20} fill="transparent" />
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
                {labelSlot && (
                  <text
                    x={labelSlot.dx}
                    y={labelSlot.dy}
                    className="wm-city-label"
                    textAnchor={labelSlot.anchor}
                  >
                    {cityLabel(city)}
                  </text>
                )}
              </g>
            );
          })}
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
