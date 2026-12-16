import type { Pitch } from "@animatrix/shared";

/** The pitch's reveal and the topic queue's notes: ending, why it holds, fact notes. */
export function PitchNotes({ pitch }: { pitch: Pitch }) {
  const notes = [
    ["Reveal", pitch.reveal],
    ["Ending", pitch.ending],
    ["Why it holds viewers", pitch.why],
    ["Fact notes", pitch.factNotes],
  ].filter((n): n is [string, string] => Boolean(n[1]?.trim()));
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {notes.map(([label, text]) => (
        <div key={label}>
          <dt className="type-label text-text-2">{label}</dt>
          <dd className="mt-1 max-w-[64ch] text-14">{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The journey's stops, and the device that shows the viewer's progress along them. */
export function PitchJourney({ pitch }: { pitch: Pitch }) {
  return (
    <div>
      <h4 className="type-label text-text-2">Journey</h4>
      <ol className="mt-1.5 grid list-decimal gap-1 pl-5 text-14 marker:text-text-2">
        {pitch.journey.map((stop) => (
          <li key={stop}>{stop}</li>
        ))}
      </ol>
      {pitch.progress && <p className="mt-2 text-13 text-text-2">On screen: {pitch.progress}</p>}
    </div>
  );
}
