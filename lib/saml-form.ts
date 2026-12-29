const maxFormBytes = 256 * 1024;

export async function readSamlForm(request: Request) {
  if (!request.body || Number(request.headers.get("content-length")) > maxFormBytes) {
    throw new Error("Invalid SAML request size");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxFormBytes) throw new Error("SAML request exceeds its size limit");
      chunks.push(value);
    }
  } catch (error) {
    // A client that keeps sending bytes should not delay the rejection response.
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }

  return new Response(Buffer.concat(chunks), { headers: request.headers }).formData();
}
