import { z } from "zod";
import { listOrders, placeOrder } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

const body = z.object({ confirmation_id: z.string(), confirm_high_value: z.boolean().default(false) });

export const GET = handle(async (request) => listOrders({ user: await requireUser(request) }));

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { confirmation_id, confirm_high_value } = body.parse(await request.json());
  return placeOrder({ user }, confirmation_id, confirm_high_value);
});
