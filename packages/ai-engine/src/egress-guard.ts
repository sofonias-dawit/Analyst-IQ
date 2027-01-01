export class ExternalEgressBlockedError extends Error {
  constructor(url: string) {
    super(
      `Blocked outbound AI request to "${url}". Set AI_ALLOW_EXTERNAL_EGRESS=true explicitly to permit external AI APIs.`,
    );
    this.name = 'ExternalEgressBlockedError';
  }
}

const LOCAL_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  '::1',
  'host.docker.internal',
  'ollama',
]);

export function isLocalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return LOCAL_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function assertEgressAllowed(url: string, allowExternalEgress: boolean): void {
  if (!allowExternalEgress && !isLocalUrl(url)) {
    throw new ExternalEgressBlockedError(url);
  }
}
