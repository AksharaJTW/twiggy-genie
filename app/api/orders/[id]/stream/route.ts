import { trackOrder } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

export const maxDuration = 60;

/** Server-sent events: pushes each status change. The browser reconnects by itself. */
export const GET = handle(async (request, { id }) => {
  const user = await requireUser(request);
  let order = await trackOrder({ user }, id);
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = () => controller.enqueue(encoder.encode(`data: ${JSON.stringify(order)}\n\n`));
      const started = Date.now();
      try {
        send();
        let last = order.status;
        while (!request.signal.aborted && Date.now() - started < 50_000 && !["DELIVERED", "CANCELLED"].includes(last)) {
          await new Promise((resolve) => setTimeout(resolve, 3000));
          order = await trackOrder({ user }, id);
          if (order.status !== last) { last = order.status; send(); }
        }
        controller.close();
      } catch {
        // The client went away; nothing left to send.
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
});
