import { useQuery } from "@tanstack/react-query";
import type { Timeline, Narration } from "@animatrix/shared";

// Both master writers produce little-endian 16-bit mono PCM. Slice samples without
// resampling or rewriting the approved master. New gaps contain digital silence.
export function spaceAudio(wav: ArrayBuffer, t: Timeline) {
  const view = new DataView(wav);
  const rate = view.getUint32(24, true);
  if (
    view.getUint16(20, true) !== 1 ||
    view.getUint16(22, true) !== 1 ||
    view.getUint16(34, true) !== 16 ||
    !rate
  )
    throw new Error("Expected a mono PCM master.");
  let data = 12;
  while (view.getUint32(data) !== 0x64617461) {
    const size = view.getUint32(data + 4, true);
    data += 8 + size + (size % 2);
  }
  data += 8;
  const header = new DataView(wav.slice(0, data));
  const bytes = (seconds: number) => 2 * Math.round(seconds * rate);
  const size = bytes(t.total);
  header.setUint32(4, data + size - 8, true);
  header.setUint32(data - 4, size, true);
  const pieces: BlobPart[] = [header];
  let cursor = 0;
  for (const line of t.lines) {
    const start = bytes(line.start);
    const length = bytes(line.duration);
    if (start > cursor) pieces.push(new Uint8Array(start - cursor));
    const offset = data + bytes(line.sourceStart);
    const available = Math.min(length, wav.byteLength - offset);
    pieces.push(new Uint8Array(wav, offset, available));
    cursor = start + available;
  }
  if (size > cursor) pieces.push(new Uint8Array(size - cursor));
  return new Blob(pieces, { type: "audio/wav" });
}

export function useTimingAudio(projectId: string, audio: Narration, t: Timeline) {
  const src =
    "/api/v1/workspaces/current/projects/" +
    projectId +
    "/voice/audio/narration.wav?v=" +
    audio.buildId;
  const changed =
    t.lines.some((l) => Math.abs(l.sourceStart - l.start) > 0.001) ||
    Math.abs(t.total - audio.duration) > 0.001;
  const master = useQuery({
    queryKey: ["timing-wav", src],
    enabled: changed,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch(src, { signal });
      if (!response.ok) throw new Error("Could not load the narration.");
      return response.arrayBuffer();
    },
  });
  // Rebuild only for changes to the cuts. Cue names and word nudges don't alter PCM.
  const spaced = useQuery({
    queryKey: ["timing-preview", src, t.total, t.lines.map((l) => l.start)],
    enabled: changed && !!master.data,
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
    queryFn: async ({ signal }) => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      signal.throwIfAborted();
      return spaceAudio(master.data!, t);
    },
  });
  const peaks = changed
    ? audio.peaks.map((_, i) => {
        const time = ((i + 0.5) * t.total) / audio.peaks.length;
        const l = t.lines.find((l) => l.start <= time && l.start + l.duration > time);
        return l
          ? (audio.peaks[
              Math.floor(((l.sourceStart + time - l.start) / audio.duration) * audio.peaks.length)
            ] ?? 0)
          : 0;
      })
    : audio.peaks;
  return {
    peaks,
    src: changed ? spaced.data : src,
    error: changed && (master.isError || spaced.isError),
    retry: master.isError ? master.refetch : spaced.refetch,
  };
}
