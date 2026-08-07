import { afterEach, describe, expect, it, vi } from "vitest";

const sendMock = vi.hoisted(() => vi.fn());

vi.mock("@aws-sdk/client-dynamodb", () => ({
  DynamoDBClient: vi.fn(() => ({}))
}));

vi.mock("@aws-sdk/lib-dynamodb", () => ({
  DynamoDBDocumentClient: {
    from: vi.fn(() => ({ send: sendMock }))
  },
  PutCommand: vi.fn((input) => input)
}));

import { handler } from "../src/handler";
import { generateVanityCandidates } from "../src/vanity-scoring";

type HandlerResult = Awaited<ReturnType<typeof handler>>;
type SuccessResult = Extract<HandlerResult, { ok: "true" }>;

function assertSuccessResult(result: HandlerResult): asserts result is SuccessResult {
  expect(result.ok).toBe("true");
  expect(result.status).toBe("success");
}

afterEach(() => {
  sendMock.mockReset();
  vi.restoreAllMocks();
});

describe("Lambda B handler", () => {
  it("accepts Connect ContactFlowEvent payload shape", async () => {
    sendMock.mockResolvedValue({});

    const result = await handler({
      Name: "ContactFlowEvent",
      Details: {
        ContactData: {
          ContactId: "contact-1",
          InitialContactId: "initial-1",
          CustomerEndpoint: {
            Address: "+14103008495"
          },
          Attributes: {
            accountPhoneNumber: "+18007877678"
          }
        },
        Parameters: {}
      }
    });

    assertSuccessResult(result);
    expect(result.sourcePhoneNumber).toBe("8007877678");
    expect(result.accountPhoneNumber).toBe("8007877678");
    expect(result.returnedOptionCount).toBe("3");
    expect(result.vanityOption1).not.toBe("none");
    expect(result.vanityOption2).not.toBe("none");
    expect(result.vanityOption3).not.toBe("none");
    expect(result.vanityOption1Speak).not.toBe("none");
    expect(result.vanityOption2Speak).not.toBe("none");
    expect(result.vanityOption3Speak).not.toBe("none");
    expect(result.persisted).toBe("true");
    expect(result.httpStatus).toBe("200");
    expect(result.requestId).toBe("contact-1");
    expect(result.traceId).toBe("initial-1");
    expect(result.vanityOption1Speak).toContain(",");
  });

  it("rejects invalid phone input", async () => {
    const result = await handler({
      accountPhoneNumber: "55512",
      requestId: "req-1",
      traceId: "trace-1"
    });

    expect(result).toEqual({
      ok: "false",
      status: "invalid_input",
      errorCode: "invalid_input",
      retryable: "false",
      persisted: "false",
      httpStatus: "400",
      vanityOption1: "none",
      vanityOption2: "none",
      vanityOption3: "none",
      vanityOption1Speak: "none",
      vanityOption2Speak: "none",
      vanityOption3Speak: "none",
      returnedOptionCount: "0",
      requestId: "req-1",
      traceId: "trace-1"
    });
  });

  it("ranks longer finance-friendly matches first", () => {
    const candidates = generateVanityCandidates("8007877678");

    expect(candidates.length).toBeGreaterThanOrEqual(5);
    expect(candidates[0].candidateClass).not.toBe("fallback");
    expect(candidates[0].qualityTier).toBe("high");
  });

  it("returns fallback-based success for low-quality numbers", async () => {
    const result = await handler({
      accountPhoneNumber: "8001111111",
      requestId: "req-2",
      traceId: "trace-2"
    });

    assertSuccessResult(result);
    expect(Number(result.returnedOptionCount)).toBeGreaterThanOrEqual(1);
    expect(result.vanityOption1).not.toBe("none");
    expect(result.vanityOption1Speak).not.toBe("none");
    expect(result.requestId).toBe("req-2");
    expect(result.traceId).toBe("trace-2");
  });

  it("persists the top candidates and returns the top 3", async () => {
    sendMock.mockResolvedValue({});

    const result = await handler({
      accountPhoneNumber: "8007877678",
      callerNumber: "+1 (404) 555-1212",
      requestId: "req-3",
      traceId: "trace-3"
    });

    assertSuccessResult(result);
    expect(result.sourcePhoneNumber).toBe("8007877678");
    expect(result.accountPhoneNumber).toBe("8007877678");
    expect(result.returnedOptionCount).toBe("3");
    expect(result.vanityOption1).not.toBe("none");
    expect(result.vanityOption2).not.toBe("none");
    expect(result.vanityOption3).not.toBe("none");
    expect(result.vanityOption1Speak).not.toBe("none");
    expect(result.vanityOption2Speak).not.toBe("none");
    expect(result.vanityOption3Speak).not.toBe("none");
    expect(result.persisted).toBe("true");
    expect(result.httpStatus).toBe("200");
    expect(result.requestId).toBe("req-3");
    expect(result.traceId).toBe("trace-3");

    expect(sendMock).toHaveBeenCalledTimes(1);

    const persistedCommand = sendMock.mock.calls[0][0] as {
      TableName: string;
      Item: {
        callerPhoneNumber?: string;
        accountPhoneNumber: string;
        sourcePhoneNumber: string;
        top5VanityNumbers: string[];
        top3Returned: string[];
        scoringMetadata: { candidateCount: number; topScore: number; strategyVersion: string };
      };
    };

    expect(persistedCommand.TableName).toBe("VanityResults");
    expect(persistedCommand.Item.callerPhoneNumber).toBe("4045551212");
    expect(persistedCommand.Item.accountPhoneNumber).toBe("8007877678");
    expect(persistedCommand.Item.sourcePhoneNumber).toBe("8007877678");
    expect(persistedCommand.Item.top5VanityNumbers.length).toBe(5);
    expect(persistedCommand.Item.top3Returned.length).toBe(3);
    expect(persistedCommand.Item.scoringMetadata.candidateCount).toBeGreaterThanOrEqual(5);
    expect(persistedCommand.Item.scoringMetadata.strategyVersion).toBe("v1");
  });

  it("returns persistence_error when DynamoDB write fails", async () => {
    sendMock.mockRejectedValue(new Error("boom"));

    const result = await handler({
      accountPhoneNumber: "8007877678",
      requestId: "req-4",
      traceId: "trace-4"
    });

    expect(result).toEqual({
      ok: "false",
      status: "persistence_error",
      errorCode: "persistence_error",
      retryable: "true",
      persisted: "false",
      httpStatus: "500",
      vanityOption1: "none",
      vanityOption2: "none",
      vanityOption3: "none",
      vanityOption1Speak: "none",
      vanityOption2Speak: "none",
      vanityOption3Speak: "none",
      returnedOptionCount: "0",
      requestId: "req-4",
      traceId: "trace-4"
    });
  });
});