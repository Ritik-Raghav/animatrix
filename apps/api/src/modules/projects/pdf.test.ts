import { expect, it } from "vitest";
import { extractPdf } from "./pdf";

function pdf(text: string) {
  const stream = text ? "BT /F1 12 Tf 50 100 Td (" + text + ") Tj ET" : "";
  return Buffer.from(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 300 300] >> endobj
3 0 obj << /Type /Page /Parent 2 0 R >> endobj
4 0 obj << /Type /Page /Parent 2 0 R /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >> endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
6 0 obj << /Length ${stream.length} >> stream
${stream}
endstream
endobj
trailer << /Root 1 0 R /Size 7 >>
%%EOF`);
}
it("F09-T03: keeps blank pages in the citation numbering", async () => {
  expect(await extractPdf(pdf("Page two"))).toEqual(["", "Page two"]);
});
it("F09-T03: explains when a PDF needs OCR", async () => {
  await expect(extractPdf(pdf(""))).rejects.toMatchObject({
    detail: expect.stringContaining("No text"),
  });
});
