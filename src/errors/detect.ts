import { Md2PdfError, Md2PdfErrorCode, ErrorContext } from './index.js';

export function detectBrowserError(error: unknown, contextBase: Partial<ErrorContext> = {}): Md2PdfError {
  if (error instanceof Md2PdfError) {
    return error;
  }

  const errMessage = error instanceof Error ? error.message : String(error);
  const errStack = error instanceof Error ? error.stack || '' : '';
  const errName = error instanceof Error ? error.name : 'Unknown';
  
  const fullText = `${errName}: ${errMessage}\n${errStack}`;

  const context: ErrorContext = {
    platform: process.platform,
    ...contextBase
  };

  // 1. Missing Browser Executable
  if (fullText.match(/Executable doesn't exist|playwright install|spawn .*ENOENT|ENOENT.*(?:chrome|chromium|browser)/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_BROWSER_MISSING,
      'Browser Missing',
      'Chromium browser executable not found.',
      context,
      error
    );
  }

  // 2. Missing Linux Dependencies
  const libMatch = fullText.match(/(lib[a-z0-9-]+\.so(?:\.[0-9]+)?)/i);
  if (fullText.match(/error while loading shared libraries/i) || libMatch) {
    if (libMatch) {
      context.missingLibraries = [libMatch[1]];
    }
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_MISSING_DEPENDENCIES,
      'Missing System Dependencies',
      'Browser is missing required system libraries.',
      context,
      error
    );
  }

  // 3. Sandbox Issues
  if (fullText.match(/No usable sandbox|zygote|setuid sandbox|Failed to move to new namespace/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_SANDBOX,
      'Sandboxing Failed',
      'Browser failed to start: OS sandboxing is unavailable or restricted.',
      context,
      error
    );
  }

  // 4. Out of Memory
  if (fullText.match(/ENOMEM/i) || fullText.match(/Cannot allocate memory/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_OUT_OF_MEMORY,
      'Out Of Memory',
      'Insufficient memory to launch the browser.',
      context,
      error
    );
  }

  // 5. Permission Denied
  if (fullText.match(/EACCES/i) || fullText.match(/Permission denied/i)) {
    const errObj = error as { syscall?: string; path?: string } | undefined;
    const isFileWrite = errObj?.syscall === 'writeFile' || Boolean(errObj?.path && contextBase.outputPath && errObj.path === contextBase.outputPath);
    if (isFileWrite) {
      return new Md2PdfError(
        Md2PdfErrorCode.ERR_PERMISSION_DENIED,
        'Permission Denied',
        `Cannot write to the output file: permission denied.`,
        context,
        error
      );
    }
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_PERMISSION_DENIED,
      'Permission Denied',
      'Cannot access browser executable: permission denied.',
      context,
      error
    );
  }

  // 6. Unsupported Architecture
  if (fullText.match(/Exec format error|ENOEXEC|bad CPU type in executable|not a valid Win32 application/i) || fullText.match(/ELF/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_UNSUPPORTED_ARCH,
      'Unsupported Architecture',
      'Browser binary is incompatible with CPU architecture.',
      context,
      error
    );
  }

  // 7. Network Timeout
  if (fullText.match(/ETIMEDOUT|ECONNRESET|ECONNREFUSED/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_NETWORK_TIMEOUT,
      'Network Connection Failed',
      'Connection failed: network timeout or reset.',
      context,
      error
    );
  }

  // 8. General Launch Failure (Fallback if it's a launch error but no specific reason matched)
  if (fullText.match(/browserType\.launch/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_BROWSER_LAUNCH_FAILED,
      'Browser Launch Failed',
      'Browser crashed or failed to start.',
      context,
      error
    );
  }
  // 9. Mermaid Errors
  if (fullText.match(/Mermaid (Syntax )?Error/i) || fullText.match(/Mermaid/i)) {
    return new Md2PdfError(
      Md2PdfErrorCode.ERR_INVALID_MARKDOWN,
      'Mermaid Syntax Error',
      error instanceof Error ? error.message : String(error),
      context,
      error
    );
  }

  // 10. Unknown Error
  return new Md2PdfError(
    Md2PdfErrorCode.ERR_UNKNOWN,
    'Unknown Error',
    `Unexpected error during PDF rendering. Details: ${error instanceof Error ? (error.stack || error.message) : String(error)}`,
    context,
    error
  );
}
