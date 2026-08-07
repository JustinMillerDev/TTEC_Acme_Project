import { ConnectInvocationContext, ConnectResultContext } from "../../shared/connect-types";

export interface ConnectAccountLookupEvent extends ConnectInvocationContext {
  accountNumber?: string;
  Name?: string;
  Details?: {
    Parameters?: {
      accountNumber?: string;
    };
    ContactData?: {
      ContactId?: string;
      InitialContactId?: string;
      InstanceARN?: string;
      CustomerEndpoint?: {
        Address?: string;
      };
      Attributes?: {
        accountNumber?: string;
      };
    };
  };
}

export interface AccountLookupSuccessPayload {
  ok: "true";
  status: "success";
  firstName: string;
  balance: string;
  accountPhoneNumber: string;
  httpStatus: "200";
  requestId?: string;
  traceId?: string;
}

export interface AccountLookupFailurePayload {
  ok: "false";
  status: "invalid_input" | "not_found" | "upstream_error";
  message: string;
  retryable: "true" | "false";
  httpStatus: "400" | "404" | "502" | "504";
  requestId?: string;
  traceId?: string;
}

export type ConnectAccountLookupResult =
  | AccountLookupSuccessPayload
  | AccountLookupFailurePayload;

export interface AccountLookupApiResponse {
  accountNumber: string;
  balance: string | number;
  firstName: string;
  lastName?: string;
  phoneNumber: string;
  status?: string;
}
