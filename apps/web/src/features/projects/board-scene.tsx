import {
  activeBoard,
  studioProfile,
  shotTiming,
  brightPalette,
  studioPalette,
  type Board,
  type StyleFrames,
} from "@animatrix/shared";
import { cn } from "@/lib/cn";

type Look = StyleFrames["look"];
function inks(book: StyleFrames, look: Look) {
  const c = book.colours;
  if (look === "flat") {
    const flat = { ...brightPalette };
    for (const key of Object.keys(flat) as (keyof typeof flat)[]) {
      if (c[key] !== studioPalette[key]) flat[key] = c[key];
    }
    return flat;
  }
  return look !== "print"
    ? c
    : { ...c, background: c.text, text: c.background, shadow: c.secondary, secondary: c.shadow };
}

function Drawing({ book, index, look }: { book: StyleFrames; index: number; look: Look }) {
  const colours = inks(book, look),
    model = book.models[index]!;
  return (
    <g strokeLinejoin="round" strokeLinecap="round" data-model={model.name}>
      {look === "flat" && (
        <g transform="translate(2 4)" fill={colours.shadow} opacity={0.55}>
          {model.layers.map((part, i) => !part.stroke && <path key={i} d={part.d} />)}
        </g>
      )}
      {model.layers.map((part, i) => (
        <path
          key={i}
          d={part.d}
          fill={part.stroke ? "none" : colours[part.colour]}
          stroke={part.stroke ? colours[part.colour] : look === "print" ? colours.text : "none"}
          strokeWidth={part.stroke || 0.8}
        />
      ))}
    </g>
  );
}

export function ModelProof({
  book,
  index,
  look,
  scale,
}: {
  book: StyleFrames;
  index: number;
  look: Look;
  scale: string;
}) {
  const size = scale === "15%" ? 90 : 600;
  return (
    <svg
      role="img"
      aria-label={book.models[index]!.name + " in " + look + " at " + scale}
      width={size}
      height={size}
      viewBox="-10 -10 220 220"
      className={scale === "Fit" ? "h-auto w-full" : "shrink-0"}
    >
      <rect x={-10} y={-10} width={220} height={220} fill={inks(book, look).background} />
      <Drawing {...{ book, index, look }} />
    </svg>
  );
}

// The frame strip, main still and timed player all use this composition.
export function BoardScene({
  book,
  vertical,
  total,
  time,
  thumbnail = false,
  transition = false,
}: {
  book: StyleFrames;
  vertical: boolean;
  total: number;
  time: number;
  thumbnail?: boolean;
  transition?: boolean;
}) {
  const [wide, short] = studioProfile.animatic;
  const width = vertical ? short : wide,
    height = vertical ? wide : short;
  const i = activeBoard(book.boards, time),
    current = book.boards[i]!,
    previous = book.boards[i - 1];
  const { frame, duration, progress, iris } = shotTiming(
    current.start,
    book.boards[i + 1]?.start ?? total,
    time,
  );
  const resolve = (board: Board) =>
    book.look === "mixed" ? (board.treatment ?? "neon") : book.look;
  const switching = transition && previous && resolve(previous) !== resolve(current) && iris < 1;
  function paint(shot: Board, p: number) {
    const look = resolve(shot);
    const colours = inks(book, look);
    const zoom =
      1 + studioProfile.push * (shot.motion === "push" ? p : shot.motion === "pull" ? 1 - p : 0);
    const pan = shot.motion === "left" ? -p * 55 : shot.motion === "right" ? p * 55 : 0;
    const origin = height * studioProfile.originY;
    const counter = look === "neon" && /^[-+≈~]?[0-9]/.test(shot.label);
    const fontSize = Math.min(
      vertical ? 42 : 48,
      (width * 0.82) / Math.max(1, shot.label.length * 0.66),
    );
    return (
      <g data-treatment={look}>
        <rect width={width} height={height} fill={colours.background} />
        <g
          transform={`translate(${width / 2 + pan} ${origin}) scale(${zoom}) translate(${-width / 2} ${-origin})`}
        >
          {shot.objects.map((o, n) => (
            <g
              key={n}
              transform={`translate(${(width * o.x) / 100} ${(height * o.y) / 100}) rotate(${o.angle}) scale(${(o.size * short) / 20000}) translate(-100 -100)`}
            >
              <Drawing book={book} index={o.model} look={look} />
            </g>
          ))}
        </g>
        {shot.label && (
          <g>
            <rect
              x={width * 0.5 - (shot.label.length * 0.32 + 1) * fontSize}
              y={height * 0.9 - fontSize}
              width={(shot.label.length * 0.64 + 2) * fontSize}
              height={fontSize * 1.45}
              fill={colours.background}
            />
            <text
              x={width * 0.5}
              y={height * 0.9}
              fontFamily={counter ? "JetBrains Mono" : "Red Hat Display"}
              fontWeight={counter ? 700 : 900}
              fontSize={fontSize}
              textAnchor="middle"
              fill={colours.text}
            >
              {shot.label}
            </text>
          </g>
        )}
      </g>
    );
  }
  return (
    <svg
      role="img"
      aria-label={current.title}
      data-board={i}
      data-frame={frame}
      data-duration={duration}
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className={cn("block h-auto w-full", !thumbnail && vertical && "mx-auto max-w-[30.375vh]")}
    >
      {switching && previous && paint(previous, 1)}
      <g
        style={
          switching
            ? { clipPath: `circle(${iris * studioProfile.irisRadius}% at 50% 50%)` }
            : undefined
        }
      >
        {paint(current, progress)}
      </g>
    </svg>
  );
}
