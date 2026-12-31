// Upload validation. Pure. A file's name can lie, so the extension,
// the declared MIME type and the first bytes all have to agree.

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export type UploadKind = "pdf" | "docx";

const KINDS: Record<UploadKind, { mime: string; signature: string }> = {
  pdf: { mime: "application/pdf", signature: "%PDF-" },
  // Any zip starts like this. That it holds a Word document is checked later,
  // when mammoth reads it.
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: "PK\x03\x04",
  },
};

/** The MIME type a stored file of this kind is recorded with. */
export const mimeTypeOf = (kind: UploadKind): string => KINDS[kind].mime;

const startsWith = (head: Uint8Array, signature: string) =>
  [...signature].every((char, index) => head[index] === char.charCodeAt(0));

export function validateUpload(f: {
  name: string;
  type: string;
  size: number;
  head: Uint8Array;
}):
  | { ok: true; kind: UploadKind }
  | { ok: false; code: "file_too_large" | "invalid_file_type" } {
  if (f.size > MAX_UPLOAD_BYTES) return { ok: false, code: "file_too_large" };

  const kind = /\.(pdf|docx)$/i.exec(f.name)?.[1]?.toLowerCase() as
    UploadKind | undefined;
  if (kind !== undefined) {
    const { mime, signature } = KINDS[kind];
    // Some browsers on Windows send no MIME type.
    if ((f.type === mime || f.type === "") && startsWith(f.head, signature)) {
      return { ok: true, kind };
    }
  }
  return { ok: false, code: "invalid_file_type" };
}
