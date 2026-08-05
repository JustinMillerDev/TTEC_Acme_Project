export interface ConnectInvocationContext {
  callerNumber?: string;
  requestId?: string;
  traceId?: string;
  contactId?: string;
  instanceId?: string;
}

export interface ConnectResultContext {
  requestId?: string;
  traceId?: string;
}