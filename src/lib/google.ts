import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/server";

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
];

export const GOOGLE_TIMEZONE = "Asia/Kolkata";

export function googleConfig(origin: string) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() || `${origin}/api/google/callback`;

  const missing: string[] = [];
  if (!clientId) missing.push("GOOGLE_CLIENT_ID");
  if (!clientSecret) missing.push("GOOGLE_CLIENT_SECRET");

  return {
    clientId,
    clientSecret,
    redirectUri,
    configured: missing.length === 0,
    missing,
    scopes: GOOGLE_SCOPES,
  };
}

export class GoogleError extends Error {
  code: string;
  status: number;
  constructor(message: string, code = "GOOGLE_ERROR", status = 502) {
    super(message);
    this.name = "GoogleError";
    this.code = code;
    this.status = status;
  }
}

function encryptionKey() {
  const material =
    process.env.VIDWAN_TOKEN_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";
  if (!material) {
    throw new GoogleError("Token encryption is not configured on the server.", "NO_ENCRYPTION_KEY", 500);
  }
  return crypto.createHash("sha256").update(material).digest();
}

export function encryptToken(value: string) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64url"), tag.toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptToken(value: string) {
  try {
    const [ivRaw, tagRaw, dataRaw] = value.split(".");
    if (!ivRaw || !tagRaw || !dataRaw) throw new Error("bad token");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      Buffer.from(ivRaw, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagRaw, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataRaw, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    throw new GoogleError(
      "Your saved Google connection could not be read. Please reconnect Google.",
      "GOOGLE_RECONNECT",
      409
    );
  }
}

