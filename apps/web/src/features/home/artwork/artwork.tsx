import { useId, type ReactNode } from "react";
import type { ArtworkId, SceneTemplate } from "../types";

/*
 * Illustrations for frames. Artwork is theme-independent (it always sits on the graphite stage),
 * so it uses fixed colours: the videos' own "neon space lab" palette for clean frames, and
 * non-photo blue for roughs. These stand in for real renders until projects are connected.
 */

const PENCIL = "#8fd2e8";
const KEY = "#f66a6e";
const SKY_TOP = "#0b1230";
const SKY_BOTTOM = "#111b40";
const CYAN = "#22d3ee";
const MAGENTA = "#f472b6";
const AMBER = "#ffc861";
const STAR = "#cfe6ff";

const VIEW = "0 0 320 180";

function Stars() {
  const points: [number, number, number][] = [
    [22, 20, 0.9],
    [58, 44, 0.6],
    [96, 16, 0.8],
    [270, 24, 1],
    [300, 60, 0.6],
    [244, 150, 0.7],
    [40, 150, 0.7],
    [290, 128, 0.9],
    [18, 98, 0.6],
    [128, 160, 0.5],
    [206, 14, 0.6],
  ];
  return (
    <g fill={STAR}>
      {points.map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} />
      ))}
    </g>
  );
}

function Sky({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={SKY_TOP} />
          <stop offset="1" stopColor={SKY_BOTTOM} />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#${id}-sky)`} />
      <Stars />
    </>
  );
}

function TunnelArt() {
  const id = useId();
  return (
    <>
      <Sky id={id} />
      <defs>
        <radialGradient id={`${id}-planet`} cx="38%" cy="32%" r="75%">
          <stop offset="0" stopColor="#3e7bd6" />
          <stop offset=".55" stopColor="#1f4c9b" />
          <stop offset="1" stopColor="#0e2350" />
        </radialGradient>
        <radialGradient id={`${id}-core`}>
          <stop offset="0" stopColor="#ffd88a" />
          <stop offset=".6" stopColor="#f08a3c" />
          <stop offset="1" stopColor="#b8452e" />
        </radialGradient>
      </defs>
      <circle cx="160" cy="92" r="66" fill={`url(#${id}-planet)`} />
      <path
        d="M118 46c10 6 22 4 30 10s4 16 14 18 20-6 26 2"
        fill="none"
        stroke="#4fb38a"
        strokeWidth="7"
        strokeLinecap="round"
        opacity=".9"
      />
      <path
        d="M110 128c14-4 26 2 38-4"
        fill="none"
        stroke="#4fb38a"
        strokeWidth="6"
        strokeLinecap="round"
        opacity=".85"
      />
      <circle cx="160" cy="92" r="20" fill={`url(#${id}-core)`} />
      <line
        x1="160"
        y1="22"
        x2="160"
        y2="162"
        stroke={CYAN}
        strokeWidth="2.2"
        strokeDasharray="4 3"
      />
      <rect x="154" y="62" width="12" height="20" rx="6" fill={MAGENTA} />
      <rect x="156.5" y="66" width="7" height="5" rx="2.5" fill="#fde2f1" />
    </>
  );
}

function MiddleArt() {
  const id = useId();
  const sizes = [156, 108, 74, 50, 33, 21];
  return (
    <>
      <Sky id={id} />
      <defs>
        <radialGradient id={`${id}-dot`}>
          <stop offset="0" stopColor="#fff4cf" />
          <stop offset=".45" stopColor={AMBER} />
          <stop offset="1" stopColor={AMBER} stopOpacity="0" />
        </radialGradient>
      </defs>
      {sizes.map((s, i) => (
        <rect
          key={s}
          x={160 - s / 2}
          y={90 - s / 2}
          width={s}
          height={s}
          fill="none"
          stroke={CYAN}
          strokeWidth={1.6 - i * 0.15}
          opacity={1 - i * 0.12}
          transform={`rotate(${i * 4} 160 90)`}
        />
      ))}
      <circle cx="160" cy="90" r="10" fill={MAGENTA} opacity=".9" />
      <circle cx="160" cy="90" r="14" fill={`url(#${id}-dot)`} />
      <circle cx="160" cy="90" r="3" fill="#fff8e6" />
    </>
  );
}

