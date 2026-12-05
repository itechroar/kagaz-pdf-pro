# Changelog

## 1.3.0

More of the server-only tools now run in the browser, with no server and no upload.

**Added**
- In the browser: Repair PDF, Rasterize PDF, Set PDF viewer preferences, SVG to PDF, and PDF to HTML, Markdown, RTF, DOCX and XLSX (text only).
- In the browser: Check PDF/A, Check PDF accessibility and Verify PDF signatures. They report what the file declares and whether a signed file was changed afterwards. They are not full validators and do not check certificate trust.
- The Browser workspace now holds 65 tools.

**Still on the server**
- Word, Excel and PowerPoint to PDF, PDF/A conversion, certificate signing, PostScript and Publisher to PDF, and Webpage to PDF.

## 1.2.0

Browser workspace, more tools that run in the browser, and new branding.

**Added**
- Browser workspace: a searchable launcher of 55 tools grouped by task, one tool per screen, with a home page, activity list and hide-tools setting.
- In the browser, with no server: OCR for scans (English and Hindi), Protect and Unlock PDF with 256-bit AES, Edit PDF (text, highlight, box, drawing, picture), and PDF to Word and PDF to Excel (text and tables only).
- Docker image installs Tesseract language data for Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Urdu, Assamese, Odia, Sanskrit, Nepali, Sindhi and Sinhala, so server OCR can read them. Rebuild the base image to get them.

**Changed**
- Credit and logo: Designed and developed by I3 Mitrakosh Infotech Private Limited.
- The Online, Offline and Automatic switch, the "Works offline" badges and the status chips are removed. "PDF OCR" on All tools opens the browser OCR first.

## 1.1.0

Everyone signs in, and users and administrators now have separate sites and apps.

**Added**
- Separate administrator site (default port 8081) next to the user site (8080). The user site hides every administrator address; the administrator site serves administrators only. Both share accounts and data.
- Administrator console: live dashboard of sign-ins, sign-ups and tool use per user, users, tool and group switches, audit log, and the full user app.
- Optional self-service sign-up (`KAGAZ_AUTH_SIGNUP_ENABLED`, on in Docker). Sign-up always creates plain users.
- Mitra Kagaz PDF Admin (designed and developed by I3 Mitrakosh Infotech Private Limited): separate desktop installer for Windows, macOS and Linux, and a separate Android app. "Web studio" and "Open in browser" ask which installed browser to use.
- Web studio (`website/web`): every offline-capable tool in the browser, no server and no sign-in; linked from the admin consoles. `scripts/check-routes.mjs` fails CI on broken page, nav or tab links.
- `setup-admin.sh` / `setup-admin.bat` for the administrator site.
- Desktop app can connect to a hosted server so one account works on every device.
- Check PDF accessibility and Auto form detection now work (they were disabled).

**Changed**
- The desktop app now requires sign-in. Docker publishes the administrator site on this computer only by default.
- Administrators who sign in on the administrator site land on the dashboard.

**Upgrading**
- Docker: administrator pages moved from port 8080 to 8081. Set `KAGAZ_ADMIN_HOST_BIND=0.0.0.0` to reach them from other devices (behind a firewall or VPN), or leave `KAGAZ_ADMIN_PORT` unset outside Docker to keep a single site.

## 1.0.3

Initial public release of the Apache-2.0 edition.
