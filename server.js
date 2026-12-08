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

  const subject = `Nouveau message CinéScope — ${name}`;
  const text = [
    'Nouveau message depuis le site CinéScope',
    '',
    `Nom: ${name}`,
    `Email: ${email || 'Non fourni'}`,
    '',
    'Message:',
    message,
  ].join('\n');

  const html = `<!doctype html>
<html lang="fr">
  <body style="margin:0;padding:0;background:#0b0b10;font-family:Arial,Helvetica,sans-serif;color:#f8fafc;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#0b0b10;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#14141a;border:1px solid #2a2a35;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:28px 28px 18px 28px;background:linear-gradient(135deg,#1a1020,#14141a);border-bottom:1px solid #2a2a35;">
                <p style="margin:0 0 8px 0;font-size:12px;letter-spacing:1.2px;text-transform:uppercase;color:#fb7185;font-weight:700;">CinéScope</p>
                <h1 style="margin:0;font-size:24px;line-height:1.3;color:#ffffff;">Nouveau message de contact</h1>
                <p style="margin:10px 0 0 0;font-size:14px;line-height:1.7;color:#cbd5e1;">Vous avez reçu un message depuis le formulaire du site.</p>
              </td>
            </tr>
            <tr>
              <td style="padding:24px 28px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px;line-height:1.7;">
                  <tr>
                    <td style="padding:10px 0;color:#94a3b8;width:120px;vertical-align:top;">Nom</td>
                    <td style="padding:10px 0;color:#f8fafc;font-weight:600;">${safeName}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Email</td>
                    <td style="padding:10px 0;color:#f8fafc;border-top:1px solid #23232d;">${safeEmail}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 0;color:#94a3b8;vertical-align:top;border-top:1px solid #23232d;">Message</td>
                    <td style="padding:10px 0;color:#e2e8f0;border-top:1px solid #23232d;">${safeMessage}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 26px 28px;border-top:1px solid #2a2a35;">
                <p style="margin:0;font-size:12px;line-height:1.7;color:#94a3b8;">Envoyé depuis CinéScope (créé par Abdy Mohameden).</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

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
