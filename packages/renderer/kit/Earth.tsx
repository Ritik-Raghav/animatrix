import React, {useMemo} from 'react';
import {geoGraticule10, geoOrthographic, geoPath} from 'd3-geo';
import {feature} from 'topojson-client';
import land50 from 'world-atlas/land-50m.json';
import countries50 from 'world-atlas/countries-50m.json';
import {C, EARTH} from './theme';

// ------------------------------------------------------------------ cross-section

/** Earth cut in half, drawn to scale (crust slightly exaggerated). */
export const EarthSection: React.FC<{
  cx: number;
  cy: number;
  r: number;
  id: string;
  tunnel?: number | null; // tunnel angle in degrees (90 = vertical); null = none
  dim?: number; // 0..1, how much to mute the interior (for diagrams)
  halo?: boolean;
}> = ({cx, cy, r, id, tunnel = 90, dim = 0, halo = true}) => {
  const rc = (EARTH.crustDraw) * r;
  const rCmb = (EARTH.cmb / EARTH.R) * r;
  const rIcb = (EARTH.icb / EARTH.R) * r;
  const t = tunnel === null ? null : (tunnel * Math.PI) / 180;
  const tx = t === null ? 0 : Math.cos(t) * r;
  const ty = t === null ? 0 : -Math.sin(t) * r;
  return (
    <g opacity={1}>
      <defs>
        <radialGradient id={`${id}-halo`}>
          <stop offset="0.85" stopColor={C.cyan} stopOpacity="0.22" />
          <stop offset="1" stopColor={C.cyan} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}-mantle`}>
          <stop offset={rCmb / rc} stopColor={C.mantleDeep} />
          <stop offset="1" stopColor={C.mantleTop} />
        </radialGradient>
        <radialGradient id={`${id}-outer`}>
          <stop offset={rIcb / rCmb} stopColor={C.outerCore} />
          <stop offset="1" stopColor="#E88A2E" />
        </radialGradient>
        <radialGradient id={`${id}-inner`}>
          <stop offset="0" stopColor="#FFFBEE" />
          <stop offset="0.6" stopColor={C.innerCore} />
          <stop offset="1" stopColor="#FFD27A" />
        </radialGradient>
        <radialGradient id={`${id}-coreglow`}>
          <stop offset="0" stopColor={C.amberHot} stopOpacity="0.55" />
          <stop offset="1" stopColor={C.amber} stopOpacity="0" />
        </radialGradient>
      </defs>
      {halo && <circle cx={cx} cy={cy} r={r * 1.18} fill={`url(#${id}-halo)`} />}
      <circle cx={cx} cy={cy} r={r} fill={C.crust} />
      <circle cx={cx} cy={cy} r={rc} fill={`url(#${id}-mantle)`} />
      {/* slow mantle "flow" texture */}
      {[0.66, 0.74, 0.82, 0.9].map((f, i) => (
        <circle key={i} cx={cx} cy={cy} r={rCmb + (rc - rCmb) * (f - 0.6) * 2.5} fill="none" stroke="#000" strokeOpacity={0.12}
          strokeWidth={1.5} strokeDasharray={`${8 + i * 6} ${14 + i * 4}`} />
      ))}
      <circle cx={cx} cy={cy} r={rCmb * 1.35} fill={`url(#${id}-coreglow)`} />
      <circle cx={cx} cy={cy} r={rCmb} fill={`url(#${id}-outer)`} />
      <circle cx={cx} cy={cy} r={rIcb} fill={`url(#${id}-inner)`} />
      {/* boundaries */}
      <g fill="none" stroke="#000" strokeOpacity={0.25} strokeWidth={2}>
        <circle cx={cx} cy={cy} r={rc} />
        <circle cx={cx} cy={cy} r={rCmb} />
        <circle cx={cx} cy={cy} r={rIcb} />
      </g>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.cyanSoft} strokeWidth={2.5} opacity={0.9} />
      {dim > 0 && <circle cx={cx} cy={cy} r={r} fill={C.bg0} opacity={dim} />}
      {t !== null && (
        <g>
          <line x1={cx - tx} y1={cy - ty} x2={cx + tx} y2={cy + ty} stroke={C.bg0} strokeWidth={16} />
          <line x1={cx - tx} y1={cy - ty} x2={cx + tx} y2={cy + ty} stroke={C.cyan} strokeWidth={16} opacity={0.12} />
          {[-1, 1].map((s) => {
            const ox = Math.sin(t) * 8 * s;
            const oy = Math.cos(t) * 8 * s;
            return <line key={s} x1={cx - tx + ox} y1={cy - ty + oy} x2={cx + tx + ox} y2={cy + ty + oy} stroke={C.cyan} strokeWidth={2.5} />;
          })}
        </g>
      )}
    </g>
  );
};

// ------------------------------------------------------------------ globe

const LAND = feature(land50 as never, (land50 as never as {objects: {land: never}}).objects.land) as unknown as GeoJSON.FeatureCollection;
const GRAT = geoGraticule10();
const COUNTRIES = feature(countries50 as never, (countries50 as never as {objects: {countries: never}}).objects.countries) as unknown as GeoJSON.FeatureCollection;
const country = (id: string) => COUNTRIES.features.find((f) => String(f.id) === id);

export type LonLat = [number, number];

/**
 * Orthographic globe. The far hemisphere is drawn faintly "through" the planet (mirrored),
 * so a straight tunnel to the antipode can be shown as a line through the centre.
 */
