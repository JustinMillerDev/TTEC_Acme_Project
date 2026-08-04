export interface ConnectVanityGeneratorEvent {
  accountPhoneNumber: string;
  callerNumber?: string;
  requestId?: string;
  traceId?: string;
  contactId?: string;
  instanceId?: string;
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
  ok: true;
  status: "success";
  sourcePhoneNumber: string;
  accountPhoneNumber: string;
  top3VanityNumbers: string[];
  top5VanityNumbers: string[];
  persisted: true;
  httpStatus: 200;
  requestId?: string;
  traceId?: string;
}

export interface VanityGeneratorFailurePayload {
  ok: false;
  status: "invalid_input" | "no_candidates" | "persistence_error";
  message: string;
  retryable: boolean;
  persisted: false;
  httpStatus: 400 | 422 | 500;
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