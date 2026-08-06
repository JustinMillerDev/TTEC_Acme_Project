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

export type VanityCandidateClass = "priority_word" | "secondary_word" | "mixed_phrase" | "fallback";
export type VanityQualityTier = "high" | "low";

export interface VanityCandidate {
  vanityNumber: string;
  word: string;
  wordStartIndex: number;
  candidateClass: VanityCandidateClass;
  qualityTier: VanityQualityTier;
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
  vanityOption1Speak: string;
  vanityOption2Speak: string;
  vanityOption3Speak: string;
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
  vanityOption1Speak: string;
  vanityOption2Speak: string;
  vanityOption3Speak: string;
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