export const Globe: React.FC<{
  cx: number;
  cy: number;
  r: number;
  center: LonLat; // lon/lat facing the viewer
  id: string;
  showBack?: boolean | number; // true/number = opacity of the far-side land outline
  backHighlight?: string[]; // ISO numeric country ids to light up on the far side (x-ray)
  backHighlightOpacity?: number;
  frontHighlight?: {id: string; opacity: number; color?: string}[];
  overlap?: number; // 0..1: amber where far-side land lies under near-side land
  landGlow?: number; // 0..1 extra brightness on the near-side land
  halo?: boolean;
}> = ({cx, cy, r, center, id, showBack = true, backHighlight = [], backHighlightOpacity = 1, frontHighlight = [], overlap = 0, landGlow = 0, halo = true}) => {
  const {front, back} = useMemo(() => {
    const f = geoOrthographic().scale(r).translate([cx, cy]).rotate([-center[0], -center[1]]).clipAngle(90);
    const b = geoOrthographic().scale(r).translate([cx, cy]).rotate([-(center[0] + 180), center[1]]).clipAngle(90).reflectX(true);
    return {front: f, back: b};
  }, [cx, cy, r, center]);
  const pf = geoPath(front);
  const pb = geoPath(back);
  const frontLand = pf(LAND) ?? '';
  const backLand = showBack || overlap > 0 ? pb(LAND) ?? '' : '';
  const backOp = typeof showBack === 'number' ? showBack : showBack ? 0.4 : 0;
  return (
    <g>
      <defs>
        <radialGradient id={`${id}-sea`} cx="0.38" cy="0.32" r="0.8">
          <stop offset="0" stopColor="#1A4C86" />
          <stop offset="1" stopColor="#081C3A" />
        </radialGradient>
        <radialGradient id={`${id}-halo`}>
          <stop offset="0.86" stopColor={C.cyan} stopOpacity="0.28" />
          <stop offset="1" stopColor={C.cyan} stopOpacity="0" />
        </radialGradient>
        {overlap > 0 && (
          <mask id={`${id}-landmask`} maskUnits="userSpaceOnUse" x={cx - r - 4} y={cy - r - 4} width={2 * r + 8} height={2 * r + 8}>
            <path d={frontLand} fill="#fff" />
          </mask>
        )}
      </defs>
      {halo && <circle cx={cx} cy={cy} r={r * 1.16} fill={`url(#${id}-halo)`} />}
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}-sea)`} data-obstacle="globe" data-obstacle-kind="circle" />
      {backOp > 0 && <path d={backLand} fill="none" stroke={C.cyan} strokeOpacity={backOp} strokeWidth={1.2} strokeDasharray="3 4" />}
      <path d={pf(GRAT) ?? ''} fill="none" stroke={C.cyanSoft} strokeOpacity={0.12} strokeWidth={1} />
      <path d={frontLand} fill="#2A6AAE" stroke={C.cyanSoft} strokeWidth={1.4} strokeOpacity={0.9} />
      {landGlow > 0 && <path d={frontLand} fill={C.cyan} opacity={0.22 * landGlow} />}
      {frontHighlight.map((h) => {
        const ft = country(h.id);
        return ft && h.opacity > 0 ? (
          <path key={h.id} d={pf(ft) ?? ''} fill={h.color ?? C.cyan} fillOpacity={0.45 * h.opacity} stroke={h.color ?? C.cyanSoft} strokeWidth={2} strokeOpacity={h.opacity} />
        ) : null;
      })}
      {/* Antipodal land: the far-side land seen through the globe, rotated 180° about the centre, lands
          exactly on the near-side points whose antipode is land. Intersect with near-side land → amber. */}
      {overlap > 0 && (
        <g mask={`url(#${id}-landmask)`}>
          <path d={backLand} transform={`rotate(180 ${cx} ${cy})`} fill={C.amber} opacity={0.9 * overlap} />
        </g>
      )}
      {backHighlight.map((cid) => {
        const ft = country(cid);
        return ft ? (
          <path key={cid} d={pb(ft) ?? ''} fill={C.amber} fillOpacity={0.28 * backHighlightOpacity} stroke={C.amber} strokeWidth={2}
            strokeOpacity={backHighlightOpacity} strokeDasharray="5 3" />
        ) : null;
      })}
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.cyanSoft} strokeWidth={2.5} />
    </g>
  );
};

/** Centre of a country (for labels), projected on the far side of a globe. */
export const backCentroid = (cx: number, cy: number, r: number, center: LonLat, cid: string): [number, number] | null => {
  const ft = country(cid);
  if (!ft) return null;
  const b = geoOrthographic().scale(r).translate([cx, cy]).rotate([-(center[0] + 180), center[1]]).clipAngle(90).reflectX(true);
  const c = geoPath(b).centroid(ft);
  return Number.isFinite(c[0]) ? (c as [number, number]) : null;
};

/** Project a lon/lat onto a Globe (front or mirrored back). Returns [x, y, isFront]. */
export const projectOnGlobe = (cx: number, cy: number, r: number, center: LonLat, p: LonLat): [number, number, boolean] => {
  const f = geoOrthographic().scale(r).translate([cx, cy]).rotate([-center[0], -center[1]]).clipAngle(180);
  const lam = ((p[0] - center[0]) * Math.PI) / 180;
  const phi = (p[1] * Math.PI) / 180;
  const phi0 = (center[1] * Math.PI) / 180;
  const cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
  const [x, y] = f(p) ?? [cx, cy];
  return [x, y, cosc >= 0];
};
