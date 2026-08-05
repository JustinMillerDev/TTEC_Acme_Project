import { ConnectInvocationContext } from "../../shared/connect-types";

export interface ConnectVanityGeneratorEvent extends ConnectInvocationContext {
  accountPhoneNumber?: string;
  Name?: string;
  Details?: {
    Parameters?: {
      accountPhoneNumber?: string;
    };
    ContactData?: {
      ContactId?: string;
      InitialContactId?: string;
      CustomerEndpoint?: {
        Address?: string;
      };
      Attributes?: {
        accountPhoneNumber?: string;
      };
    };
  };
}

export interface VanityCandidateScore {
  simplicity: number;
  pronounceability: number;
  memorability: number;
  relevance: number;
  total: number;
}

export interface VanityCandidate {
  vanityNumber: string;
  word: string;
  wordStartIndex: number;
  score: VanityCandidateScore;
}

export interface VanityGeneratorSuccessPayload {
  ok: "true";
  status: "success";
  sourcePhoneNumber: string;
  accountPhoneNumber: string;
  vanityOption1: string;
  vanityOption2: string;
  vanityOption3: string;
  returnedOptionCount: string;
  persisted: "true";
  httpStatus: "200";
  requestId?: string;
  traceId?: string;
}

export interface VanityGeneratorFailurePayload {
  ok: "false";
  status: "invalid_input" | "no_candidates" | "persistence_error";
  errorCode: "invalid_input" | "no_candidates" | "persistence_error";
  retryable: "true" | "false";
  persisted: "false";
  httpStatus: "400" | "422" | "500";
  vanityOption1: string;
  vanityOption2: string;
  vanityOption3: string;
  returnedOptionCount: "0";
  requestId?: string;
  traceId?: string;
}

export type ConnectVanityGeneratorResult =
  | VanityGeneratorSuccessPayload
  | VanityGeneratorFailurePayload;

export interface VanityPersistenceRecord {
  sourcePhoneNumber: string;
  generatedAt: string;
  callerPhoneNumber?: string;
  accountPhoneNumber: string;
  top5VanityNumbers: string[];
  top3Returned: string[];
  scoringMetadata: {
    candidateCount: number;
    topScore: number;
    strategyVersion: string;
  };
  requestId?: string;
  traceId?: string;
  ttl: number;
}