import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Lock, MapPin, Play, Skull, Star, CheckCircle2, Globe } from 'lucide-react';
import { DEFAULT_WORLD_REGIONS, WORLD_VIEWBOX } from './worldData';
import type { CityCheckpointDef, CityStatus, WorldMapProps, WorldRegionId } from './types';
import './world-map.css';

function buildRoutePath(cities: CityCheckpointDef[]): string {
  if (cities.length < 2) return '';
  const ordered = [...cities].sort((a, b) => a.order - b.order);
  return ordered.map((c, idx) => `${idx === 0 ? 'M' : 'L'}${c.x},${c.y}`).join(' ');
}

/** Split a region viewBox into thirds so a phone can zoom without pinch gestures. */
function sliceViewBox(viewBox: string, part: 'all' | 'north' | 'center' | 'south'): string {
  if (part === 'all') return viewBox;
  const [x, y, w, h] = viewBox.split(/\s+/).map(Number);
  if (![x, y, w, h].every((n) => Number.isFinite(n))) return viewBox;
  const height = h * 0.46;
  const top = part === 'north' ? y : part === 'center' ? y + h * 0.27 : y + h * 0.54;
  return `${x} ${top} ${w} ${height}`;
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

  const viewBox = focusedRegion
    ? sliceViewBox(focusedRegion.viewBox, zoom)
    : WORLD_VIEWBOX;

  const allCities = useMemo(() => regions.flatMap((r) => r.cities), [regions]);

  const resolveStatus = (city: CityCheckpointDef): CityStatus => {
    const explicit = cityStatuses[city.id];
    if (explicit) return explicit;
    const region = regions.find((r) => r.id === city.regionId);
    if (!region?.unlocked) return 'locked';
    return city.order === 1 ? 'active' : 'locked';
  };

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
            const r = city.isBoss ? 10 : focus === 'world' ? 5.4 : 8.4;
            // Fifteen names on one continent collide into mush. The overview shows the stage
            // number on each checkpoint; the name appears once a zoom level spreads them out.
            const showLabel = focus === city.regionId && zoom !== 'all';
            const labelAbove = city.order % 2 === 0;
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
                {showLabel && (
                  <text
                    y={labelAbove ? -r - 5 : r + 12}
                    className="wm-city-label"
                    textAnchor="middle"
                  >
                    {isAr ? city.nameAr : city.nameEn}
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
                ? selectedStageNumber > highestStage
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
