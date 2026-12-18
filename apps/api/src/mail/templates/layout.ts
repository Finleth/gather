type EmailContent = {
  title: string;
  body: string;
  action?: { label: string; url: string };
  note?: string;
};

const footer = 'Made for teams that serve together.';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export function renderEmailLayout({ title, body, action, note }: EmailContent) {
  const text = [title, body, action && `${action.label}: ${action.url}`, note, `Gather\n${footer}`]
    .filter(Boolean).join('\n\n');

  const actionUrl = action && escapeHtml(action.url);
  const actionHtml = action && `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0;">
      <tr><td bgcolor="#345d4b" style="border-radius:8px;">
        <a href="${actionUrl}" style="display:inline-block;padding:13px 24px;color:#ffffff;font:700 15px/22px Arial,sans-serif;text-decoration:none;border:1px solid #345d4b;border-radius:8px;">${escapeHtml(action.label)}</a>
      </td></tr>
    </table>`;
  const fallbackHtml = action && `
    <p style="margin:24px 0 0;color:#607068;font-size:13px;line-height:20px;">If the button doesn’t work, copy and paste this link into your browser:<br>
      <a href="${actionUrl}" style="color:#345d4b;text-decoration:underline;word-break:break-all;overflow-wrap:anywhere;">${actionUrl}</a>
    </p>`;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)}</title></head>
<body style="margin:0;padding:0;background-color:#f6f7f3;font-family:Arial,sans-serif;color:#243c31;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f6f7f3">
    <tr><td align="center" style="padding:32px 12px;">
      <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#ffffff" style="max-width:560px;border:1px solid #e2e8df;border-radius:16px;overflow:hidden;">
        <tr><td bgcolor="#e7eee3" style="padding:24px 28px;border-radius:15px 15px 0 0;">
          <span style="font:800 26px/32px Arial,sans-serif;color:#243c31;letter-spacing:-1px;">gather<span style="color:#b77b5c;">.</span></span>
        </td></tr>
        <tr><td style="padding:32px 28px;">
          <h1 style="margin:0 0 16px;color:#243c31;font:700 28px/35px Arial,sans-serif;letter-spacing:-0.6px;">${escapeHtml(title)}</h1>
          <p style="margin:0;color:#345043;font-size:16px;line-height:25px;">${escapeHtml(body)}</p>
          ${actionHtml ?? ''}
          ${note ? `<p style="margin:20px 0 0;color:#607068;font-size:14px;line-height:22px;">${escapeHtml(note)}</p>` : ''}
          ${fallbackHtml ?? ''}
        </td></tr>
        <tr><td style="padding:20px 28px;border-top:1px solid #e9ede8;color:#607068;font-size:13px;line-height:20px;">${footer}</td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;

  return { html, text };
}
