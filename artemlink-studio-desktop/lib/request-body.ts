export type BoundedFormDataResult = {
  formData: FormData | null;
  tooLarge: boolean;
};

/**
 * Reads multipart input with a hard byte ceiling before asking undici to parse it.
 * This prevents a chunked request without Content-Length from bypassing the cap.
 */
export async function readBoundedFormData(request: Request, maxBytes: number): Promise<BoundedFormDataResult> {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) return { formData: null, tooLarge: true };

  if (!request.body) return { formData: null, tooLarge: false };

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { formData: null, tooLarge: true };
      }
      chunks.push(Buffer.from(value));
    }

    const headers = new Headers(request.headers);
    headers.delete('content-length');
    headers.delete('transfer-encoding');
    const replay = new Request(request.url, {
      method: request.method,
      headers,
      body: Buffer.concat(chunks, total)
    });
    return { formData: await replay.formData(), tooLarge: false };
  } catch {
    return { formData: null, tooLarge: false };
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}

export type BoundedJsonResult = {
  data: unknown | null;
  tooLarge: boolean;
};

export async function readBoundedJson(request: Request, maxBytes: number): Promise<BoundedJsonResult> {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > maxBytes) return { data: null, tooLarge: true };
  if (!request.body) return { data: null, tooLarge: false };

  const reader = request.body.getReader();
  const chunks: Buffer[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { data: null, tooLarge: true };
      }
      chunks.push(Buffer.from(value));
    }
    try {
      return { data: JSON.parse(Buffer.concat(chunks, total).toString('utf8')), tooLarge: false };
    } catch {
      return { data: null, tooLarge: false };
    }
  } catch {
    return { data: null, tooLarge: false };
  } finally {
    try { reader.releaseLock(); } catch {}
  }
}
