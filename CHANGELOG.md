## v1.0.3 - Mail helper clarity patch
Patch release that clarifies IMAP/SMTP alias options and locks polling commits while depending on the latest helper modules so attachments stay reliable.
### Added
- Documented the IMAP/SMTP alias options and the optional `commit` toggle so integrations can configure comparable env and opts paths.
### Changed
- Switched to `b64@latest` and `log@latest` so the mail helper benefits from the newest decoding and logging fixes.
### Fixed
- Defaulted the polling `commit` flag to `true` so attachments are always committed even when callers omit the option.

## v1.0.2 - Mail helper robustness update
Patch release that hardens Instago mail IMAP polling, SMTP template rendering, and attachment handling to keep messages and attachments reliable.
### Added
- Added structured rendering of inline or module-based templates so SMTP payloads carry canonical text, HTML, and sender data.
### Changed
- Normalized fetched message bodies and attachments via decoding helpers before storage logging to keep data readable.
### Fixed
- Guarded `pollMailbox`, `checkInbox`, and `send` with clearer credential checks and error logs when IMAP/SMTP configs are missing.

## v1.0.1 - Mail module patch release
Patch release for the Instago mail module with version metadata updates and release keywords.
### Changed
- Updated package version for the mail module release.
