import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { ConnectVanityGeneratorEvent, VanityCandidate, VanityPersistenceRecord } from "./types";
import { normalizePhoneNumber } from "./phone";
import {
  DEFAULT_RESULTS_TABLE_NAME,
  DEFAULT_RESULTS_TTL_HOURS,
  DEFAULT_VANITY_STRATEGY_VERSION
} from "../../shared/defaults";

const RESULTS_TABLE_NAME = process.env.RESULTS_TABLE_NAME ?? DEFAULT_RESULTS_TABLE_NAME;
const RESULTS_TTL_HOURS = Number(process.env.RESULTS_TTL_HOURS ?? String(DEFAULT_RESULTS_TTL_HOURS));
const STRATEGY_VERSION = DEFAULT_VANITY_STRATEGY_VERSION;

const dynamoDb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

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