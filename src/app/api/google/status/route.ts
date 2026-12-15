import { NextResponse } from "next/server";
import { resolveStaff } from "@/lib/auth-server";
import { getGoogleConnectionStatus, googleConfig } from "@/lib/google";

export async function GET(request: Request) {
  const staff = await resolveStaff(request);
  if (staff.error) return staff.error;

  const origin = new URL(request.url).origin;
  const config = googleConfig(origin);
  const connection = await getGoogleConnectionStatus(staff.user.id);

  return NextResponse.json({
    configured: config.configured,
    missing: config.missing,
    redirectUri: config.redirectUri,
    connected: connection.connected,
    googleEmail: connection.googleEmail,
  });
}
