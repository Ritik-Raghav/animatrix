import { execFile } from "node:child_process";
import { pdfPagesSchema } from "@animatrix/shared";
import { HttpError } from "../../errors";

export async function extractPdf(bytes: unknown) {
  if (!Buffer.isBuffer(bytes) || bytes.subarray(0, 5).toString() !== "%PDF-")
    throw HttpError.validation([], "Choose a valid PDF.");
  const output = await new Promise<string>((resolve, reject) => {
    const child = execFile(
      "pdftotext",
      ["-enc", "UTF-8", "-f", "1", "-l", "101", "-", "-"],
      { timeout: 10000, maxBuffer: 200000 },
      (err, text) => {
        if (err)
          reject(
            err.code === "ENOENT"
              ? HttpError.unavailable("Install poppler-utils on the API host to read PDFs.")
              : HttpError.validation([], "Can't read this PDF. Try a smaller, unlocked file."),
          );
        else resolve(text);
      },
    );
    child.stdin?.on("error", () => {}).end(bytes);
  });
  const pages = output
    .replace(/\f$/, "")
    .split("\f")
    .map((p) => p.replace(/\s+/g, " ").trim());
  if (!pages.some(Boolean))
    throw HttpError.validation([], "No text found. Run OCR on scanned pages first.");
  const result = pdfPagesSchema.safeParse(pages);
  if (!result.success)
    throw HttpError.validation([], "Choose an excerpt under 100 pages and 30,000 characters.");
  return result.data;
}
