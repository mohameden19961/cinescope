require('dotenv').config();

const express = require('express');
const nodemailer = require('nodemailer');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname)));

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.GMAIL_USER,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

const fs = require('fs');

const DATA_DIR = path.join(__dirname, 'data');
const MESSAGES_FILE = path.join(DATA_DIR, 'messages.json');

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
const TYPE_LABELS = {
  bug: 'Signaler un bug',
  suggestion: 'Suggestion',
  content_error: 'Erreur de contenu',
  question: 'Question',
  review: 'Avis sur le site',
  other: 'Autre demande',
};

function ensureMessagesStore() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(MESSAGES_FILE)) fs.writeFileSync(MESSAGES_FILE, '[]', 'utf8');
}

function readMessages() {
  ensureMessagesStore();
  try {
    const raw = fs.readFileSync(MESSAGES_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch (_) {
    return [];
  }
}

function saveMessage(entry) {
  const messages = readMessages();
  messages.unshift(entry);
  const trimmed = messages.slice(0, 500);
  fs.writeFileSync(MESSAGES_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  return entry;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildContactEmail(payload) {
  const name = payload.name || 'Anonyme';
  const email = payload.email || '';
  const message = payload.message || '';
  const typeLabel = payload.typeLabel || 'Message';
  const subjectLine = payload.subject || '(Sans objet)';
  const page = payload.page || 'Non précisée';
  const extra = payload.extra || '';

  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email || 'Non fourni');
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');
  const safeType = escapeHtml(typeLabel);
  const safeSubject = escapeHtml(subjectLine);
  const safePage = escapeHtml(page);
  const safeExtra = escapeHtml(extra).replace(/\n/g, '<br>');
  const hasEmail = !!(email && validEmail(email));
  const replySubject = encodeURIComponent('Re: ' + subjectLine + ' — CinéScope');
  const replyBody = encodeURIComponent('Bonjour ' + name + ',\n\nMerci pour ton message sur CinéScope.\n\n---\nTon message :\n' + message);
  const replyHref = hasEmail ? ('mailto:' + email + '?subject=' + replySubject + '&body=' + replyBody) : '';
  const safeReplyHref = escapeHtml(replyHref);

  const subject = '[CinéScope] ' + typeLabel + ' — ' + subjectLine;
  const text = [
    'Nouveau message CinéScope',
    '',
    'Type : ' + typeLabel,
    'Objet : ' + subjectLine,
    'Page concernée : ' + page,
    extra ? 'Détail complémentaire : ' + extra : '',
    '',
    'Nom : ' + name,
    'Email : ' + (email || 'Non fourni'),
    '',
    'Message :',
    message,
    '',
    hasEmail ? ('Répondre : ' + replyHref) : 'Aucun email fourni pour répondre.',
  ].filter(Boolean).join('\n');

  const replyButton = hasEmail
    ? '\n                    <tr>\n                      <td style="padding:18px 0 0 0;">\n                        <a href="' + safeReplyHref + '" style="display:inline-block;background:#E11D48;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:14px 22px;border-radius:10px;">Répondre à ' + safeName + '</a>\n                      </td>\n                    </tr>\n                    <tr>\n                      <td style="padding:14px 0 0 0;font-size:12px;line-height:1.7;color:#94a3b8;">Si le bouton ne fonctionne pas, répondez directement à : <a href="mailto:' + safeEmail + '" style="color:#fda4af;text-decoration:underline;">' + safeEmail + '</a></td>\n                    </tr>'
    : '\n                    <tr>\n                      <td style="padding:14px 0 0 0;font-size:13px;line-height:1.7;color:#94a3b8;">Aucun email n\'a été fourni par l\'expéditeur.</td>\n                    </tr>';

  const extraRow = extra
    ? '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Détail complémentaire</td><td style="padding:10px 0;color:#e2e8f0;border-top:1px solid #23232d;">' + safeExtra + '</td></tr>'
    : '';

  const html = '<!doctype html><html lang="fr"><body style="margin:0;padding:0;background:#0b0b10;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b10;padding:24px 12px;"><tr><td align="center">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:680px;background:#14141a;border:1px solid #2a2a35;border-radius:14px;overflow:hidden;">'
    + '<tr><td style="padding:28px 28px 18px 28px;background:linear-gradient(135deg,#1a1020,#14141a);border-bottom:1px solid #2a2a35;">'
    + '<p style="margin:0 0 8px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#fb7185;font-weight:700;">CinéScope — Feedback</p>'
    + '<h1 style="margin:0;font-size:24px;line-height:1.3;color:#ffffff;">' + safeType + '</h1>'
    + '<p style="margin:10px 0 0 0;font-size:14px;line-height:1.7;color:#cbd5e1;">' + safeSubject + '</p>'
    + '</td></tr>'
    + '<tr><td style="padding:24px 28px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.7;">'
    + '<tr><td style="padding:10px 0;color:#94a3b8;width:170px;vertical-align:top;">Type</td><td style="padding:10px 0;color:#f8fafc;font-weight:600;">' + safeType + '</td></tr>'
    + '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Objet</td><td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">' + safeSubject + '</td></tr>'
    + '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Page concernée</td><td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">' + safePage + '</td></tr>'
    + extraRow
    + '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Nom</td><td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">' + safeName + '</td></tr>'
    + '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Email</td><td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">' + (hasEmail ? ('<a href="mailto:' + safeEmail + '" style="color:#fda4af;">' + safeEmail + '</a>') : 'Non fourni') + '</td></tr>'
    + '<tr><td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Description</td><td style="padding:10px 0;color:#e2e8f0;border-top:1px solid #23232d;">' + safeMessage + '</td></tr>'
    + replyButton
    + '</table></td></tr>'
    + '<tr><td style="padding:18px 28px 26px 28px;border-top:1px solid #2a2a35;"><p style="margin:0;font-size:12px;line-height:1.7;color:#94a3b8;">Envoyé depuis CinéScope (créé par Abdy Mohameden).</p></td></tr>'
    + '</table></td></tr></table></body></html>';

  return { subject, text, html };
}

app.post('/api/contact', async (req, res) => {
  const type = String(req.body?.type || 'other').trim();
  const typeLabel = TYPE_LABELS[type] || TYPE_LABELS.other;
  const subjectLine = String(req.body?.subject || '').trim();
  const page = String(req.body?.page || '').trim();
  const extra = String(req.body?.extra || '').trim();
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim();
  const message = String(req.body?.message || '').trim();

  if (!name || !subjectLine || !message) {
    return res.status(400).json({ ok: false, message: "Le nom, l'objet et la description sont requis." });
  }
  if (email && !validEmail(email)) {
    return res.status(400).json({ ok: false, message: 'Veuillez entrer un email valide.' });
  }
  if (
    name.length > 120 ||
    email.length > 190 ||
    subjectLine.length > 180 ||
    page.length > 200 ||
    extra.length > 2000 ||
    message.length > 4000
  ) {
    return res.status(400).json({ ok: false, message: 'Un des champs est trop long.' });
  }

  const payload = {
    type,
    typeLabel,
    subject: subjectLine,
    page: page || 'Non précisée',
    extra,
    name,
    email,
    message,
    createdAt: new Date().toISOString(),
  };

  try {
    saveMessage(payload);
  } catch (error) {
    console.error('Message save failed:', error.message);
  }

  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    return res.status(500).json({
      ok: false,
      message: "Configuration email manquante. Ajoutez GMAIL_USER et GMAIL_APP_PASSWORD dans le fichier .env.",
    });
  }

  const template = buildContactEmail(payload);

  try {
    await transporter.sendMail({
      from: `"CinéScope" <${process.env.GMAIL_USER}>`,
      to: process.env.GMAIL_USER,
      replyTo: email || undefined,
      subject: template.subject,
      text: template.text,
      html: template.html,
    });

    return res.json({ ok: true, message: 'Message envoyé avec succès. Merci !' });
  } catch (error) {
    console.error('Contact mail failed:', error.message);
    return res.status(502).json({
      ok: false,
      message: "L'envoi a échoué. Vérifiez la configuration Gmail/Nodemailer puis réessayez.",
    });
  }
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Simple admin endpoint (protected by ADMIN_TOKEN in .env)
app.get('/api/messages', (req, res) => {
  const token = String(req.query.token || req.headers['x-admin-token'] || '');
  const adminToken = String(process.env.ADMIN_TOKEN || '').trim();
  if (!adminToken || token !== adminToken) {
    return res.status(401).json({ ok: false, message: 'Non autorisé.' });
  }
  const messages = readMessages();
  return res.json({ ok: true, count: messages.length, messages });
});

app.use((error, _req, res, _next) => {
  if (error instanceof SyntaxError && 'body' in error) {
    return res.status(400).json({ ok: false, message: 'Format de requête invalide.' });
  }
  console.error('Unexpected error:', error.message);
  return res.status(500).json({ ok: false, message: 'Une erreur est survenue.' });
});

app.listen(PORT, () => {
  console.log(`CineScope running at http://localhost:${PORT}`);
});
