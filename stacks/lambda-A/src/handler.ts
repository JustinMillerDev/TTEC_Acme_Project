import { ConnectAccountLookupEvent, ConnectAccountLookupResult } from "./types";
import { lookupAccount } from "./account-lookup-service";

export async function handler(event: ConnectAccountLookupEvent): Promise<ConnectAccountLookupResult> {
  return lookupAccount(event);
}
