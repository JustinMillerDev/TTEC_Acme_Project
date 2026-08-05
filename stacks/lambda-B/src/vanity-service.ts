import {
  ConnectVanityGeneratorEvent,
  ConnectVanityGeneratorResult,
  VanityCandidate,
  VanityGeneratorFailurePayload,
  VanityGeneratorSuccessPayload
} from "./types";
import { normalizePhoneNumber } from "./phone";
import { generateVanityCandidates } from "./vanity-scoring";
import { persistVanityResults } from "./vanity-persistence";

interface NormalizedVanityInput {
  accountPhoneNumber: string;
  callerNumber?: string;
  requestId?: string;
  traceId?: string;
}

function normalizeVanityInput(event: ConnectVanityGeneratorEvent): NormalizedVanityInput {
  const accountPhoneNumber =
    event.accountPhoneNumber ??
    event.Details?.Parameters?.accountPhoneNumber ??
    event.Details?.ContactData?.Attributes?.accountPhoneNumber ??
    "";

  const callerNumber = event.callerNumber ?? event.Details?.ContactData?.CustomerEndpoint?.Address;
  const requestId = event.requestId ?? event.Details?.ContactData?.ContactId;
  const traceId =
    event.traceId ?? event.Details?.ContactData?.InitialContactId ?? event.Details?.ContactData?.ContactId;

  return {
    accountPhoneNumber: accountPhoneNumber.trim(),
    callerNumber,
    requestId,
    traceId
  };
}

function buildFailure(
  status: VanityGeneratorFailurePayload["status"],
  retryable: boolean,
  httpStatus: VanityGeneratorFailurePayload["httpStatus"],
  requestId?: string,
  traceId?: string
): VanityGeneratorFailurePayload {
  return {
    ok: "false",
    status,
    errorCode: status,
    retryable: retryable ? "true" : "false",
    persisted: "false",
    httpStatus,
    vanityOption1: "none",
    vanityOption2: "none",
    vanityOption3: "none",
    returnedOptionCount: "0",
    requestId,
    traceId
  };
}

function buildSuccess(
  accountPhoneNumber: string,
  candidates: VanityCandidate[],
  requestId?: string,
  traceId?: string
): VanityGeneratorSuccessPayload {
  const top5VanityNumbers = candidates.slice(0, 5).map((candidate) => candidate.vanityNumber);
  const top3VanityNumbers = top5VanityNumbers.slice(0, 3);

  return {
    ok: "true",
    status: "success",
    sourcePhoneNumber: accountPhoneNumber,
    accountPhoneNumber,
    vanityOption1: top3VanityNumbers[0] ?? "none",
    vanityOption2: top3VanityNumbers[1] ?? "none",
    vanityOption3: top3VanityNumbers[2] ?? "none",
    returnedOptionCount: String(top3VanityNumbers.length),
    persisted: "true",
    httpStatus: "200",
    requestId,
    traceId
  };
}

export async function generateVanityResult(
  event: ConnectVanityGeneratorEvent
): Promise<ConnectVanityGeneratorResult> {
  const normalized = normalizeVanityInput(event);
  const requestId = normalized.requestId;
  const traceId = normalized.traceId;

  console.log(
    JSON.stringify({
      level: "info",
      message: "connect_payload_received_lambda_b",
      requestId,
      traceId,
      payload: event
    })
  );

  const accountPhoneNumber = normalizePhoneNumber(normalized.accountPhoneNumber);

  console.log(
    JSON.stringify({
      level: "info",
      message: "normalized_input_lambda_b",
      requestId,
      traceId,
      accountPhoneNumber,
      hasCallerNumber: Boolean(normalized.callerNumber)
    })
  );

  const persistenceEvent: ConnectVanityGeneratorEvent = {
    ...event,
    accountPhoneNumber: normalized.accountPhoneNumber,
    callerNumber: normalized.callerNumber,
    requestId,
    traceId
  };

  if (!accountPhoneNumber) {
    const failure = buildFailure("invalid_input", false, "400", requestId, traceId);

    console.log(
      JSON.stringify({
        level: "warn",
        message: "vanity_result_lambda_b",
        requestId,
        traceId,
        status: failure.status,
        httpStatus: failure.httpStatus,
        candidateCount: 0
      })
    );

    return failure;
  }

  const candidates = generateVanityCandidates(accountPhoneNumber);

  if (candidates.length === 0) {
    const failure = buildFailure("no_candidates", false, "422", requestId, traceId);

    console.log(
      JSON.stringify({
        level: "info",
        message: "vanity_result_lambda_b",
        requestId,
        traceId,
        status: failure.status,
        httpStatus: failure.httpStatus,
        candidateCount: 0,
        accountPhoneNumber
      })
    );

    return failure;
  }

  try {
    await persistVanityResults(persistenceEvent, accountPhoneNumber, candidates);

    const success = buildSuccess(accountPhoneNumber, candidates, requestId, traceId);

    console.log(
      JSON.stringify({
        level: "info",
        message: "vanity_result_lambda_b",
        requestId,
        traceId,
        status: success.status,
        httpStatus: success.httpStatus,
        candidateCount: candidates.length,
        topReturned: success.returnedOptionCount,
        vanityOption1: success.vanityOption1,
        accountPhoneNumber
      })
    );

    return success;
  } catch (error) {
    const failure = buildFailure("persistence_error", true, "500", requestId, traceId);

    console.error(
      JSON.stringify({
        level: "error",
        message: "vanity_persistence_failed_lambda_b",
        requestId,
        traceId,
        status: failure.status,
        httpStatus: failure.httpStatus,
        candidateCount: candidates.length,
        accountPhoneNumber,
        error: error instanceof Error ? error.message : "unknown_error"
      })
    );

    return failure;
  }
}