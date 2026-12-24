import { getMenu } from "@/lib/commerce";
import { handle, requireUser } from "@/lib/http";

export const GET = handle(async (request, { id }) => getMenu({ user: await requireUser(request) }, id));
