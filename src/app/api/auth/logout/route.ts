import { NextResponse, type NextRequest } from "next/server";
import { clearSessionCookie } from "@/server/auth/session";
import { forbiddenOrigin, isSameOrigin } from "@/server/http";

/** POST /api/auth/logout (also usable from a plain <form method="post">) → redirect to / */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return forbiddenOrigin();
  await clearSessionCookie();
  return NextResponse.redirect(new URL("/", req.url), { status: 303 });
}
