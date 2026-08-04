import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import {
  ConnectVanityGeneratorEvent,
  ConnectVanityGeneratorResult,
  VanityCandidate,
  VanityGeneratorFailurePayload,
  VanityGeneratorSuccessPayload,
  VanityPersistenceRecord
} from "./types";

const RESULTS_TABLE_NAME = process.env.RESULTS_TABLE_NAME ?? "VanityResults";
const RESULTS_TTL_HOURS = Number(process.env.RESULTS_TTL_HOURS ?? "24");
const STRATEGY_VERSION = "v1";

const dynamoDb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const DIGIT_TO_LETTERS: Record<string, string[]> = {
  "2": ["a", "b", "c"],
  "3": ["d", "e", "f"],
  "4": ["g", "h", "i"],
  "5": ["j", "k", "l"],
  "6": ["m", "n", "o"],
  "7": ["p", "q", "r", "s"],
  "8": ["t", "u", "v"],
  "9": ["w", "x", "y", "z"]
};

const WORD_BANK = [
  "account",
  "agent",
  "balance",
  "bank",
  "claim",
  "expert",
  "finance",
  "help",
  "invest",
  "loan",
  "money",
  "mortgage",
  "pay",
  "payment",
  "port",
  "premier",
  "save",
  "service",
  "sort",
  "sup",
  "support",
  "trust",
  "wealth"
];

const PROHIBITED_TERMS = new Set([
  "adult",
  "attack",
  "bomb",
  "drugs",
  "hate",
  "kill",
  "nude",
  "sex",
  "weapon"
]);

function normalizePhoneNumber(value: string | undefined): string | null {
  const digits = value?.replace(/\D/g, "") ?? "";

  if (digits.length === 11 && digits.startsWith("1")) {
    return digits.slice(1);
  }

  if (digits.length !== 10) {
    return null;
  }

  return digits;
}

function encodeWord(word: string): string {
  return word
    .toLowerCase()
    .split("")
    .map((character) => {
      const digit = Object.entries(DIGIT_TO_LETTERS).find(([, letters]) =>
        letters.includes(character)
      )?.[0];

      return digit ?? "";
    })
    .join("");
}

function isPronounceable(word: string): boolean {
  const vowels = word.match(/[aeiou]/gi) ?? [];

  if (vowels.length === 0) {
    return false;
  }

  return !/[bcdfghjklmnpqrstvwxyz]{4,}/i.test(word);
}

function isRelevantWord(word: string): boolean {
  return [
    "account",
    "agent",
    "balance",
    "bank",
    "claim",
    "finance",
    "help",
    "invest",
    "loan",
    "money",
    "payment",
    "premier",
    "save",
    "service",
    "support",
    "trust",
    "wealth"
  ].includes(word);
}

function scoreCandidate(word: string, localDigits: string): VanityCandidate["score"] {
  const simplicity = word.length * 10 - (localDigits.length - word.length);
  const pronounceability = isPronounceable(word) ? 25 : 5;
  const memorability = new Set(word).size <= Math.ceil(word.length / 2) ? 18 : 10;
  const relevance = isRelevantWord(word) ? 15 : 0;
  const total = simplicity + pronounceability + memorability + relevance;

  return {
    simplicity,
    pronounceability,
    memorability,
    relevance,
    total
  };
}

function buildVanityNumber(phoneNumber: string, word: string, wordStartIndex: number): string {
  const areaCode = phoneNumber.slice(0, 3);
  const localDigits = phoneNumber.slice(3);
  const replacedLocal =
    localDigits.slice(0, wordStartIndex) +
    word.toUpperCase() +
    localDigits.slice(wordStartIndex + word.length);

  return `${areaCode}-${replacedLocal.slice(0, 3)}-${replacedLocal.slice(3)}`;
}

