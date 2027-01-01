# Security in md2pdf

The `md2pdf` project takes security seriously, especially given its capabilities to run headless browsers and interact with the local filesystem.

## Sandboxing and File Access
The PDF renderer checks local file requests against the input document’s directory and the explicitly configured Obsidian vault root. When no input path is available, the renderer uses its working directory. It does not automatically grant access to the parent directory or the entire temporary directory.

Use a dedicated workspace when processing untrusted documents. Keep other users from changing files in that workspace during conversion. Configuration scripts and plugins run as code with the caller’s permissions.

Automatic daemon reuse requires a token from the current md2pdf runtime directory and an authenticated health check. After upgrading md2pdf, restart any running daemon to use the upgraded renderer.

Markdown YAML frontmatter uses the direct js-yaml dependency (4.3.3 or newer). When upgrading an existing npm project to v1.1.1, run `npm audit` to check its lockfile. If the older nested gray-matter js-yaml advisory remains, `npm audit fix` refreshes the dependency to a patched compatible version.

**Base64 Image Injection:**
To reduce Chromium exposure and avoid event-loop stalls, supported Markdown images and remote HTTP/HTTPS images are pre-fetched and converted to Base64 data URIs within the Node.js context before being passed to Chromium. Chromium is restricted from making outbound network requests via page routing rules.

**SSRF Protection:**
Server-Side Request Forgery (SSRF) risks are mitigated by a URL guard and DNS resolver that blocks HTTP requests to cloud metadata endpoints (such as AWS `169.254.169.254`), local loopbacks (`localhost`, `127.0.0.1`), and private IP ranges before fetching. For environments processing untrusted input, running md2pdf inside an isolated container or dedicated process sandbox is strongly recommended.

**Raw HTML Sanitization:**
Raw HTML nodes in Markdown are passed through `rehype-sanitize` to allow basic inline styling while aggressively stripping dangerous tags like `<script>`, `<iframe>`, `<object>`, and `<embed>`. Any markdown images or external assets attempting to traverse outside of the allowed directories (e.g., `![hack](/etc/passwd)`) will be strictly blocked.

## Output Path Restrictions
The CLI enforces strict validation on output paths. Output generation will fail if the destination targets restricted system folders (such as `/etc`, `/usr`, `/var/run`, or Windows equivalents like `C:\Windows`). Writable temporary directories such as `/tmp` and `/var/tmp` are supported. Run untrusted conversions with operating system isolation and restrict the process’s write permissions.

## Obsidian Plugin Security
When processing Obsidian embeds (`![[file.md]]`), the plugin restricts file resolution to the boundaries of the configured vault root or the directory of the current file. Attempts to use directory traversal to read arbitrary system files will be rejected.

## Browser Discovery
When specifying a custom browser executable path via the `CHROME_PATH` environment variable, the executable path is verified safely without risking shell command injection.

## Threat Model

`md2pdf` includes safeguards to handle markdown inputs with reduced risk. When processing untrusted user input in multi-tenant servers or automated pipelines, always combine these safeguards with operating system or container isolation.

### Core Assumptions
- The markdown source and frontmatter content may be supplied by an untrusted third party.
- The environment may run with local secrets, environment variables, or private intranet services (e.g., internal APIs, Kubernetes cluster IP, AWS IMDS `169.254.169.254`).
- Attackers may attempt:
  1. **Server-Side Request Forgery (SSRF):** Accessing internal services or cloud metadata via image tags (`<img src="...">`, `![alt](url)`).
  2. **Data Exfiltration:** Exfiltrating local tokens or secrets through CSS `@import` or `url(...)` declarations.
  3. **Local File Disclosure:** Reading `/etc/passwd` or private workspace files via local path traversal.
  4. **Denial of Service (DoS):** Triggering resource exhaustion via recursive redirects, massive file downloads, or deeply nested markdown structures.

### Defense-in-Depth Safeguards

1. **PDF page request filtering:**
   The PDF page blocks HTTP and HTTPS resource requests through `page.route('**/*')`. Only `data:`, `blob:`, and validated sandboxed `file:` URIs are served to Chromium.
   The separate Mermaid rendering page also blocks external requests and loads its bundled script and fonts locally.

2. **Node.js Pre-Fetch URL Guard:**
   Remote images are pre-fetched directly in Node.js before HTML is rendered:
   - Target hostnames are resolved via DNS to obtain physical IP addresses.
   - Resolved IPs are validated against strict `net.BlockList` rules rejecting loopback (`127.0.0.0/8`, `::1`), private ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud metadata (`169.254.0.0/16`, `fe80::/10`), CGNAT (`100.64.0.0/10`), ULA (`fc00::/7`), multicast (`224.0.0.0/4`, `ff00::/8`), unspecified addresses, and IPv4-mapped IPv6 ranges.
   - Redirects are processed manually up to 3 hops, re-verifying every destination IP against the URL guard.
   - Only responses with an `image/*` MIME type and within file size limits are converted to Base64 data URIs.
   - In private intranet or staging environments requiring internal asset retrieval, users may explicitly set `MD2PDF_ALLOW_PRIVATE_NETWORK=1`.

3. **Offline image handling:**
   When the `--offline` flag is passed, the built-in remote image fetcher skips DNS lookup and download. This flag does not isolate third-party code.

4. **CSS Sanitization & Injection Prevention:**
   Raw HTML attributes are sanitized via rehype plugins that strip `url()`, `@import`, and `expression()` from inline styles, preventing CSS-based exfiltration.

5. **Filesystem Sandboxing:**
   Obsidian embeds resolve against the current note directory and vault root. If a linked attachment resolves outside both roots, it is excluded. Move shared assets into the vault and set `--vault-root` to the intended directory.

## Reporting Vulnerabilities
If you discover a security issue, please report it via the GitHub Security tab on the project repository.
