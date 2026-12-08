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

const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildContactEmail({ name, email, message }) {
  const safeName = escapeHtml(name);
  const safeEmail = escapeHtml(email || 'Non fourni');
  const safeMessage = escapeHtml(message).replace(/\n/g, '<br>');
  const hasEmail = !!(email && validEmail(email));
  const replySubject = encodeURIComponent('Re: Votre message sur CinéScope');
  const replyBody = encodeURIComponent('Bonjour ' + name + ',\n\nMerci pour votre message sur CinéScope.\n\n---\nVotre message :\n' + message);
  const replyHref = hasEmail ? ('mailto:' + email + '?subject=' + replySubject + '&body=' + replyBody) : '';
  const safeReplyHref = escapeHtml(replyHref);

  const subject = 'Nouveau message CinéScope — ' + name;
  const text = [
    'Nouveau message depuis le site CinéScope',
    '',
    'Nom: ' + name,
    'Email: ' + (email || 'Non fourni'),
    '',
    'Message:',
    message,
    '',
    hasEmail ? ('Répondre : ' + replyHref) : 'Aucun email fourni pour répondre.',
  ].join('\n');

  const replyButton = hasEmail
    ? '\n                    <tr>\n                      <td style="padding:8px 0 0 0;">\n                        <a href="' + safeReplyHref + '" style="display:inline-block;background:#E11D48;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:14px 22px;border-radius:10px;">\n                          Répondre à ' + safeName + '\n                        </a>\n                      </td>\n                    </tr>\n                    <tr>\n                      <td style="padding:14px 0 0 0;font-size:12px;line-height:1.7;color:#94a3b8;">\n                        Si le bouton ne fonctionne pas, répondez directement à : <a href="mailto:' + safeEmail + '" style="color:#fda4af;text-decoration:underline;">' + safeEmail + '</a>\n                      </td>\n                    </tr>'
    : '\n                    <tr>\n                      <td style="padding:10px 0 0 0;font-size:13px;line-height:1.7;color:#94a3b8;">\n                        Aucun email n\'a été fourni par l\'expéditeur, vous ne pouvez pas répondre directement.\n                      </td>\n                    </tr>';

  const html = '<!doctype html>\n'
    + '<html lang="fr">\n'
    + '  <body style="margin:0;padding:0;background:#0b0b10;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">\n'
    + '    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b10;padding:24px 12px;">\n'
    + '      <tr>\n'
    + '        <td align="center">\n'
    + '          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#14141a;border:1px solid #2a2a35;border-radius:14px;overflow:hidden;">\n'
    + '            <tr>\n'
    + '              <td style="padding:28px 28px 18px 28px;background:linear-gradient(135deg,#1a1020,#14141a);border-bottom:1px solid #2a2a35;">\n'
    + '                <p style="margin:0 0 8px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#fb7185;font-weight:700;">CinéScope</p>\n'
    + '                <h1 style="margin:0;font-size:24px;line-height:1.3;color:#ffffff;">Nouveau message de contact</h1>\n'
    + '                <p style="margin:10px 0 0 0;font-size:14px;line-height:1.7;color:#cbd5e1;">Vous avez reçu un message depuis le formulaire du site.</p>\n'
    + '              </td>\n'
    + '            </tr>\n'
    + '            <tr>\n'
    + '              <td style="padding:24px 28px;">\n'
    + '                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.7;">\n'
    + '                  <tr>\n'
    + '                    <td style="padding:10px 0;color:#94a3b8;width:120px;vertical-align:top;">Nom</td>\n'
    + '                    <td style="padding:10px 0;color:#f8fafc;font-weight:600;">' + safeName + '</td>\n'
    + '                  </tr>\n'
    + '                  <tr>\n'
    + '                    <td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Email</td>\n'
    + '                    <td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">' + safeEmail + '</td>\n'
    + '                  </tr>\n'
    + '                  <tr>\n'
    + '                    <td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Message</td>\n'
    + '                    <td style="padding:10px 0;color:#e2e8f0;border-top:1px solid #23232d;">' + safeMessage + '</td>\n'
    + '                  </tr>\n'
    + replyButton + '\n'
    + '                </table>\n'
    + '              </td>\n'
    + '            </tr>\n'
    + '            <tr>\n'
    + '              <td style="padding:18px 28px 26px 28px;border-top:1px solid #2a2a35;">\n'
    + '                <p style="margin:0;font-size:12px;line-height:1.7;color:#94a3b8;">Envoyé depuis CinéScope (créé par Abdy Mohameden).</p>\n'
    + '              </td>\n'
    + '            </tr>\n'
    + '          </table>\n'
    + '        </td>\n'
    + '      </tr>\n'
    + '    </table>\n'
    + '  </body>\n'
    + '</html>';

  return { subject, text, html };
}

app.post('/api/contact', async (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim();
  const message = String(req.body?.message || '').trim();

  if (!name || !message) {
    return res.status(400).json({ ok: false, message: 'Le nom et le message sont requis.' });
  }
  if (email && !validEmail(email)) {
    return res.status(400).json({ ok: false, message: 'Veuillez entrer un email valide.' });
  }
  if (name.length > 120 || email.length > 190 || message.length > 2000) {
    return res.status(400).json({ ok: false, message: 'Un des champs est trop long.' });
  }

  if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
    return res.status(500).json({
      ok: false,
      message: "Configuration email manquante. Ajoutez GMAIL_USER et GMAIL_APP_PASSWORD dans le fichier .env.",
    });
  }

  const template = buildContactEmail({ name, email, message });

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
