export type ExtractionResult = {
  text: string;
  pageCount: number;
  method: "pdf-text" | "ocr" | "text";
  warnings: string[];
};

export const MAX_FILE_BYTES = 12 * 1024 * 1024;

const PDF_MIME = "application/pdf";
const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/heic"];

export function validateUpload(file: { type: string; size: number }) {
  const allowed = [PDF_MIME, ...IMAGE_MIMES, "text/plain"];
  if (!allowed.includes(file.type)) {
    return "Upload a PDF, an image (PNG, JPEG, WebP) or a plain-text file.";
  }
  if (file.size > MAX_FILE_BYTES) {
    return "Files must be 12 MB or smaller.";
  }
  return null;
}

/**
 * Extracts text from a PDF using PDF.js. Scanned PDFs have no text layer,
 * so the caller falls back to OCR on a rendered page.
 */
export async function extractPdf(buffer: ArrayBuffer) {
  const warnings: string[] = [];
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const document = await loadingTask.promise;
  const pageCount = document.numPages;
  const parts: string[] = [];

  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const line = content.items
      .map((item) => ("str" in item ? item.str : ""))
      .join(" ");
    parts.push(line);
  }

  const text = parts
    .join("\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (text.length < 40) {
    warnings.push(
      "This PDF appears to be scanned. Upload a page image to run handwriting OCR.",
    );
  }

  return { text, pageCount, warnings };
}

/**
 * OCR for images of handwritten notes. Tesseract.js loads its language data
 * on first use and runs entirely in the browser when called client-side.
 */
export async function extractImageOcr(file: File) {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng");
  try {
    const { data } = await worker.recognize(file);
    return {
      text: data.text.trim(),
      confidence: data.confidence,
    };
  } finally {
    await worker.terminate();
  }
}

export function normalizeText(text: string) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
