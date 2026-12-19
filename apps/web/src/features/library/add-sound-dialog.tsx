import { addSoundQuerySchema, LICENCES, type LicenceId } from "@animatrix/shared";
import { useId, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Segmented } from "@/components/ui/segmented";
import { useAddSound } from "./library-api";

const field =
  "h-10 w-full min-w-0 rounded-control border border-rule-strong bg-panel-2 px-3 text-14 text-text placeholder:text-text-3 pointer-coarse:h-11";
/** Licences the Sound step accepts, own synthesis first. */
const ALLOWED = (Object.keys(LICENCES) as LicenceId[]).filter((l) => LICENCES[l].allowed);

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-13 font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-13 text-red">{error}</p>
      ) : hint ? (
        <p className="text-12 text-text-2">{hint}</p>
      ) : null}
    </div>
  );
}

/** Adds a music track or an effect to the library, with a licence the Sound step can use. */
export function AddSoundDialog({ onClose }: { onClose: () => void }) {
  const add = useAddSound();
  const [file, setFile] = useState<File | null>(null);
  const [role, setRole] = useState<"music" | "sfx">("music");
  const [title, setTitle] = useState("");
  const [creator, setCreator] = useState("");
  const [page, setPage] = useState("");
  const [licence, setLicence] = useState<LicenceId>("pixabay");
  const [attribution, setAttribution] = useState("");
  const [checked, setChecked] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const id = { file: useId(), title: useId(), creator: useId(), page: useId(), licence: useId(), attribution: useId(), checked: useId() }; // prettier-ignore
  const own = licence === "own";
  const needsCredit = LICENCES[licence].attribution;

  const submit = () => {
    const query = {
      role,
      title,
      creator,
      page: own ? "" : page,
      licence,
      attribution: needsCredit ? attribution : "",
      ...(checked && !own ? { checked: "1" as const } : {}),
    };
    const parsed = addSoundQuerySchema.safeParse(query);
    const next: Record<string, string> = {};
    if (!file) next.file = "Choose the sound file.";
    for (const issue of parsed.error?.issues ?? []) next[String(issue.path[0])] ??= issue.message;
    setErrors(next);
    if (Object.keys(next).length || !file) return;
    add.mutate(
      { ...query, file },
      {
        onSuccess: () => {
          toast.success(`${title} is in the library`, {
            description: "The next Sound run measures it before placing it.",
          });
          onClose();
        },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="top-1/2 max-h-[90dvh] -translate-y-1/2 overflow-y-auto p-5 sm:p-6">
        <DialogTitle className="type-heading">Add a sound</DialogTitle>
        <DialogDescription className="mt-1 text-14 text-text-2">
          Music or an effect the sound designer may use. Its licence must allow a monetised video.
        </DialogDescription>
        <form
          className="mt-5 grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field
            id={id.file}
            label="File"
            error={errors.file}
            hint="MP3, WAV, FLAC or anything FFmpeg reads, up to 200 MB."
          >
            <input
              id={id.file}
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                setFile(f);
                if (f && !title) setTitle(f.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "));
              }}
              className="text-13 file:mr-3 file:h-9 file:rounded-control file:border file:border-rule-strong file:bg-transparent file:px-3 file:text-13 file:text-text"
            />
          </Field>
          <Segmented
            label="Kind of sound"
            value={role}
            onValueChange={setRole}
            options={[
              { value: "music", label: "Music" },
              { value: "sfx", label: "Sound effect" },
            ]}
            className="w-full max-w-72"
          />
          <Field id={id.title} label="Title" error={errors.title}>
            <input
              id={id.title}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={field}
            />
          </Field>
          <Field id={id.licence} label="Licence" error={errors.licence}>
            <select
              id={id.licence}
              value={licence}
              onChange={(e) => setLicence(e.target.value as LicenceId)}
              className={field}
            >
              {ALLOWED.map((l) => (
                <option key={l} value={l}>
                  {LICENCES[l].label}
                </option>
              ))}
            </select>
          </Field>
          {!own && (
            <>
              <Field id={id.creator} label="Creator" error={errors.creator}>
                <input
                  id={id.creator}
                  value={creator}
                  onChange={(e) => setCreator(e.target.value)}
                  className={field}
                />
              </Field>
              <Field
                id={id.page}
                label="Page it came from"
                error={errors.page}
                hint="The licence is checked against this page."
              >
                <input
                  id={id.page}
                  type="url"
                  inputMode="url"
                  placeholder="https://pixabay.com/music/…"
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                  className={field}
                />
              </Field>
            </>
          )}
          {needsCredit && (
            <Field
              id={id.attribution}
              label="Credit line"
              error={
                errors.licence === LICENCES[licence].label + " needs the credit line it asks for."
                  ? errors.licence
                  : undefined
              }
              hint="Exactly as the licence asks; it goes in the video description."
            >
              <input
                id={id.attribution}
                value={attribution}
                onChange={(e) => setAttribution(e.target.value)}
                className={field}
              />
            </Field>
          )}
          {!own && (
            <div className="grid gap-1">
              <label htmlFor={id.checked} className="flex items-start gap-2 text-14">
                <input
                  id={id.checked}
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => setChecked(e.target.checked)}
                  className="mt-1 size-4 accent-(--blue)"
                />
                The page isn’t Content ID registered or AI-generated
              </label>
              {errors.checked && <p className="text-13 text-red">{errors.checked}</p>}
            </div>
          )}
          {add.error && (
            <p role="alert" className="text-13 text-red">
              {add.error.message}
            </p>
          )}
          <div className="mt-1 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="ghost" className="h-11 px-3">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" variant="primary" className="h-11 px-4" loading={add.isPending}>
              Add to the library
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
