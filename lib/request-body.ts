export async function boundedBody(request: Request, limit: number) {
  if (Number(request.headers.get("content-length")) > limit) throw new RangeError();
  let size = 0;
  const stream = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      size += chunk.byteLength;
      if (size > limit) return controller.error(new RangeError());
      controller.enqueue(chunk);
    },
  }));
  return new Response(stream, { headers: { "content-type": request.headers.get("content-type") ?? "" } });
}
