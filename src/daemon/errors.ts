import type { Md2PdfErrorCode } from '../errors/index.js';

// Both sides use fixed public messages so a conversion error cannot disclose local paths.
const publicMessages = {
  ERR_INVALID_INPUT: 'Invalid input file provided',
  ERR_PATH_TRAVERSAL: 'Path traversal blocked',
  ERR_FILE_TOO_LARGE: 'Input file exceeds maximum allowed size',
  ERR_DOCUMENT_TOO_COMPLEX: 'Document structure exceeds complexity limits',
  ERR_CONFIG_ERROR: 'Invalid configuration or frontmatter format',
  ERR_INVALID_THEME: 'Requested theme could not be loaded',
  ERR_BROWSER_MISSING: 'Browser engine unavailable',
  ERR_BROWSER_LAUNCH_FAILED: 'Browser launch failed',
  ERR_MISSING_DEPENDENCIES: 'Required browser dependencies are missing',
  ERR_PERMISSION_DENIED: 'Permission denied during conversion',
  ERR_SANDBOX: 'Browser sandbox initialization failed',
  ERR_UNSUPPORTED_ARCH: 'Unsupported browser architecture',
  ERR_INVALID_ARGUMENT: 'Invalid conversion argument',
  ERR_NETWORK_TIMEOUT: 'Conversion request timed out',
  ERR_OUT_OF_MEMORY: 'Insufficient memory for conversion',
  ERR_INVALID_MARKDOWN: 'Invalid Markdown document',
} satisfies Partial<Record<Md2PdfErrorCode, string>>;

function isPublicCode(code: unknown): code is keyof typeof publicMessages {
  return typeof code === 'string' && Object.hasOwn(publicMessages, code);
}

export function formatDaemonError(failure: unknown) {
  const code = failure && typeof failure === 'object' && 'code' in failure ? failure.code : undefined;
  if (!isPublicCode(code)) {
    return { code: 'ERR_CONVERSION_FAILED' as const, error: 'Conversion failed due to an error' };
  }
  return { code, error: publicMessages[code] };
}
