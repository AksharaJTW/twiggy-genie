import { cancelOrder, trackOrder } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

export const GET = handle(async (request, { id }) => trackOrder({ user: await requireUser(request) }, id));
export const DELETE = handle(async (request, { id }) => cancelOrder({ user: await requireUser(request) }, id));
