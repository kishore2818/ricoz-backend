const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_governance_2026';

const app = require('../src/app');
const User = require('../src/models/User');
const AuditLog = require('../src/models/AuditLog');
const emailService = require('../src/services/email/emailService');

let mongoServer;
let server;
let baseUrl;

async function request(path, { method = 'GET', body = null, token = null } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json();
  return { status: res.status, data };
}

test.before(async () => {
  mongoServer = await MongoMemoryServer.create();
  await mongoose.connect(mongoServer.getUri());
  await new Promise((resolve) => {
    server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      baseUrl = `http://127.0.0.1:${port}/api`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});

test('End-to-End Security & Governance: Email Alerts, Admin Approval Gate, RBAC, and Audit Logs', async () => {
  // 1. Seed Admin, approved Analyst, and approved Reviewer
  await User.create([
    {
      name: 'Sarah Admin',
      email: 'admin@apexpe.com',
      password: 'Password123!',
      role: 'Admin',
      isApproved: true,
      approvalStatus: 'Approved'
    },
    {
      name: 'Marcus Analyst',
      email: 'analyst@apexpe.com',
      password: 'Password123!',
      role: 'Analyst',
      isApproved: true,
      approvalStatus: 'Approved'
    },
    {
      name: 'Elena Reviewer',
      email: 'reviewer@apexpe.com',
      password: 'Password123!',
      role: 'Reviewer',
      isApproved: true,
      approvalStatus: 'Approved'
    }
  ]);

  // 2. Public registration of a new Analyst -> Pending + Email alert to Admin + AuditLog
  const regRes = await request('/auth/register', {
    method: 'POST',
    body: {
      name: 'Alex Pending',
      email: 'alex.pending@apexpe.com',
      password: 'Password123!',
      role: 'Analyst'
    }
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.data.requiresApproval, true);
  assert.equal(regRes.data.data.token, null);
  assert.equal(regRes.data.data.user.approvalStatus, 'Pending');
  assert.equal(regRes.data.data.notification.sent, true);
  assert.equal(regRes.data.data.notification.eventType, 'ADMIN_REGISTRATION_ALERT');
  assert.match(regRes.data.data.notification.to, /admin@apexpe\.com/);

  const pendingUserId = regRes.data.data.user.id;

  // 3. Unapproved Analyst cannot log in
  const blockedLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'alex.pending@apexpe.com', password: 'Password123!' }
  });
  assert.equal(blockedLogin.status, 403);
  assert.match(blockedLogin.data.message, /pending Administrator approval/i);

  // 4. Login as Admin, Analyst, Reviewer
  const adminLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'admin@apexpe.com', password: 'Password123!' }
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.data.token;

  const analystLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'analyst@apexpe.com', password: 'Password123!' }
  });
  assert.equal(analystLogin.status, 200);
  const analystToken = analystLogin.data.data.token;

  const reviewerLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'reviewer@apexpe.com', password: 'Password123!' }
  });
  assert.equal(reviewerLogin.status, 200);
  const reviewerToken = reviewerLogin.data.data.token;

  // 5. RBAC enforcement checks
  const unauthAudit = await request('/audit-logs');
  assert.equal(unauthAudit.status, 401);

  const analystAudit = await request('/audit-logs', { token: analystToken });
  assert.equal(analystAudit.status, 403);

  const analystUsers = await request('/auth/users', { token: analystToken });
  assert.equal(analystUsers.status, 403);

  const reviewerAudit = await request('/audit-logs', { token: reviewerToken });
  assert.equal(reviewerAudit.status, 200);

  const reviewerApproveAttempt = await request(`/auth/users/${pendingUserId}/approve`, {
    method: 'PUT',
    token: reviewerToken
  });
  assert.equal(reviewerApproveAttempt.status, 403);

  // 6. Admin approves pending Analyst -> User activated + Approval email + AuditLog
  const approveRes = await request(`/auth/users/${pendingUserId}/approve`, {
    method: 'PUT',
    token: adminToken
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.data.isApproved, true);
  assert.equal(approveRes.data.data.approvalStatus, 'Approved');
  assert.equal(approveRes.data.data.notification.sent, true);
  assert.equal(approveRes.data.data.notification.eventType, 'USER_APPROVED');
  assert.equal(approveRes.data.data.notification.to, 'alex.pending@apexpe.com');

  // 7. Newly approved Analyst can now log in
  const approvedLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'alex.pending@apexpe.com', password: 'Password123!' }
  });
  assert.equal(approvedLogin.status, 200);
  assert.ok(approvedLogin.data.data.token);

  // 8. Public registration of a Reviewer -> Admin rejects -> Rejection email + Login blocked
  const revRegRes = await request('/auth/register', {
    method: 'POST',
    body: {
      name: 'Sam Rejected',
      email: 'sam.rejected@apexpe.com',
      password: 'Password123!',
      role: 'Reviewer'
    }
  });
  assert.equal(revRegRes.status, 201);
  const rejectedUserId = revRegRes.data.data.user.id;

  const rejectRes = await request(`/auth/users/${rejectedUserId}/reject`, {
    method: 'PUT',
    token: adminToken
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.data.approvalStatus, 'Rejected');
  assert.equal(rejectRes.data.data.notification.sent, true);
  assert.equal(rejectRes.data.data.notification.eventType, 'USER_REJECTED');

  const rejectedLogin = await request('/auth/login', {
    method: 'POST',
    body: { email: 'sam.rejected@apexpe.com', password: 'Password123!' }
  });
  assert.equal(rejectedLogin.status, 403);
  assert.match(rejectedLogin.data.message, /rejected/i);

  // 9. Admin creates a user directly via /auth/register with Admin token -> Auto-approved
  const adminCreateRes = await request('/auth/register', {
    method: 'POST',
    token: adminToken,
    body: {
      name: 'Direct Provisioned',
      email: 'direct@apexpe.com',
      password: 'Password123!',
      role: 'Reviewer'
    }
  });
  assert.equal(adminCreateRes.status, 201);
  assert.equal(adminCreateRes.data.data.requiresApproval, false);
  assert.equal(adminCreateRes.data.data.user.approvalStatus, 'Approved');

  // 10. Verify Audit Logs & Stats endpoints
  const logsRes = await request('/audit-logs', { token: adminToken });
  assert.equal(logsRes.status, 200);
  const actions = logsRes.data.data.map((l) => l.action);
  assert.ok(actions.includes('REGISTER'));
  assert.ok(actions.includes('APPROVE'));
  assert.ok(actions.includes('REJECT'));
  assert.ok(actions.includes('CREATE'));

  const statsRes = await request('/audit-logs/stats', { token: adminToken });
  assert.equal(statsRes.status, 200);
  assert.equal(statsRes.data.data.approvals, 1);
  assert.equal(statsRes.data.data.rejections, 1);
  assert.equal(statsRes.data.data.totalEvents, 5); // 2 REGISTER + 1 APPROVE + 1 REJECT + 1 CREATE

  const dispatches = emailService.getRecentDispatches();
  assert.ok(dispatches.length >= 4);
});