function LightArt() {
  const id = useId();
  return (
    <>
      <Sky id={id} />
      <defs>
        <radialGradient id={`${id}-star`}>
          <stop offset="0" stopColor="#fff8e6" />
          <stop offset=".35" stopColor={AMBER} />
          <stop offset="1" stopColor={AMBER} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-beam`} x1="0" x2="1">
          <stop offset="0" stopColor={CYAN} stopOpacity=".2" />
          <stop offset=".5" stopColor={CYAN} />
          <stop offset="1" stopColor={CYAN} stopOpacity=".9" />
        </linearGradient>
      </defs>
      <circle cx="54" cy="90" r="34" fill={`url(#${id}-star)`} />
      <rect x="70" y="88.5" width="150" height="3" rx="1.5" fill={`url(#${id}-beam)`} />
      <circle cx="252" cy="90" r="34" fill="#0f1838" stroke={STAR} strokeWidth="2" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={252 + Math.sin(a) * 27}
            y1={90 - Math.cos(a) * 27}
            x2={252 + Math.sin(a) * (i % 3 === 0 ? 21 : 24)}
            y2={90 - Math.cos(a) * (i % 3 === 0 ? 21 : 24)}
            stroke={STAR}
            strokeWidth={i % 3 === 0 ? 2 : 1}
            opacity=".85"
          />
        );
      })}
      <line
        x1="252"
        y1="90"
        x2="252"
        y2="66"
        stroke={MAGENTA}
        strokeWidth="3"
        strokeLinecap="round"
      />
      <line x1="252" y1="90" x2="252" y2="74" stroke={STAR} strokeWidth="3" strokeLinecap="round" />
      <circle cx="252" cy="90" r="3" fill={STAR} />
    </>
  );
}

function PresentArt() {
  const id = useId();
  return (
    <>
      <Sky id={id} />
      <defs>
        <radialGradient id={`${id}-iris`}>
          <stop offset="0" stopColor="#7ee6f6" />
          <stop offset="1" stopColor="#0e7490" />
        </radialGradient>
      </defs>
      <path d="M188 90c18-26 74-26 92 0-18 26-74 26-92 0z" fill="#eef4ff" />
      <circle cx="234" cy="90" r="17" fill={`url(#${id}-iris)`} />
      <circle cx="234" cy="90" r="7" fill="#0b1230" />
      <circle cx="239" cy="85" r="3" fill="#fff" />
      <path
        d="M86 86L184 90M90 98L184 92"
        stroke={AMBER}
        strokeWidth="1.4"
        strokeDasharray="3 4"
        opacity=".9"
      />
      <circle cx="58" cy="70" r="15" fill={MAGENTA} opacity=".28" />
      <circle cx="78" cy="92" r="15" fill={MAGENTA} />
      <path
        d="M68 84c4-3 10-3 13 1"
        stroke="#fde2f1"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
    </>
  );
}

/** Draws its children twice, the second faint and offset: a hand-drawn pencil line. */
function Rough({ children }: { children: ReactNode }) {
  return (
    <g fill="none" stroke={PENCIL} strokeLinecap="round" strokeLinejoin="round">
      <g strokeWidth="1.4">{children}</g>
      <g strokeWidth="0.9" opacity=".38" transform="translate(1.1 -0.8)">
        {children}
      </g>
    </g>
  );
}

/** A storyboard frame nobody has drawn yet: thirds, a horizon and a mark where the idea goes. */
function DraftRough() {
  return (
    <Rough>
      <path d="M107 24v132M213 24v132M24 66h272M24 120h272" strokeDasharray="2 6" />
      <path d="M40 132c40-10 82-14 120-12s86 8 120 2" />
      <circle cx="160" cy="80" r="18" />
      <path d="M150 80h20M160 70v20" />
    </Rough>
  );
}

function SunRough() {
  return (
    <Rough>
      <circle cx="160" cy="90" r="36" />
      <circle cx="160" cy="90" r="12" strokeDasharray="3 3" />
      {Array.from({ length: 12 }, (_, i) => {
        const a = (i / 12) * Math.PI * 2;
        return (
          <line
            key={i}
            x1={160 + Math.cos(a) * 46}
            y1={90 + Math.sin(a) * 46}
            x2={160 + Math.cos(a) * 58}
            y2={90 + Math.sin(a) * 58}
          />
        );
      })}
      <path d="M214 40l22-10M236 30l-6 8" />
    </Rough>
  );
}

function MoonRough() {
  return (
    <Rough>
      <circle cx="126" cy="96" r="38" />
      <path d="M96 80c18 8 40 6 58-4M98 112c16 4 34 2 50-6" />
      <ellipse cx="160" cy="92" rx="104" ry="44" strokeDasharray="4 5" />
      <circle cx="250" cy="64" r="13" />
      <path d="M118 50c14-10 30-8 40 2M158 52l-2-8M158 52l-8-1" />
    </Rough>
  );
}

