import {
  AccountLookupApiResponse,
  AccountLookupFailurePayload,
  AccountLookupSuccessPayload,
  ConnectAccountLookupEvent,
  ConnectAccountLookupResult
} from "./types";

const API_BASE_URL = process.env.API_BASE_URL ?? "https://d3ot99cmewuv1b.cloudfront.net";
const API_TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS ?? "2500");

function isValidAccountNumber(value: string): boolean {
  return /^\d{3}$/.test(value);
}

function buildFailure(
  status: AccountLookupFailurePayload["status"],
  message: string,
  retryable: boolean,
  httpStatus: AccountLookupFailurePayload["httpStatus"],
  requestId?: string,
  traceId?: string
): AccountLookupFailurePayload {
  return {
    ok: false,
    status,
    message,
    retryable,
    httpStatus,
    requestId,
    traceId
  };
}

function buildSuccess(
  data: AccountLookupApiResponse,
  requestId?: string,
  traceId?: string
): AccountLookupSuccessPayload {
  return {
    ok: true,
    status: "success",
    firstName: data.firstName,
    balance: String(data.balance),
    accountPhoneNumber: data.phoneNumber,
    httpStatus: 200,
    requestId,
    traceId
  };
}

async function fetchAccountLookup(accountNumber: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT_MS);

  try {
    const url = new URL("/accountLookup", API_BASE_URL);
    url.searchParams.set("accountNumber", accountNumber);

    return await fetch(url.toString(), {
      method: "GET",
      signal: controller.signal,
      headers: {
        accept: "application/json"
      }
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function handler(
  event: ConnectAccountLookupEvent
): Promise<ConnectAccountLookupResult> {
  const requestId = event.requestId;
  const traceId = event.traceId;
  const accountNumber = event.accountNumber?.trim() ?? "";

  if (!isValidAccountNumber(accountNumber)) {
    return buildFailure(
      "invalid_input",
      "I'm sorry, the number you provided was invalid. The IVR will hang up now.",
      false,
      400,
      requestId,
      traceId
    );
  }

  try {
    const response = await fetchAccountLookup(accountNumber);

    if (response.status === 404) {
      return buildFailure(
        "not_found",
        "I'm sorry, we could not find an account with that number. Please check the number and try again.",
        false,
        404,
        requestId,
        traceId
      );
    }

    if (!response.ok) {
      return buildFailure(
        "upstream_error",
        "We're sorry, we could not complete your request right now.",
        true,
        502,
        requestId,
        traceId
      );
    }

    const payload = (await response.json()) as AccountLookupApiResponse;

    return buildSuccess(payload, requestId, traceId);
  } catch {
    return buildFailure(
      "upstream_error",
      "We're sorry, we could not complete your request right now.",
      true,
      504,
      requestId,
      traceId
    );
  }
}
