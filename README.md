# Naikee — Browser-Only S3 Workbench

A pure client-side React web application for browsing, searching, previewing, editing, and transferring files on any CORS-enabled S3-compatible endpoint — with full **SSE-C (Customer-Provided Encryption Key)** support and encrypted local browser workspaces.

No backend required.

## Features

- **Any S3-compatible endpoint**: Works with AWS S3, MinIO, Cloudflare R2, Ceph RGW, Wasabi, and custom endpoints (configurable region & path-style vs virtual-hosted-style addressing).
- **Extensible authentication**: Access Key + Secret Key (+ optional Session Token) and Anonymous/public bucket access out of the box, with a clean provider interface ready for AWS STS / OIDC Web Identity.
- **Workspaces & local encryption**:
  - Save multiple S3 connections as browser workspaces
  - Optional **master passphrase** encrypting stored secrets via Web Crypto (`PBKDF2-SHA256` 210k iterations + `AES-GCM` 256-bit)
  - Per-workspace **"Don't save secrets (session only)"** toggle
  - Import / export workspaces as JSON (with optional AES-GCM encrypted secret export)
- **Full SSE-C support**:
  - Workspace-level default key + per-operation override (upload, download, preview, save, copy/rename)
  - Accepts **Base64 (32 bytes)**, **Hex (64 chars)**, or **Passphrase (SHA-256 derived)**
  - Workspace keyring & automatic prompt when a key fails
  - Pure-JS RFC 1321 MD5 digest for `SSECustomerKeyMD5`
- **Lazy tree navigation & dual search**:
  - Pin a default bucket/prefix or browse all accessible buckets as root nodes
  - Lazy-loaded folder expansion via `ListObjectsV2`
  - Instant filter over loaded tree nodes + cancellable recursive bucket search
- **In-browser viewing & editing**:
  - Bundled **Monaco Editor** (zero CDN requests) with syntax highlighting for JSON, YAML, XML, Markdown, CSV, SQL, code, logs, and more
  - Save back directly to S3 (`Ctrl/Cmd + S`) preserving `Content-Type`, user metadata, and SSE-C
  - **`ETag` conflict detection** before overwriting, with side-by-side Monaco diff view
  - Read-only previews for images (with zoom), PDFs, audio, video, and live split Markdown preview
  - Configurable large-file preview warning (default 5 MB)
- **File operations**:
  - Drag-and-drop file & folder upload (multipart via `@aws-sdk/lib-storage`, progress & cancel)
  - Download with SSE-C retry prompt
  - Create new file / folder, rename/move (`CopyObject` + `DeleteObject` handling dual SSE-C headers), copy, single & multi-select delete
  - Metadata & headers inspector + presigned GET URL generator
- **IDE-style workbench UI**: Dark / Light / System themes (defaulting to Dark), resizable sidebar, transfer queue, and built-in CORS configuration guide.

## Development

```bash
npm install
npm run dev
```

Build for static hosting:

```bash
npm run build
npm run preview
```

## CORS Setup

Because requests go directly from your browser to S3, the target bucket/server must allow CORS requests (including `x-amz-server-side-encryption-customer-*` headers for SSE-C and `ETag` in `ExposeHeaders` for conflict detection). Click the **?** icon in the workspace rail inside the app for copyable snippets for AWS S3, MinIO, Cloudflare R2, and Ceph RGW.
