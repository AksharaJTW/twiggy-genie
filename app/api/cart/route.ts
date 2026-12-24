import { z } from "zod";
import { setCartItem, viewCart } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

const body = z.object({
  dish_id: z.string(), quantity: z.number().int().min(0).max(50), replace_cart: z.boolean().default(false),
});

export const GET = handle(async (request) => viewCart({ user: await requireUser(request) }));

export const POST = handle(async (request) => {
  const user = await requireUser(request);
  const { dish_id, quantity, replace_cart } = body.parse(await request.json());
  return setCartItem({ user }, dish_id, quantity, replace_cart);
});