export function generateVanityCandidates(phoneNumber: string): VanityCandidate[] {
  const localDigits = phoneNumber.slice(3);
  const ranked = new Map<string, VanityCandidate>();

  for (const word of WORD_BANK) {
    const normalizedWord = word.toLowerCase();

    if (PROHIBITED_TERMS.has(normalizedWord)) {
      continue;
    }

    const encodedWord = encodeWord(normalizedWord);
    let searchStartIndex = 0;

    while (searchStartIndex < localDigits.length) {
      const wordStartIndex = localDigits.indexOf(encodedWord, searchStartIndex);

      if (wordStartIndex === -1) {
        break;
      }

      const candidate: VanityCandidate = {
        vanityNumber: buildVanityNumber(phoneNumber, normalizedWord, wordStartIndex),
        word: normalizedWord,
        wordStartIndex,
        score: scoreCandidate(normalizedWord, localDigits)
      };

      const existingCandidate = ranked.get(candidate.vanityNumber);

      if (!existingCandidate || existingCandidate.score.total < candidate.score.total) {
        ranked.set(candidate.vanityNumber, candidate);
      }

      searchStartIndex = wordStartIndex + 1;
    }
  }

  return [...ranked.values()].sort((left, right) => {
    if (right.score.total !== left.score.total) {
      return right.score.total - left.score.total;
    }

    if (right.word.length !== left.word.length) {
      return right.word.length - left.word.length;
    }

    return left.vanityNumber.localeCompare(right.vanityNumber);
  });
}

function buildFailure(
  status: VanityGeneratorFailurePayload["status"],
  message: string,
  retryable: boolean,
  httpStatus: VanityGeneratorFailurePayload["httpStatus"],
  requestId?: string,
  traceId?: string
): VanityGeneratorFailurePayload {
  return {
    ok: false,
    status,
    message,
    retryable,
    persisted: false,
    httpStatus,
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
    ok: true,
    status: "success",
    sourcePhoneNumber: accountPhoneNumber,
    accountPhoneNumber,
    top3VanityNumbers,
    top5VanityNumbers,
    persisted: true,
    httpStatus: 200,
    requestId,
    traceId
  };
}

export async function persistVanityResults(
  event: ConnectVanityGeneratorEvent,
  accountPhoneNumber: string,
  candidates: VanityCandidate[]
): Promise<void> {
  const generatedAt = new Date().toISOString();
  const top5VanityNumbers = candidates.slice(0, 5).map((candidate) => candidate.vanityNumber);
  const top3Returned = top5VanityNumbers.slice(0, 3);
  const ttl = Math.floor(Date.now() / 1000) + RESULTS_TTL_HOURS * 60 * 60;

  const record: VanityPersistenceRecord = {
    sourcePhoneNumber: accountPhoneNumber,
    generatedAt,
    callerPhoneNumber: normalizePhoneNumber(event.callerNumber) ?? undefined,
    accountPhoneNumber,
    top5VanityNumbers,
    top3Returned,
    scoringMetadata: {
      candidateCount: candidates.length,
      topScore: candidates[0]?.score.total ?? 0,
      strategyVersion: STRATEGY_VERSION
    },
    requestId: event.requestId,
    traceId: event.traceId,
    ttl
  };

  await dynamoDb.send(
    new PutCommand({
      TableName: RESULTS_TABLE_NAME,
      Item: record
    })
  );
}

export async function handler(
  event: ConnectVanityGeneratorEvent
): Promise<ConnectVanityGeneratorResult> {
  const requestId = event.requestId;
  const traceId = event.traceId;
  const accountPhoneNumber = normalizePhoneNumber(event.accountPhoneNumber);

  if (!accountPhoneNumber) {
    return buildFailure(
      "invalid_input",
      "We're sorry, we could not generate vanity options from the account phone number on file.",
      false,
      400,
      requestId,
      traceId
    );
  }

  const candidates = generateVanityCandidates(accountPhoneNumber);

  if (candidates.length === 0) {
    return buildFailure(
      "no_candidates",
      "We could not find high-quality vanity options for the phone number on file.",
      false,
      422,
      requestId,
      traceId
    );
  }

  try {
    await persistVanityResults(event, accountPhoneNumber, candidates);

    return buildSuccess(accountPhoneNumber, candidates, requestId, traceId);
  } catch {
    return buildFailure(
      "persistence_error",
      "We found vanity options but could not save them right now.",
      true,
      500,
      requestId,
      traceId
    );
  }
}