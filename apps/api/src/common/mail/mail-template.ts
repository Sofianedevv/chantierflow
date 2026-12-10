export interface TelioEmail {
  badge: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  steps?: string[];
  cta?: { label: string; url: string };
  notes: string[];
  signature?: string;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const p = (s: string, style = 'margin:0 0 16px;font-size:15px;line-height:24px;color:#334155') => `<p style="${style}">${escapeHtml(s)}</p>`;

/** Habillage Telio (tables + CSS inline pour les clients mail) et version texte, issus du même contenu. Toute variable est échappée ici. */
export function renderTelioEmail({ badge, title, greeting, paragraphs, steps, cta, notes, signature = "L'équipe Telio" }: TelioEmail) {
  const text = [
    greeting,
    '',
    ...paragraphs.flatMap((s) => [s, '']),
    ...(steps ? [...steps.map((s, i) => `${i + 1}. ${s}`), ''] : []),
    ...(cta ? [`${cta.label} : ${cta.url}`, ''] : []),
    ...notes.flatMap((s) => [s, '']),
    signature,
  ].join('\n');

  const stepsHtml = steps
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px">${steps
        .map((s, i) => `<tr><td style="padding:0 12px 10px 0;vertical-align:top"><span style="display:inline-block;width:24px;height:24px;line-height:24px;border-radius:12px;background:#FEF3C7;color:#B45309;font-size:13px;font-weight:700;text-align:center">${i + 1}</span></td><td style="padding:2px 0 10px;font-size:15px;line-height:22px;color:#334155">${escapeHtml(s)}</td></tr>`)
        .join('')}</table>`
    : '';
  const url = cta && escapeHtml(cta.url);
  const ctaHtml = cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:8px;background:#2563EB"><a href="${url}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:8px">${escapeHtml(cta.label)}</a></td></tr></table>` +
      `<p style="margin:0 0 8px;font-size:13px;line-height:20px;color:#64748B">Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :</p><p style="margin:0 0 8px;font-size:13px;line-height:20px;word-break:break-all"><a href="${url}" style="color:#2563EB">${url}</a></p>`
    : '';

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background:#F8FAFC;font-family:${font}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F8FAFC"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 20px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td style="font-size:22px;font-weight:700;letter-spacing:-0.5px;color:#0F172A"><span style="display:inline-block;width:32px;height:32px;line-height:32px;border-radius:8px;background:#2563EB;color:#FFFFFF;font-size:16px;text-align:center;vertical-align:middle;margin-right:8px">T</span>Telio<span style="color:#D97706">.</span></td>
<td align="right"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#EFF6FF;color:#1D4ED8;font-size:12px;font-weight:600">${escapeHtml(badge)}</span></td>
</tr></table></td></tr>
<tr><td style="background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;padding:32px">
<h1 style="margin:0 0 20px;font-size:22px;line-height:30px;font-weight:700;color:#0F172A">${escapeHtml(title)}</h1>
${p(greeting)}${paragraphs.map((s) => p(s)).join('')}${stepsHtml}${ctaHtml}
</td></tr>
<tr><td style="padding:20px 8px 0">${notes.map((s) => p(s, 'margin:0 0 8px;font-size:13px;line-height:20px;color:#64748B')).join('')}${p(signature, 'margin:16px 0 0;font-size:13px;font-weight:600;color:#475569')}</td></tr>
</table></td></tr></table></body></html>`;

  return { html, text };
}
