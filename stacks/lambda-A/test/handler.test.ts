import { afterEach, describe, expect, it, vi } from "vitest";
import { handler } from "../src/handler";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Lambda A handler", () => {
  it("accepts Connect ContactFlowEvent payload shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            accountNumber: "108",
            balance: "98.15",
            firstName: "Maya",
            phoneNumber: "5558675309"
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
    );

    const result = await handler({
      Name: "ContactFlowEvent",
      Details: {
        ContactData: {
          ContactId: "contact-1",
          InitialContactId: "initial-1",
          Attributes: {
            accountNumber: "108"
          }
        },
        Parameters: {
          accountNumber: "108"
        }
      }
    });

    expect(result).toEqual({
      ok: "true",
      status: "success",
      firstName: "Maya",
      balance: "98.15",
      accountPhoneNumber: "5558675309",
      httpStatus: "200",
      requestId: "contact-1",
      traceId: "initial-1"
    });
  });

  it("rejects invalid account input", async () => {
    const result = await handler({
      accountNumber: "12",
      requestId: "req-1",
      traceId: "trace-1"
    });

    expect(result).toEqual({
      ok: "false",
      status: "invalid_input",
      message: "I'm sorry, the number you provided was invalid. The IVR will hang up now.",
      retryable: "false",
      httpStatus: "400",
      requestId: "req-1",
      traceId: "trace-1"
    });
  });

  it("returns not_found when upstream returns 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("", { status: 404 }))
    );

    const result = await handler({
      accountNumber: "123",
      requestId: "req-2",
      traceId: "trace-2"
    });

    expect(result).toEqual({
      ok: "false",
      status: "not_found",
      message: "I'm sorry, we could not find an account with that number. Please check the number and try again.",
      retryable: "false",
      httpStatus: "404",
      requestId: "req-2",
      traceId: "trace-2"
    });
  });

  it("returns success payload for valid API response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            accountNumber: "123",
            balance: "42.00",
            firstName: "Ava",
            lastName: "Stone",
            phoneNumber: "5551234567",
            status: "active"
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
    );

    const result = await handler({
      accountNumber: "123",
      requestId: "req-3",
      traceId: "trace-3"
    });

    expect(result).toEqual({
      ok: "true",
      status: "success",
      firstName: "Ava",
      balance: "42.00",
      accountPhoneNumber: "5551234567",
      httpStatus: "200",
      requestId: "req-3",
      traceId: "trace-3"
    });
  });

  it("returns upstream_error on fetch failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network failure");
      })
    );

    const result = await handler({
      accountNumber: "123",
      requestId: "req-4",
      traceId: "trace-4"
    });

    expect(result).toEqual({
      ok: "false",
      status: "upstream_error",
      message: "We're sorry, we could not complete your request right now.",
      retryable: "true",
      httpStatus: "504",
      requestId: "req-4",
      traceId: "trace-4"
    });
  });
});