function ColdRough() {
  return (
    <Rough>
      <rect x="150" y="22" width="20" height="116" rx="10" />
      <circle cx="160" cy="146" r="17" />
      <line x1="160" y1="40" x2="160" y2="136" strokeDasharray="2 3" />
      {[40, 60, 80, 100, 120].map((y) => (
        <line key={y} x1="174" y1={y} x2="184" y2={y} />
      ))}
      <path d="M196 100l-10 0M196 100l-5-4M196 100l-5 4" />
      <path d="M84 60v40M64 80h40M70 66l28 28M98 66l-28 28" />
    </Rough>
  );
}

function AtomsRough() {
  return (
    <Rough>
      <circle cx="160" cy="90" r="7" />
      <circle cx="168" cy="86" r="6" />
      <circle cx="154" cy="96" r="6" />
      <ellipse cx="160" cy="90" rx="62" ry="20" />
      <ellipse cx="160" cy="90" rx="62" ry="20" transform="rotate(60 160 90)" />
      <ellipse cx="160" cy="90" rx="62" ry="20" transform="rotate(-60 160 90)" />
      <path d="M258 36l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
    </Rough>
  );
}

function ZoomRough() {
  return (
    <Rough>
      {[120, 84, 58, 40, 27].map((s, i) => (
        <rect
          key={s}
          x={160 - s / 2}
          y={90 - s / 2}
          width={s}
          height={s}
          transform={`rotate(${i * 5} 160 90)`}
        />
      ))}
      <circle cx="160" cy="90" r="3" />
    </Rough>
  );
}

function CounterRough() {
  return (
    <>
      <Rough>
        <path d="M110 120h100" />
        {[110, 135, 160, 185, 210].map((x) => (
          <line key={x} x1={x} y1="120" x2={x} y2="128" />
        ))}
        <path d="M200 52l18-12M218 40l-8 1M218 40l-2 8" />
      </Rough>
      <text
        x="160"
        y="104"
        textAnchor="middle"
        fontSize="56"
        fontWeight="600"
        fill="none"
        stroke={PENCIL}
        strokeWidth="1.3"
        fontFamily="Instrument Sans Variable, sans-serif"
      >
        38
      </text>
    </>
  );
}

function GlobeRough() {
  return (
    <>
      <Rough>
        <circle cx="160" cy="92" r="50" />
        <ellipse cx="160" cy="92" rx="22" ry="50" />
        <path d="M110 92h100M118 66h84M118 118h84" />
      </Rough>
      <path
        d="M186 64c0-9 14-9 14 0 0 7-7 14-7 14s-7-7-7-14z"
        fill="none"
        stroke={KEY}
        strokeWidth="1.4"
      />
    </>
  );
}

function WalkRough() {
  return (
    <Rough>
      <circle cx="160" cy="44" r="11" />
      <path d="M160 56l-3 44M157 70l-16 18M157 70l18 12M157 100l-14 32M157 100l20 30" />
      <path d="M90 134h150M110 62h20M104 76h22M112 90h14" strokeDasharray="3 4" />
    </Rough>
  );
}

function CompareRough() {
  return (
    <Rough>
      <rect x="104" y="96" width="40" height="44" />
      <rect x="176" y="40" width="40" height="100" />
      <path d="M90 140h140M152 40h16M160 40v56M152 96h16" />
    </Rough>
  );
}

function DiagramRough() {
  return (
    <>
      <Rough>
        <circle cx="96" cy="90" r="22" />
        <circle cx="224" cy="54" r="18" />
        <circle cx="224" cy="128" r="18" />
        <path d="M120 82l80-22M200 60l-7-5M200 60l-6 6M120 98l82 26M202 124l-8 2M202 124l-4-7" />
      </Rough>
      <rect x="92" y="86" width="8" height="8" transform="rotate(45 96 90)" fill={KEY} />
    </>
  );
}

const ART: Record<ArtworkId, () => ReactNode> = {
  tunnel: TunnelArt,
  middle: MiddleArt,
  light: LightArt,
  present: PresentArt,
  sun: SunRough,
  moon: MoonRough,
  cold: ColdRough,
  atoms: AtomsRough,
  draft: DraftRough,
};

const TEMPLATE_ART: Record<SceneTemplate["id"], () => ReactNode> = {
  zoom: ZoomRough,
  counter: CounterRough,
  globe: GlobeRough,
  walk: WalkRough,
  compare: CompareRough,
  diagram: DiagramRough,
};

export function ArtworkSvg({ artwork, label }: { artwork: ArtworkId; label?: string }) {
  const Art = ART[artwork];
  return (
    <svg
      viewBox={VIEW}
      className="block h-full w-full"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <Art />
    </svg>
  );
}

export function TemplateSvg({ template }: { template: SceneTemplate["id"] }) {
  const Art = TEMPLATE_ART[template];
  return (
    <svg viewBox={VIEW} className="block h-full w-full" aria-hidden>
      <Art />
    </svg>
  );
}
