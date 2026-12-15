import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { resolveStaff } from "@/lib/auth-server";
import { buildAuthUrl, googleConfig } from "@/lib/google";

export async function GET(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;

  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;
  const returnParam = requestUrl.searchParams.get("return") ?? "";
  const returnTo =
    returnParam.startsWith("/teacher/") || returnParam.startsWith("/admin/")
      ? returnParam
      : "/teacher/meetings";

  const config = googleConfig(origin);
  if (!config.configured) {
    return NextResponse.redirect(new URL(`${returnTo}?google=not_configured`, origin));
  }

  const state = crypto.randomBytes(24).toString("hex");
  const response = NextResponse.redirect(buildAuthUrl(config, state));

  response.cookies.set("vidwan_google_oauth", `${state}|${returnTo}`, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });

  return response;
}
