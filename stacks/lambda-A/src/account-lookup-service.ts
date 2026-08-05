import {
  AccountLookupApiResponse,
  AccountLookupFailurePayload,
  AccountLookupSuccessPayload,
  ConnectAccountLookupEvent,
  ConnectAccountLookupResult
} from "./types";
import { fetchAccountLookup, mapAccountLookupResponse } from "./account-lookup-client";

interface NormalizedLookupInput {
  accountNumber: string;
  requestId?: string;
  traceId?: string;
}

function maskAccountNumber(value: string): string {
  if (value.length <= 1) {
    return "*";
  }

  return `${"*".repeat(value.length - 1)}${value.slice(-1)}`;
}

function isValidAccountNumber(value: string): boolean {
  return /^\d{3}$/.test(value);
}

function normalizeLookupInput(event: ConnectAccountLookupEvent): NormalizedLookupInput {
  const accountNumber =
    event.accountNumber ??
    event.Details?.Parameters?.accountNumber ??
    event.Details?.ContactData?.Attributes?.accountNumber ??
    "";

  const requestId = event.requestId ?? event.Details?.ContactData?.ContactId;
  const traceId =
    event.traceId ?? event.Details?.ContactData?.InitialContactId ?? event.Details?.ContactData?.ContactId;

  return {
    accountNumber: accountNumber.trim(),
    requestId,
    traceId
  };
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
  const mapped = mapAccountLookupResponse(data);

  return {
    ok: true,
    status: "success",
    firstName: mapped.firstName,
    balance: mapped.balance,
    accountPhoneNumber: mapped.accountPhoneNumber,
    httpStatus: 200,
    requestId,
    traceId
  };
}

export async function lookupAccount(
  event: ConnectAccountLookupEvent
): Promise<ConnectAccountLookupResult> {
  const normalized = normalizeLookupInput(event);
  const requestId = normalized.requestId;
  const traceId = normalized.traceId;
  const accountNumber = normalized.accountNumber;

  console.log(
    JSON.stringify({
      level: "info",
      message: "lambda_a_invoked",
      requestId,
      traceId,
      accountNumberMasked: maskAccountNumber(accountNumber)
    })
  );

  if (!isValidAccountNumber(accountNumber)) {
    console.warn(
      JSON.stringify({
        level: "warn",
        message: "invalid_account_number",
        requestId,
        traceId,
        accountNumberMasked: maskAccountNumber(accountNumber)
      })
    );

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

    console.log(
      JSON.stringify({
        level: "info",
        message: "account_lookup_response",
        requestId,
        traceId,
        upstreamStatus: response.status
      })
    );

    if (response.status === 404) {
      console.warn(
        JSON.stringify({
          level: "warn",
          message: "account_not_found",
          requestId,
          traceId,
          accountNumberMasked: maskAccountNumber(accountNumber)
        })
      );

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
      console.error(
        JSON.stringify({
          level: "error",
          message: "upstream_non_ok_response",
          requestId,
          traceId,
          upstreamStatus: response.status
        })
      );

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

    console.log(
      JSON.stringify({
        level: "info",
        message: "account_lookup_success",
        requestId,
        traceId,
        hasFirstName: Boolean(payload.firstName),
        hasBalance: payload.balance !== undefined && payload.balance !== null
      })
    );

    return buildSuccess(payload, requestId, traceId);
  } catch {
    console.error(
      JSON.stringify({
        level: "error",
        message: "account_lookup_exception",
        requestId,
        traceId
      })
    );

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