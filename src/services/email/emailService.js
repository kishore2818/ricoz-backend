const nodemailer = require('nodemailer');
const config = require('../../config/env');

const recentDispatches = [];

function createTransporter() {
  if (config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASS) {
    return {
      mode: 'smtp',
      transporter: nodemailer.createTransport({
        host: config.SMTP_HOST,
        port: config.SMTP_PORT,
        secure: config.SMTP_PORT === 465,
        auth: {
          user: config.SMTP_USER,
          pass: config.SMTP_PASS
        }
      })
    };
  }

  // Fallback JSON transport for local dev / test environments without SMTP credentials
  return {
    mode: 'preview',
    transporter: nodemailer.createTransport({
      jsonTransport: true
    })
  };
}

async function sendMail({ to, subject, html, text, eventType }) {
  if (!to || (Array.isArray(to) && to.length === 0)) {
    return { sent: false, reason: 'No recipients' };
  }

  const { mode, transporter } = createTransporter();
  const recipients = Array.isArray(to) ? to.join(', ') : to;

  try {
    const info = await transporter.sendMail({
      from: config.SMTP_FROM,
      to: recipients,
      subject,
      text,
      html
    });

    const record = {
      eventType,
      to: recipients,
      subject,
      mode,
      messageId: info.messageId,
      sentAt: new Date().toISOString()
    };

    recentDispatches.unshift(record);
    if (recentDispatches.length > 50) recentDispatches.pop();

    if (config.NODE_ENV !== 'test') {
      console.log(`[EmailService:${mode}] ${eventType} -> ${recipients} | Subject: "${subject}"`);
    }

    return { sent: true, ...record };
  } catch (err) {
    console.error(`[EmailService Error] Failed to send ${eventType}:`, err.message);
    return { sent: false, error: err.message };
  }
}

async function sendAdminNewRegistrationAlert({ applicant, adminEmails }) {
  const reviewUrl = `${config.APP_URL}/users`;
  const subject = `[Ricoz PE] Approval Required: New ${applicant.role} Registration (${applicant.name})`;
  const text = `A new ${applicant.role} account has been registered and requires Administrator signoff.\n\nName: ${applicant.name}\nEmail: ${applicant.email}\nRole: ${applicant.role}\nDepartment: ${applicant.department || 'Private Equity Investment & IR'}\n\nReview & Approve at: ${reviewUrl}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
      <h2 style="color: #0f172a; margin-top: 0;">Administrator Signoff Required</h2>
      <p style="color: #475569; font-size: 14px;">A new user has registered for the Ricoz PE LP Reporting Portal and is awaiting your approval.</p>
      <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 16px 0; font-size: 13px;">
        <p style="margin: 4px 0;"><strong>Name:</strong> ${applicant.name}</p>
        <p style="margin: 4px 0;"><strong>Email:</strong> ${applicant.email}</p>
        <p style="margin: 4px 0;"><strong>Requested Role:</strong> ${applicant.role}</p>
        <p style="margin: 4px 0;"><strong>Department:</strong> ${applicant.department || 'Private Equity Investment & IR'}</p>
      </div>
      <a href="${reviewUrl}" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 8px; font-weight: bold; font-size: 13px;">Review Pending Queue</a>
    </div>
  `;

  return sendMail({
    to: adminEmails,
    subject,
    text,
    html,
    eventType: 'ADMIN_REGISTRATION_ALERT'
  });
}

async function sendUserApprovalEmail({ user, approvedByName }) {
  const loginUrl = `${config.APP_URL}/login`;
  const subject = `[Ricoz PE] Your ${user.role} Account Has Been Approved`;
  const text = `Hello ${user.name},\n\nYour ${user.role} account for Ricoz PE LP Reporting Portal has been approved by ${approvedByName || 'an Administrator'}.\n\nYou can now sign in at: ${loginUrl}`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
      <h2 style="color: #059669; margin-top: 0;">Account Approved &amp; Activated</h2>
      <p style="color: #475569; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
      <p style="color: #475569; font-size: 14px;">Your requested <strong>${user.role}</strong> access has been verified and approved by ${approvedByName || 'an Executive Administrator'}.</p>
      <a href="${loginUrl}" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; padding: 10px 20px; border-radius: 8px; font-weight: bold; font-size: 13px; margin-top: 12px;">Sign In to Portal</a>
    </div>
  `;

  return sendMail({
    to: user.email,
    subject,
    text,
    html,
    eventType: 'USER_APPROVED'
  });
}

async function sendUserRejectionEmail({ user, rejectedByName }) {
  const subject = `[Ricoz PE] Account Registration Update`;
  const text = `Hello ${user.name},\n\nYour registration request for the ${user.role} role was declined by ${rejectedByName || 'an Administrator'}. Please contact your Fund Administrator if you believe this is an error.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px;">
      <h2 style="color: #e11d48; margin-top: 0;">Registration Request Declined</h2>
      <p style="color: #475569; font-size: 14px;">Hello <strong>${user.name}</strong>,</p>
      <p style="color: #475569; font-size: 14px;">Your request for <strong>${user.role}</strong> access was declined by ${rejectedByName || 'an Executive Administrator'}. Please reach out to your Fund Administrator for further assistance.</p>
    </div>
  `;

  return sendMail({
    to: user.email,
    subject,
    text,
    html,
    eventType: 'USER_REJECTED'
  });
}

function getRecentDispatches() {
  return [...recentDispatches];
}

module.exports = {
  sendAdminNewRegistrationAlert,
  sendUserApprovalEmail,
  sendUserRejectionEmail,
  getRecentDispatches
};
