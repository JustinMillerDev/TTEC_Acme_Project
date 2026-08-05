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

    expect(result).toEqual({
      ok: "true",
      status: "success",
      sourcePhoneNumber: "8007877678",
      accountPhoneNumber: "8007877678",
      vanityOption1: "800-SUP-PORT",
      vanityOption2: "800-787-PORT",
      vanityOption3: "800-787-SORT",
      returnedOptionCount: "3",
      persisted: "true",
      httpStatus: "200",
      requestId: "contact-1",
      traceId: "initial-1"
    });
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
      returnedOptionCount: "0",
      requestId: "req-1",
      traceId: "trace-1"
    });
  });

  it("ranks longer finance-friendly matches first", () => {
    const candidates = generateVanityCandidates("8007877678");

    expect(candidates.slice(0, 4).map((candidate) => candidate.vanityNumber)).toEqual([
      "800-SUP-PORT",
      "800-787-PORT",
      "800-787-SORT",
      "800-SUP-7678"
    ]);
  });

  it("returns no_candidates for low-quality numbers", async () => {
    const result = await handler({
      accountPhoneNumber: "8001111111",
      requestId: "req-2",
      traceId: "trace-2"
    });

    expect(result).toEqual({
      ok: "false",
      status: "no_candidates",
      errorCode: "no_candidates",
      retryable: "false",
      persisted: "false",
      httpStatus: "422",
      vanityOption1: "none",
      vanityOption2: "none",
      vanityOption3: "none",
      returnedOptionCount: "0",
      requestId: "req-2",
      traceId: "trace-2"
    });
  });

  it("persists the top candidates and returns the top 3", async () => {
    sendMock.mockResolvedValue({});

    const result = await handler({
      accountPhoneNumber: "8007877678",
      callerNumber: "+1 (404) 555-1212",
      requestId: "req-3",
      traceId: "trace-3"
    });

    expect(result).toEqual({
      ok: "true",
      status: "success",
      sourcePhoneNumber: "8007877678",
      accountPhoneNumber: "8007877678",
      vanityOption1: "800-SUP-PORT",
      vanityOption2: "800-787-PORT",
      vanityOption3: "800-787-SORT",
      returnedOptionCount: "3",
      persisted: "true",
      httpStatus: "200",
      requestId: "req-3",
      traceId: "trace-3"
    });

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
    expect(persistedCommand.Item.top5VanityNumbers).toEqual([
      "800-SUP-PORT",
      "800-787-PORT",
      "800-787-SORT",
      "800-SUP-7678"
    ]);
    expect(persistedCommand.Item.top3Returned).toEqual([
      "800-SUP-PORT",
      "800-787-PORT",
      "800-787-SORT"
    ]);
    expect(persistedCommand.Item.scoringMetadata.candidateCount).toBeGreaterThanOrEqual(4);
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
      returnedOptionCount: "0",
      requestId: "req-4",
      traceId: "trace-4"
    });
  });
});