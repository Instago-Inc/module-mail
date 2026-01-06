# module/mail - V8 module

Handle inbound and outbound email in workflows without dealing with protocol details. Use it to poll a mailbox, stash attachments, and send replies in a few calls.

Learn more at https://instago.ai.

## Technical reference

Exports:
- `checkInbox(opts?)`
- `processDocuments(messages, opts?)`
- `fetchMessages(opts?)`
- `send(opts)`

Usage:
- `checkInbox` polls IMAP and saves attachments; returns a list of `{ uid, filename, contentType, path }`.
- `processDocuments` saves attachments from an IMAP message list; returns the same attachment shape.
- `fetchMessages` returns normalized message objects with `attachments`; pass `includeAttachmentData: true` to include `dataBase64` per attachment.
- `send` requires `opts.to` and SMTP credentials; it uses `opts.smtp` or falls back to SMTP values from `env`.
- `send` supports templates via `opts.template` (string module name or object) and `opts.templateVars` (merged into the template spec).

Configuration:
- IMAP (required): `imap.server`, `imap.user`, `imap.pass`
- IMAP (optional): `imap.mailbox` (default `INBOX`), `imap.search` (default `UNSEEN`), `imap.limit` (default `5`), `imap.verifyTLS` (default `true`), `imap.debug` (default `false`)
- SMTP (used by `send` when `opts.smtp` is omitted): `smtp.url` or `smtp.server`, `smtp.port`, `smtp.user`/`smtp.username`, `smtp.pass`/`smtp.password`, `smtp.caBundle`/`smtp.caBundlePath`, `smtp.verifyTLS`/`smtpVerifyTLS`, `smtp.startTLS`/`smtpStartTLS`, `smtp.useSSL`/`smtpUseSSL`, `smtp.debug`/`smtpDebug`, `smtp.mailFrom`/`mailFrom`

Examples:
```js
const mail = require('mail@latest');

const attachments = await mail.checkInbox({ mailbox: 'INBOX', limit: 10 });
console.log('attachments', attachments);

const messages = await mail.fetchMessages({ mailbox: 'INBOX', includeAttachmentData: true });
if (messages.length) {
  console.log(messages[0].subject, messages[0].attachments);
}

await mail.send({
  to: 'user@example.com',
  subject: 'Hello',
  text: 'Hi there',
  smtp: {
    server: 'smtp.example.com',
    port: 587,
    username: env.smtp.user,
    password: env.smtp.pass,
    startTLS: true
  }
});
```
