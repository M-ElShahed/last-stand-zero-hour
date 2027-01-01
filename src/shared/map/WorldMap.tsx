import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Lock, MapPin, Play, Skull, Star } from 'lucide-react';
import { CAMPAIGN_MAP, MAP_IMAGE, MAP_SIZE } from './worldData';
import { canLaunchStage } from '../../game/stageAccess';
import type { WorldMapProps } from './types';
import { LABEL_FONT, labelFor, labelPoint, labelWidth, neighbourOf, nodeRadius, routePath, tapRadiusFor } from './mapMath';
import './world-map.css';

const ROUTE = routePath(CAMPAIGN_MAP);

export const WorldMap: React.FC<WorldMapProps> = ({
  cityStatuses,
  cityStars,
  highestStage,
  selectedCityId,
  isAr,
  onSelectCity,
  onLaunchCity,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [svgBox, setSvgBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSvgBox({ w: r.width, h: r.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const city = CAMPAIGN_MAP.find((c) => c.id === selectedCityId) ?? CAMPAIGN_MAP[0];
  const index = CAMPAIGN_MAP.indexOf(city);

  // On a short phone the map is taller than its window, so it follows the selected city.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !svgBox.h) return;
    stage.scrollTo({ top: (city.y / MAP_SIZE.h) * svgBox.h - stage.clientHeight / 2 });
  }, [city, svgBox.h]);

  const tapRadius = tapRadiusFor(svgBox.w, svgBox.h, MAP_SIZE.w, MAP_SIZE.h);
  const open = CAMPAIGN_MAP.filter((c) => canLaunchStage(c.stageNumber, highestStage));
  const status = cityStatuses[city.id];
  const stars = cityStars[city.id] ?? 0;
  const launchBlocked = !canLaunchStage(city.stageNumber, highestStage);
  const step = (delta: number) => {
    const next = neighbourOf(CAMPAIGN_MAP, city.id, delta);
    if (next) onSelectCity(next);
  };

  return (
    <div className="wm-root" dir={isAr ? 'rtl' : 'ltr'}>
      <div className="wm-stage" ref={stageRef}>
        <svg
          ref={svgRef}
          className="wm-svg"
          viewBox={`0 0 ${MAP_SIZE.w} ${MAP_SIZE.h}`}
          role="img"
          aria-label={isAr ? 'خريطة تحرير أفريقيا' : 'Africa liberation map'}
        >
          <image href={MAP_IMAGE} width={MAP_SIZE.w} height={MAP_SIZE.h} />

          <path d={ROUTE} className="wm-route-bed" />
          <path d={ROUTE} className="wm-route" />
          <path d={routePath(open)} className="wm-route-open" />

          {CAMPAIGN_MAP.map((c) => {
            const r = nodeRadius(c);
            return (
              <g
                key={c.id}
                className={`wm-node wm-node--${cityStatuses[c.id]} ${c.isBoss ? 'wm-node--boss' : ''}`}
                transform={`translate(${c.x}, ${c.y})`}
                onClick={() => onSelectCity(c)}
              >
                <circle r={tapRadius} fill="transparent" />
                {cityStatuses[c.id] === 'active' && <circle r={r + 4} className="wm-pulse" />}
                {c === city && <circle r={r + 4.5} className="wm-ring" />}
                <circle r={r} className="wm-dot" />
                <text className="wm-node-num" textAnchor="middle" dy="0.35em">
                  {c.stageNumber}
                </text>
              </g>
            );
          })}

          {/* Names come after every checkpoint, so that a later dot never covers an earlier name. */}
          {CAMPAIGN_MAP.map((c) => {
            const name = labelFor(c, isAr);
            const at = labelPoint(c, labelWidth(name, isAr));
            return (
              <text
                key={c.id}
                x={at.x}
                y={at.y}
                dy="0.35em"
                textAnchor="middle"
                className={`wm-city-label ${cityStatuses[c.id] === 'locked' ? 'locked' : ''}`}
                fontSize={LABEL_FONT}
              >
                {name}
              </text>
            );
          })}
        </svg>
      </div>

      <div className="wm-card">
        <div className="wm-card-main">
          <div className="wm-card-title-row">
            {city.isBoss ? (
              <Skull size={15} className="wm-icon-boss" />
            ) : status === 'liberated' ? (
              <CheckCircle2 size={15} className="wm-icon-ok" />
            ) : status === 'active' ? (
              <MapPin size={15} className="wm-icon-active" />
            ) : (
              <Lock size={14} className="wm-icon-lock" />
            )}
            <span className="wm-card-title">
              {city.stageNumber}. {isAr ? city.nameAr : city.nameEn}
            </span>
          </div>
          <div className="wm-card-sub">{isAr ? city.taglineAr : city.taglineEn}</div>
          {stars > 0 && (
            <div className="wm-card-stars" aria-label={`${stars} / 5`}>
              {[1, 2, 3, 4, 5].map((n) => (
                <Star key={n} size={11} fill={n <= stars ? '#eab308' : 'none'} stroke={n <= stars ? '#eab308' : '#475569'} />
              ))}
            </div>
          )}
        </div>

        <div className="wm-nav">
          <button
            type="button"
            className="wm-nav-btn"
            disabled={index <= 0}
            onClick={() => step(-1)}
            aria-label={isAr ? 'المدينة السابقة' : 'Previous city'}
          >
            {isAr ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
          <button
            type="button"
            className="wm-nav-btn"
            disabled={index >= CAMPAIGN_MAP.length - 1}
            onClick={() => step(1)}
            aria-label={isAr ? 'المدينة التالية' : 'Next city'}
          >
            {isAr ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
          </button>
        </div>

        <button
          type="button"
          className={`wm-cta ${launchBlocked ? 'disabled' : ''}`}
          disabled={launchBlocked}
          onClick={() => onLaunchCity(city)}
        >
          {launchBlocked ? <Lock size={14} /> : <Play size={14} />}
          <span>
            {launchBlocked
              ? isAr ? 'مقفول' : 'Locked'
              : status === 'liberated'
                ? isAr ? 'إعادة' : 'Replay'
                : isAr ? 'تحرير' : 'Deploy'}
          </span>
        </button>
      </div>
    </div>
  );
};
