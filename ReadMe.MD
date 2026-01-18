# module/mail - V8 module

Handle inbound and outbound email for workflows with a focused, reusable helper. It keeps the plumbing out of your steps so you can focus on what happens with each message.

Learn more at https://instago.ai.

## Technical reference

Exports:
- `checkInbox(opts?)`
- `processDocuments(messages, opts?)`
- `fetchMessages(opts?)`
- `send(opts)`

Usage:
- `checkInbox` polls IMAP and saves attachments into storage; returns `{ uid, filename, contentType, path }[]`.
- `processDocuments` saves attachments from an IMAP message list; returns the same attachment shape.
- `fetchMessages` returns normalized message objects with `attachments`; pass `includeAttachmentData: true` to include `dataBase64` for each attachment.
- `send` requires `opts.to` and SMTP credentials; it uses `opts.smtp` or falls back to SMTP values from `env`.
- `send` supports templates via `opts.template` (string module name or inline object) and `opts.templateVars` (merged into `template.vars`).

Configuration:
- IMAP required: `imap.server`, `imap.user`, `imap.pass`
- IMAP optional: `imap.mailbox` (default `INBOX`), `imap.search` (default `UNSEEN`), `imap.limit` (default `5`), `imap.verifyTLS` (default `true`), `imap.debug` (default `false`)
- IMAP aliases (env only): `imapServer`, `imapUser`, `imapPass`, `imapSearch`, `imapLimit`, `imapVerifyTLS`, `imapDebug`, `mailIssueMailbox`, `mailIssueSearch`, `mailIssueLimit`, `mailbox`
- SMTP (opts or env): `smtp.url`, `smtp.server`, `smtp.host`, `smtp.port`, `smtp.user`, `smtp.username`, `smtp.pass`, `smtp.password`, `smtp.caBundle`, `smtp.caBundlePath`, `smtp.verifyTLS`, `smtp.startTLS`, `smtp.useSSL`, `smtp.debug`, `debugCurl`, `smtp.mailFrom`, `mailFrom`
- SMTP aliases (opts or env): `smtpUrl`, `smtpURL`, `smtpServer`, `smtpHost`, `smtpPort`, `smtpUser`, `smtpUsername`, `smtpPass`, `smtpPassword`, `smtpCaBundle`, `smtpCaBundlePath`, `smtpCABundle`, `smtpCABundlePath`, `smtpVerifyTLS`, `smtpStartTLS`, `smtpUseSSL`, `smtpDebug`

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
