import { ConnectVanityGeneratorEvent, ConnectVanityGeneratorResult } from "./types";
import { generateVanityResult } from "./vanity-service";

export async function handler(event: ConnectVanityGeneratorEvent): Promise<ConnectVanityGeneratorResult> {
  return generateVanityResult(event);
}