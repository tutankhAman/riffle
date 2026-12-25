# Local document extraction

Call `parse(format, bytes)` with a permitted UTF-8 text file, EPUB or digital PDF. Run with the workspace's pinned Bun and installed dependencies. Inputs are limited to 16 MiB. Use only authorized source files. Store source bytes privately and retain their revision and checksum.

## Deployment boundary

The caller must supply OS-level isolation before accepting untrusted documents. A separate Bun process, restricted environment, 25-second deadline and capped output do not isolate the filesystem or network. Run the parser under a dedicated unprivileged identity with a read-only mount containing only the runtime, parser code and dependencies. Deny network access and host sockets, disable package auto-install, withhold secrets and private volumes, and enforce hard memory, CPU, process and temporary-storage limits. Bound concurrent jobs. Ensure the sandbox policy covers child processes and kill the entire job on timeout. Keep any authorized OCR egress and credentials in a separate trusted broker. Do not log source text or provider responses.

## Text and provenance

The returned blocks follow reading order. Text is NFC with collapsed whitespace. Heading detection in TXT is heuristic. EPUB supports UTF-8 XML and linear XHTML, and excludes executable elements. A PDF's page number is one-based. Textless PDF pages with no detected raster image are skipped. Image pages that contain only a page number can still need OCR. Pages with mixed substantive text and images, outlines and unusual reading orders require inspection. A document with no usable blocks fails.

Preserve block ordinal, chapter, source revision and page when constructing the edition. Use half-open UTF-16 code-unit offsets in the resulting normalized text, counting separators consistently. The parser returns block-level provenance and does not reconstruct original byte offsets after normalization. Treat extracted strings as untrusted data and escape them when rendering.

## Optional OCR

Without an OCR callback, detected scans raise an error listing original page numbers. Pass a callback only after checking processing rights and authorizing provider use. Its first argument is an extracted single-page PDF and its second is the original one-based page number. The Document AI adapter selects page one of that payload. Extracted PDFs can retain shared resources and metadata, so page extraction is not a redaction guarantee. Limit the broker's egress to the configured provider. An invocation admits at most 50 scan pages and 24 MiB of extracted PDFs in aggregate. OCR blocks carry `ocr: true`. Keep them out of publication until verified against the original page.

Run `bun check src`, `bun lint --max-warnings=0 src` and `bun test src`. Tests use local generated documents and a stub transport.