export function buildAuthUrl(config: ReturnType<typeof googleConfig>, state: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", config.scopes.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return url.toString();
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

export async function exchangeCode(config: ReturnType<typeof googleConfig>, code: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => ({}))) as TokenResponse;

  if (!response.ok || !payload.access_token) {
    throw new GoogleError(
      payload.error_description || "Google did not complete the connection.",
      "OAUTH_EXCHANGE_FAILED",
      502
    );
  }

  let googleEmail: string | null = null;
  try {
    const userInfoResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${payload.access_token}` },
      cache: "no-store",
    });
    if (userInfoResponse.ok) {
      const info = (await userInfoResponse.json()) as { email?: string };
      googleEmail = info.email ?? null;
    }
  } catch {
    googleEmail = null;
  }

  return {
    accessToken: payload.access_token,
    refreshToken: payload.refresh_token ?? null,
    expiresAt: new Date(Date.now() + (payload.expires_in ?? 3600) * 1000).toISOString(),
    scope: payload.scope ?? GOOGLE_SCOPES.join(" "),
    googleEmail,
  };
}

export async function saveGoogleTokens(
  userId: string,
  data: {
    accessToken: string;
    refreshToken: string | null;
    expiresAt: string;
    scope: string;
    googleEmail: string | null;
  },
  existingRefreshToken?: string | null
) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new GoogleError("Server configuration is incomplete.", "NO_SERVICE_ROLE", 500);

  const refresh = data.refreshToken || existingRefreshToken || null;
  const { error } = await admin.from("google_tokens").upsert(
    {
      user_id: userId,
      google_email: data.googleEmail,
      access_token: encryptToken(data.accessToken),
      refresh_token: refresh ? encryptToken(refresh) : null,
      token_expiry: data.expiresAt,
      scope: data.scope,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) {
    console.error("Google token save failed:", error.message);
    throw new GoogleError("The Google connection could not be saved.", "TOKEN_SAVE_FAILED", 500);
  }
}

type StoredTokenRow = {
  user_id: string;
  google_email: string | null;
  access_token: string;
  refresh_token: string | null;
  token_expiry: string | null;
  scope: string | null;
};

export async function getGoogleConnectionStatus(userId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) return { connected: false, googleEmail: null as string | null };
  const { data } = await admin
    .from("google_tokens")
    .select("user_id, google_email")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    connected: Boolean(data),
    googleEmail: (data as { google_email?: string | null } | null)?.google_email ?? null,
  };
}

export async function getValidAccessToken(userId: string) {
  const admin = getSupabaseAdmin();
  if (!admin) throw new GoogleError("Server configuration is incomplete.", "NO_SERVICE_ROLE", 500);

  const { data, error } = await admin
    .from("google_tokens")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw new GoogleError("The Google connection could not be read.", "TOKEN_READ_FAILED", 500);

  const row = data as StoredTokenRow | null;
  if (!row) {
    throw new GoogleError(
      "Connect your Google account first to create Google Meet links.",
      "GOOGLE_NOT_CONNECTED",
      409
    );
  }

  const expiry = row.token_expiry ? new Date(row.token_expiry).getTime() : 0;
  if (expiry > Date.now() + 60_000) {
    return decryptToken(row.access_token);
  }

  const refreshToken = row.refresh_token ? decryptToken(row.refresh_token) : null;
  if (!refreshToken) {
    throw new GoogleError(
      "Your Google connection has expired. Please reconnect Google.",
      "GOOGLE_RECONNECT",
      409
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new GoogleError("Google configuration is incomplete on the server.", "GOOGLE_NOT_CONFIGURED", 503);
  }

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => ({}))) as TokenResponse;
  if (!response.ok || !payload.access_token) {
    throw new GoogleError(
      "Your Google connection has expired. Please reconnect Google.",
      "GOOGLE_RECONNECT",
      409
    );
  }

  await saveGoogleTokens(
    userId,
    {
      accessToken: payload.access_token,
      refreshToken: payload.refresh_token ?? null,
      expiresAt: new Date(Date.now() + (payload.expires_in ?? 3600) * 1000).toISOString(),
      scope: payload.scope ?? row.scope ?? GOOGLE_SCOPES.join(" "),
      googleEmail: row.google_email,
    },
    refreshToken
  );

  return payload.access_token;
}

function isoWithOffset(date: string, time: string) {
  return `${date}T${time.slice(0, 5)}:00+05:30`;
}

export function meetingWindow(date: string, startTime: string, durationMinutes: number) {
  const start = new Date(isoWithOffset(date, startTime));
  if (Number.isNaN(start.getTime())) {
    throw new GoogleError("Please provide a valid date and start time.", "BAD_TIME", 400);
  }
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  const [hours, minutes] = startTime.split(":").map(Number);
  const totalMinutes = (hours * 60 + (minutes || 0) + durationMinutes) % (24 * 60);
  const endTime = `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}:00`;
  return {
    startIso: isoWithOffset(date, startTime),
    endIso: end.toISOString(),
    endTime,
  };
}

async function calendarFetch(accessToken: string, url: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
    cache: "no-store",
  });

  if (response.status === 401) {
    throw new GoogleError(
      "Google rejected the saved connection. Please reconnect Google.",
      "GOOGLE_RECONNECT",
      409
    );
  }

  const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;

  if (!response.ok) {
    const message =
      (payload.error as { message?: string } | undefined)?.message ||
      "Google Calendar could not complete this request.";
    throw new GoogleError(message, "GOOGLE_CALENDAR_ERROR", response.status === 403 ? 403 : 502);
  }

  return payload;
}

type MeetEventInput = {
  title: string;
  description: string;
  date: string;
  startTime: string;
  durationMinutes: number;
};

function eventBody(input: MeetEventInput) {
  const { startIso, endIso } = meetingWindow(input.date, input.startTime, input.durationMinutes);
  return {
    summary: input.title,
    description: input.description,
    start: { dateTime: startIso, timeZone: GOOGLE_TIMEZONE },
    end: { dateTime: endIso, timeZone: GOOGLE_TIMEZONE },
  };
}

export async function createMeetEvent(accessToken: string, input: MeetEventInput) {
  const body = {
    ...eventBody(input),
    conferenceData: {
      createRequest: {
        requestId: crypto.randomUUID(),
        conferenceSolutionKey: { type: "hangoutMeet" },
      },
    },
    reminders: { useDefault: true },
  };

  const payload = await calendarFetch(
    accessToken,
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none",
    { method: "POST", body: JSON.stringify(body) }
  );

  const conference = payload.conferenceData as
    | { entryPoints?: Array<{ entryPointType?: string; uri?: string }> }
    | undefined;
  const meetLink =
    (typeof payload.hangoutLink === "string" && payload.hangoutLink) ||
    conference?.entryPoints?.find((entry) => entry.entryPointType === "video")?.uri ||
    null;

  if (!meetLink) {
    throw new GoogleError(
      "Google created the calendar event but did not return a Meet link. Check that Google Meet is enabled for this Google account.",
      "NO_MEET_LINK",
      502
    );
  }

  return {
    eventId: String(payload.id ?? ""),
    meetLink,
    calendarLink: typeof payload.htmlLink === "string" ? payload.htmlLink : null,
  };
}

export async function updateMeetEvent(accessToken: string, eventId: string, input: MeetEventInput) {
  const payload = await calendarFetch(
    accessToken,
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=none`,
    { method: "PATCH", body: JSON.stringify(eventBody(input)) }
  );

  return {
    eventId: String(payload.id ?? eventId),
    meetLink: typeof payload.hangoutLink === "string" ? payload.hangoutLink : null,
    calendarLink: typeof payload.htmlLink === "string" ? payload.htmlLink : null,
  };
}

export async function deleteMeetEvent(accessToken: string, eventId: string) {
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}?sendUpdates=none`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    }
  );

  if (response.status === 401) {
    throw new GoogleError(
      "Google rejected the saved connection. Please reconnect Google.",
      "GOOGLE_RECONNECT",
      409
    );
  }
  // 404 / 410: the event is already gone in Google Calendar; that is fine.
  if (!response.ok && response.status !== 404 && response.status !== 410) {
    const payload = (await response.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new GoogleError(
      payload.error?.message || "Google Calendar could not cancel this event.",
      "GOOGLE_CALENDAR_ERROR",
      502
    );
  }
}
