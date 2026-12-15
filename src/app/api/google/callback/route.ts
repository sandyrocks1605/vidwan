import { NextResponse, type NextRequest } from "next/server";
import { resolveStaff } from "@/lib/auth-server";
import { exchangeCode, googleConfig, saveGoogleTokens } from "@/lib/google";

export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const origin = requestUrl.origin;
  const cookieValue = request.cookies.get("vidwan_google_oauth")?.value ?? "";
  const [expectedState, rawReturn] = cookieValue.split("|");
  const returnTo =
    rawReturn && (rawReturn.startsWith("/teacher/") || rawReturn.startsWith("/admin/"))
      ? rawReturn
      : "/teacher/meetings";

  const finish = (query: string) => {
    const response = NextResponse.redirect(new URL(`${returnTo}?google=${query}`, origin));
    response.cookies.set("vidwan_google_oauth", "", { path: "/", maxAge: 0 });
    return response;
  };

  const oauthError = requestUrl.searchParams.get("error");
  const code = requestUrl.searchParams.get("code");
  const state = requestUrl.searchParams.get("state");

  if (oauthError || !code || !state || !expectedState || state !== expectedState) {
    return finish(oauthError === "access_denied" ? "denied" : "failed");
  }

  const staff = await resolveStaff(request);
  if (staff.error) return finish("unauthorized");

  try {
    const config = googleConfig(origin);
    if (!config.configured) return finish("not_configured");

    const tokens = await exchangeCode(config, code);
    await saveGoogleTokens(staff.user.id, tokens);
    return finish("connected");
  } catch (error) {
    console.error("Google OAuth callback failed:", error instanceof Error ? error.message : error);
    return finish("failed");
  }
}
