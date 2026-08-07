import { AccountLookupApiResponse } from "./types";
import { DEFAULT_ACCOUNT_API_BASE_URL, DEFAULT_ACCOUNT_API_TIMEOUT_MS } from "../../shared/defaults";

const API_BASE_URL = process.env.API_BASE_URL ?? DEFAULT_ACCOUNT_API_BASE_URL;
const API_TIMEOUT_MS = Number(process.env.API_TIMEOUT_MS ?? String(DEFAULT_ACCOUNT_API_TIMEOUT_MS));

export async function fetchAccountLookup(accountNumber: string): Promise<Response> {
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

export function mapAccountLookupResponse(payload: AccountLookupApiResponse) {
  return {
    firstName: payload.firstName,
    balance: String(payload.balance),
    accountPhoneNumber: payload.phoneNumber
  };
}