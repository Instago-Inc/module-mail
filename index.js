// modules_cache/mail/1.0.0/index.js
// Helper for IMAP polling + saving attachments into storage

(function () {
  const b64 = require('b64@latest');
  const log = require('log@latest').create('mail');

  function toStringSafe(value) {
    if (value === undefined || value === null) return '';
    return String(value);
  }

  function trimString(value) {
    return toStringSafe(value).trim();
  }

  function looksBase64(text) {
    if (!text) return false;
    const stripped = text.replace(/\s+/g, '');
    if (!stripped || stripped.length < 16) return false;
    if (stripped.length % 4 !== 0) return false;
    if (/[^A-Za-z0-9+/=]/.test(stripped)) return false;
    return true;
  }

  function binaryToUtf8(bin) {
    if (typeof Buffer === 'function' && Buffer.from) {
      return Buffer.from(bin, 'binary').toString('utf8');
    }
    if (typeof TextDecoder === 'function') {
      try {
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i) & 0xff;
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
      } catch {}
    }
    try {
      return decodeURIComponent(bin.split('').map((ch) => {
        const code = ch.charCodeAt(0) & 0xff;
        return '%' + code.toString(16).padStart(2, '0');
      }).join(''));
    } catch {
      return bin;
    }
  }

  function decodeBase64(text) {
    if (typeof text !== 'string' || !text.trim()) return null;
    const stripped = text.replace(/\s+/g, '');
    if (!looksBase64(stripped)) return null;
    try {
      const binary = b64.decodeAscii(stripped);
      if (!binary) return null;
      return binaryToUtf8(binary);
    } catch {}
    return null;
  }

  function decodeQuotedPrintable(text) {
    if (typeof text !== 'string' || text.indexOf('=') === -1) return null;
    const softBreakStripped = text.replace(/=\r?\n/g, '');
    const bytes = [];
    let changed = false;
    for (let i = 0; i < softBreakStripped.length; i++) {
      const ch = softBreakStripped[i];
      if (ch === '=' && i + 2 < softBreakStripped.length) {
        const hex = softBreakStripped.substr(i + 1, 2);
        if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
          bytes.push(parseInt(hex, 16));
          i += 2;
          changed = true;
          continue;
        }
      }
      bytes.push(softBreakStripped.charCodeAt(i));
    }
    if (!changed) return null;
    try {
      if (typeof Buffer === 'function' && Buffer.from) {
        return Buffer.from(bytes).toString('utf8');
      }
      const percentEncoded = bytes
        .map((b) => '%' + b.toString(16).padStart(2, '0'))
        .join('');
      return decodeURIComponent(percentEncoded);
    } catch {
      let out = '';
      for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
      return out;
    }
  }

  const MOJIBAKE_PATTERN = /[\u00c3\u00c2\u00c5\u00e2]/;
  const CP1252_REVERSE = {
    0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84,
    0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88,
    0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C,
    0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93,
    0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
    0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B,
    0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F
  };

  function toWin1252Bytes(text) {
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      const code = text.codePointAt(i);
      if (code > 0xffff) i++;
      if (code <= 0xFF) {
        bytes.push(code);
      } else if (CP1252_REVERSE[code] !== undefined) {
        bytes.push(CP1252_REVERSE[code]);
      } else {
        return null;
      }
    }
    return bytes;
  }

  function fixMojibake(text) {
    if (typeof text !== 'string' || !text) return text;
    if (!MOJIBAKE_PATTERN.test(text)) return text;
    if (text.indexOf('\uFFFD') !== -1) return text;
    const bytes = toWin1252Bytes(text);
    if (!bytes) return text;
    try {
      if (typeof Buffer === 'function' && Buffer.from) {
        const recoded = Buffer.from(bytes).toString('utf8');
        if (recoded && recoded !== text) return recoded;
      }
    } catch {}
    return text;
  }

  function decodeMailContent(text) {
    if (typeof text !== 'string' || !text) return text;
    const base64Decoded = decodeBase64(text);
    if (typeof base64Decoded === 'string') return fixMojibake(base64Decoded);
    const qpDecoded = decodeQuotedPrintable(text);
    if (typeof qpDecoded === 'string') return fixMojibake(qpDecoded);
    return fixMojibake(text);
  }

  // Process a list of IMAP messages (already fetched) and save attachments to storage.
  // Returns a normalized attachments array.
  async function processDocuments(msgs, opts) {
    const list = Array.isArray(msgs) ? msgs : [];
    const collected = [];
    const storage = sys.storage.get('mail', opts);
    for (const m of list) {
      const subj = ((m && m.headers && (m.headers.Subject || m.headers.subject)) || '').toString().trim();
      const from = ((m && m.headers && (m.headers.From || m.headers.from)) || '').toString().trim();
      if (subj || from) log.info('- From:', from, '| Subject:', subj);
      const atts = Array.isArray(m && m.attachments) ? m.attachments : [];
      if (!atts.length) {
        log.info('  Attachments (0): none');
        continue;
      }
      for (const a of atts) {
        const fname = String((a && a.filename) || 'attachment');
        const path = 'mail/' + m.uid + '/' + fname;
        try {
          await storage.save({ path, dataBase64: a.dataBase64 });
          log.info('Saved attachment:', path);
          collected.push({ uid: m.uid, filename: fname, contentType: (a && a.contentType ? ('' + a.contentType) : ''), path });
        } catch (e) {
          console.error('Save failed:', path);
        }
      }
    }
    return collected;
  }

  function pickField(source, keys) {
    if (!source || typeof source !== 'object') return undefined;
    for (const key of keys) {
      if (source[key] !== undefined && source[key] !== null && source[key] !== '') {
        return source[key];
      }
    }
    return undefined;
  }

  function pickFirstDefined(...values) {
    for (const value of values) {
      if (value !== undefined && value !== null) return value;
    }
    return undefined;
  }

  function toMailString(value, fallback = '') {
    if (value === undefined || value === null) return fallback;
    return String(value);
  }

  async function renderTemplateFromModule(spec) {
    const mod = require(spec.module);
    let renderer = null;
    if (typeof mod === 'function') renderer = mod;
    else if (mod && typeof mod.render === 'function') renderer = mod.render.bind(mod);
    if (!renderer) {
      throw new Error(`mail.template module ${spec.module} must export a function or render()`);
    }
    const rendered = await renderer(spec);
    if (!rendered || typeof rendered !== 'object') {
      throw new Error(`mail.template module ${spec.module} must return an object`);
    }
    const out = {};
    if (rendered.subject !== undefined) out.subject = String(rendered.subject);
    if (rendered.text !== undefined) out.text = String(rendered.text);
    if (rendered.html !== undefined) out.html = String(rendered.html);
    if (rendered.from !== undefined) out.from = String(rendered.from);
    return out;
  }

  async function renderTemplate(spec) {
    if (!spec) return null;
    if (typeof spec === 'string') {
      spec = { module: spec };
    }
    if (!spec || typeof spec !== 'object') return null;
    if (spec.module) {
      return await renderTemplateFromModule(spec);
    }
    const inline = {};
    if (spec.subject !== undefined) inline.subject = String(spec.subject);
    if (spec.text !== undefined) inline.text = String(spec.text);
    if (spec.html !== undefined) inline.html = String(spec.html);
    if (spec.from !== undefined) inline.from = String(spec.from);
    return Object.keys(inline).length ? inline : null;
  }

  function parseBool(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    if (typeof value === 'boolean') return value;
    const normalized = String(value).trim().toLowerCase();
    if (!normalized) return fallback;
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
  }

  function deriveSmtpConfig(opts, envCfg) {
    if (opts && typeof opts.smtp === 'object') return opts.smtp;
    const envObj = (envCfg && typeof envCfg === 'object') ? envCfg : {};
    const optObj = (opts && typeof opts === 'object') ? opts : {};

    const url =
      pickField(optObj, ['smtp.url', 'smtpUrl', 'smtpURL']) ||
      pickField(envObj, ['smtp.url', 'smtpUrl', 'smtpURL']);
    const server =
      pickField(optObj, ['smtp.server', 'smtp.host', 'smtpServer', 'smtpHost']) ||
      pickField(envObj, ['smtp.server', 'smtp.host', 'smtpServer', 'smtpHost']);
    const port =
      pickField(optObj, ['smtp.port', 'smtpPort']) ||
      pickField(envObj, ['smtp.port', 'smtpPort']);
    const username =
      pickField(optObj, ['smtp.user', 'smtp.username', 'smtpUser', 'smtpUsername']) ||
      pickField(envObj, ['smtp.user', 'smtp.username', 'smtpUser', 'smtpUsername']);
    const password =
      pickField(optObj, ['smtp.pass', 'smtp.password', 'smtpPass', 'smtpPassword']) ||
      pickField(envObj, ['smtp.pass', 'smtp.password', 'smtpPass', 'smtpPassword']);
    const caBundle =
      pickField(optObj, ['smtp.caBundle', 'smtp.caBundlePath', 'smtpCaBundle', 'smtpCaBundlePath', 'smtpCABundle', 'smtpCABundlePath']) ||
      pickField(envObj, ['smtp.caBundle', 'smtp.caBundlePath', 'smtpCaBundle', 'smtpCaBundlePath', 'smtpCABundle', 'smtpCABundlePath']);
    const verifyTLSRaw =
      pickField(optObj, ['smtpVerifyTLS', 'smtp.verifyTLS']) ??
      pickField(envObj, ['smtpVerifyTLS', 'smtp.verifyTLS']);
    const startTLSRaw =
      pickField(optObj, ['smtpStartTLS', 'smtp.startTLS']) ??
      pickField(envObj, ['smtpStartTLS', 'smtp.startTLS']);
    const useSSLRaw =
      pickField(optObj, ['smtpUseSSL', 'smtp.useSSL']) ??
      pickField(envObj, ['smtpUseSSL', 'smtp.useSSL']);
    const debugCurl = parseBool(
      pickField(optObj, ['smtpDebug', 'smtp.debug', 'debugCurl']) ??
        pickField(envObj, ['smtpDebug', 'smtp.debug', 'debugCurl']),
      undefined
    );
    const verifyTLS = parseBool(verifyTLSRaw, undefined);
    const startTLS = parseBool(startTLSRaw, undefined);
    const useSSL = parseBool(useSSLRaw, undefined);

    if (!url && !server) return null;

    const cfg = {};
    if (url) cfg.url = url;
    if (server) cfg.server = server;
    if (port !== undefined && port !== null && port !== '') {
      const portNum = Number(port);
      if (!Number.isNaN(portNum) && Number.isFinite(portNum) && portNum > 0) {
        cfg.port = portNum;
      }
    }
    if (username) cfg.username = username;
    if (password) cfg.password = password;
    if (caBundle) cfg.caBundlePath = caBundle;
    if (typeof verifyTLS === 'boolean') cfg.verifyTLS = verifyTLS;
    if (typeof startTLS === 'boolean') cfg.startTLS = startTLS;
    if (typeof useSSL === 'boolean') cfg.useSSL = useSSL;
    if (typeof debugCurl === 'boolean') cfg.debugCurl = debugCurl;
    return cfg;
  }

  function resolveEnv() {
    return (typeof env === 'object' && env) || {};
  }

  function parseLimit(value, fallback) {
    if (value === undefined || value === null || value === '') return fallback;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    return Math.floor(n);
  }

  function parseFlag(v, fallback) {
    if (v === undefined || v === null) return fallback;
    const s = String(v).toLowerCase();
    if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true;
    if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false;
    return fallback;
  }

  async function pollMailbox(opts) {
    const envObj = resolveEnv();
    const mailbox =
      (opts && opts.mailbox) ||
      envObj.mailIssueMailbox ||
      envObj.mailbox ||
      'INBOX';
    const search = (opts && opts.search) || envObj.mailIssueSearch || envObj.imapSearch || 'UNSEEN';
    const limit = parseLimit(
      (opts && opts.limit) ?? envObj.mailIssueLimit ?? envObj.imapLimit,
      5
    );
    const server = (opts && opts.server) || sys.env.get('imap.server', { required: true, default: envObj.imapServer });
    const username = (opts && opts.username) || sys.env.get('imap.user', { required: true, default: envObj.imapUser });
    const password = (opts && opts.password) || sys.env.get('imap.pass', { required: true, default: envObj.imapPass });
    const ssl = opts && typeof opts.ssl === 'boolean' ? !!opts.ssl : true;
    const verifyTLS = opts && typeof opts.verifyTLS === 'boolean'
      ? !!opts.verifyTLS
      : (typeof envObj.imapVerifyTLS === 'boolean' ? envObj.imapVerifyTLS : true);
    const debugCurl = opts && typeof opts.debugCurl === 'boolean'
      ? !!opts.debugCurl
      : parseFlag(envObj.imapDebug, false);

    if (!server || !username || !password) {
      console.error('mail.checkInbox: missing IMAP credentials');
      return { mailbox, list: [] };
    }

    const commit = opts && typeof opts.commit === 'boolean' ? !!opts.commit : true;
    const cfg = { server, username, password, ssl, mailbox, search, limit, verifyTLS, debugCurl, commit };
    const accountLabel = username ? String(username) : 'unknown';
    const mailboxLabel = mailbox || 'INBOX';
    const msgs = await imap.poll(cfg).catch((e) => {
      console.error('IMAP poll failed:', (e && (e.message || e)) || 'unknown');
      return [];
    });
    const list = Array.isArray(msgs) ? msgs : [];
    if (!list.length) {
      log.info('IMAP: no new emails (mail)', `[${accountLabel} ${mailboxLabel}]`);
    } else {
      log.info('IMAP:', list.length, 'new email(s)', `[${accountLabel} ${mailboxLabel}]`);
    }
    return { mailbox, list };
  }

  async function checkInbox(opts) {
    const { list } = await pollMailbox(opts);
    if (!list.length) return [];
    return processDocuments(list, opts);
  }

  function normalizeAttachment(att, opts) {
    if (!att || typeof att !== 'object') return {};
    const out = {
      filename: String(att.filename || ''),
      contentType: att.contentType ? String(att.contentType) : undefined,
      size: att.size != null ? Number(att.size) : undefined,
    };
    if (opts && opts.includeAttachmentData && att.dataBase64) {
      out.dataBase64 = att.dataBase64;
    }
    return out;
  }

  function normalizeMessage(m, mailbox, opts) {
    const headers = (m && typeof m.headers === 'object') ? m.headers : {};
    const subject = trimString(
      headers.Subject || headers.subject || m.subject || m.Subject || ''
    );
    const from = trimString(
      headers.From || headers.from || m.from || m.From || ''
    );
    const to = trimString(
      headers.To || headers.to || m.to || m.To || ''
    );
    const cc = trimString(
      headers.Cc || headers.cc || m.cc || m.Cc || ''
    );
    const date =
      trimString(headers.Date || headers.date || m.date || m.Date) || undefined;
    const textRaw = trimString(m && m.text);
    const bodyRaw = trimString(m && m.body);
    const htmlRaw = trimString(m && m.html);
    const baseTextRaw = textRaw || bodyRaw;
    const decodedText = trimString(decodeMailContent(baseTextRaw));
    const decodedHtml = trimString(decodeMailContent(htmlRaw));
    const baseBody = decodedText || decodedHtml;
    const attachments = Array.isArray(m && m.attachments) ? m.attachments : [];
    return {
      uid: m && m.uid,
      subject: subject || '(no subject)',
      from: from || 'unknown',
      to,
      cc,
      date,
      mailbox,
      text: decodedText,
      html: decodedHtml,
      body: baseBody,
      headers,
      attachments: attachments.map((a) => normalizeAttachment(a, opts)),
    };
  }

  async function fetchMessages(opts) {
    const { mailbox, list } = await pollMailbox(opts);
    if (!list.length) return [];
    return list.map((msg) => normalizeMessage(msg, mailbox, opts));
  }

  async function send(opts) {
    if (!opts || typeof opts !== 'object') {
      throw new Error('mail.send expects an options object');
    }
    if (!opts.to) {
      throw new Error('mail.send requires "to"');
    }
    let templateSpec = opts.template;
    if (templateSpec && opts.templateVars && typeof opts.templateVars === 'object') {
      templateSpec = Object.assign({}, templateSpec, {
        vars: Object.assign({}, templateSpec.vars || {}, opts.templateVars),
      });
    }
    const templateResult = templateSpec ? await renderTemplate(templateSpec) : null;
    const payload = {
      to: opts.to,
      subject: toMailString(pickFirstDefined(templateResult && templateResult.subject, opts.subject, '')),
      text: toMailString(pickFirstDefined(templateResult && templateResult.text, opts.text, '')),
      html: toMailString(pickFirstDefined(templateResult && templateResult.html, opts.html, '')),
    };
    // Prefer env overrides if available
    const cfg = (typeof env === 'object' && env) || {};
    const envFrom = pickField(cfg, ['smtp.mailFrom', 'mailFrom']);
    payload.from = toMailString(
      pickFirstDefined(templateResult && templateResult.from, opts.from, envFrom),
      undefined
    );
    payload.cc = opts.cc;
    payload.bcc = opts.bcc;
    const smtpConfig = deriveSmtpConfig(opts, cfg);
    if (smtpConfig) payload.smtp = smtpConfig;
    else throw new Error('mail.send requires SMTP credentials (opts.smtp or smtp.server)');
    return sys.mail.send(payload);
  }

  module.exports = { checkInbox, processDocuments, fetchMessages, send };
})();
