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
