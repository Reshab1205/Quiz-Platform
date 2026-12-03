import * as fs from 'fs';
import * as path from 'path';
import request from 'supertest';
import ExcelJS from 'exceljs';
import { createE2eApp, TestContext } from './test-helpers';

describe('Auth, Excel Import & Groups (E2E)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createE2eApp();
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('rejects unauthenticated requests, registers, logs in, and locks after 5 failures', async () => {
    const http = ctx.app.getHttpServer();

    await request(http).get('/api/v1/auth/me').expect(401);

    const agent = request.agent(http);
    const reg = await agent
      .post('/api/v1/auth/register')
      .send({
        email: 'teacher.a@quizmaster.test',
        name: 'Teacher A',
        password: 'Password@123',
      })
      .expect(201);
    expect(reg.body.data.teacher.email).toBe('teacher.a@quizmaster.test');

    const me = await agent.get('/api/v1/auth/me').expect(200);
    expect(me.body.data.email).toBe('teacher.a@quizmaster.test');

    // Trigger 5 failed logins -> account lockout
    for (let i = 0; i < 5; i++) {
      await request(http)
        .post('/api/v1/auth/login')
        .send({ email: 'teacher.a@quizmaster.test', password: 'WrongPassword!' })
        .expect(401);
    }

    const lockedRes = await request(http)
      .post('/api/v1/auth/login')
      .send({ email: 'teacher.a@quizmaster.test', password: 'Password@123' })
      .expect(401);
    expect(lockedRes.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('uploads real 150-question Excel, validates, downloads report, confirms quiz, rejects double confirm & invalid files', async () => {
    const http = ctx.app.getHttpServer();
    const agent = request.agent(http);

    await agent
      .post('/api/v1/auth/register')
      .send({
        email: 'excel.teacher@quizmaster.test',
        name: 'Excel Teacher',
        password: 'Password@123',
      })
      .expect(201);

    // Reject .txt renamed to .xlsx
    await agent
      .post('/api/v1/imports')
      .attach('file', Buffer.from('not an excel file'), 'fake.xlsx')
      .expect(400);

    // Upload real fixture
    const fixturePath = path.resolve(
      __dirname,
      './fixtures/CSE_SET_1_150Q_Networking_APIs_OS.xlsx',
    );
    const uploadRes = await agent
      .post('/api/v1/imports')
      .attach('file', fixturePath)
      .expect(201);

    const imp = uploadRes.body.data;
    expect(imp.summary.totalRecords).toBe(150);
    expect(imp.summary.valid).toBe(150);
    expect(imp.summary.invalid).toBe(0);
    expect(imp.summary.totalMarks).toBe(200);
    expect(imp.summary.difficultyDistribution).toEqual({
      Easy: 68,
      Medium: 54,
      Hard: 28,
    });

    // Rows endpoint
    const rowsRes = await agent
      .get(`/api/v1/imports/${imp.id}/rows?status=VALID&page=1&limit=10`)
      .expect(200);
    expect(rowsRes.body.data).toHaveLength(10);
    expect(rowsRes.body.meta.total).toBe(150);

    // Report download is a valid xlsx
    const reportRes = await agent
      .get(`/api/v1/imports/${imp.id}/report`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);

    const reportWb = new ExcelJS.Workbook();
    await reportWb.xlsx.load(reportRes.body as unknown as ExcelJS.Buffer);
    expect(reportWb.worksheets[0].rowCount).toBe(151);

    // Confirm creates quiz with 150 questions & 200 marks
    const confirmRes = await agent
      .post(`/api/v1/imports/${imp.id}/confirm`)
      .send({ title: 'CSE Set 1 Assessment' })
      .expect(200);
    expect(confirmRes.body.data.questionCount).toBe(150);
    expect(confirmRes.body.data.totalMarks).toBe(200);

    // Double confirm -> 409
    await agent
      .post(`/api/v1/imports/${imp.id}/confirm`)
      .send({})
      .expect(409);

    // Verify fixture buffer still exists
    expect(fs.existsSync(fixturePath)).toBe(true);
  });

  it('manages groups, whitespace/multiline emails, duplicate detection, multi-group membership, bulk remove, and soft delete', async () => {
    const http = ctx.app.getHttpServer();
    const agent = request.agent(http);

    await agent
      .post('/api/v1/auth/register')
      .send({
        email: 'group.teacher@quizmaster.test',
        name: 'Group Teacher',
        password: 'Password@123',
      })
      .expect(201);

    // Create group with space-separated + multiline emails + duplicates + invalid
    const createRes = await agent
      .post('/api/v1/groups')
      .send({
        name: 'MERN_BATCH_01',
        description: 'Full stack cohort',
        emails:
          'alice@example.com bob@example.com\nCHARLIE@example.com\talice@example.com bad-email',
      })
      .expect(201);

    const groupId = createRes.body.data.group.id;
    expect(createRes.body.data.group.memberCount).toBe(3);
    expect(createRes.body.data.importStats.invalid).toBe(1);
    expect(createRes.body.data.importStats.duplicates).toBe(1);

    // Email preview detects existing members vs new members
    const previewRes = await agent
      .post('/api/v1/groups/email-preview')
      .send({
        groupId,
        emails: 'bob@example.com dave@example.com eve@example.com dave@example.com invalid@',
      })
      .expect(200);
    expect(previewRes.body.data.existingMembers).toEqual(['bob@example.com']);
    expect(previewRes.body.data.newMembers).toEqual(['dave@example.com', 'eve@example.com']);
    expect(previewRes.body.data.duplicates).toEqual([{ email: 'dave@example.com', count: 2 }]);
    expect(previewRes.body.data.invalid).toHaveLength(1);

    // Bulk add members
    const addRes = await agent
      .post(`/api/v1/groups/${groupId}/members`)
      .send({ emails: 'bob@example.com dave@example.com' })
      .expect(200);
    expect(addRes.body.data).toEqual({
      added: 1,
      alreadyMember: 1,
      invalid: 0,
      duplicates: 0,
    });

    // List members & remove one
    const membersRes = await agent
      .get(`/api/v1/groups/${groupId}/members`)
      .expect(200);
    expect(membersRes.body.data).toHaveLength(4);
    const toRemove = membersRes.body.data.find((m: { email: string }) => m.email === 'dave@example.com');

    await agent
      .post(`/api/v1/groups/${groupId}/members/remove`)
      .send({ memberIds: [toRemove.id] })
      .expect(200);

    const afterRemove = await agent.get(`/api/v1/groups/${groupId}`).expect(200);
    expect(afterRemove.body.data.memberCount).toBe(3);

    // Same student in second group
    const g2 = await agent
      .post('/api/v1/groups')
      .send({
        name: 'REACT_BATCH_01',
        emails: 'alice@example.com frank@example.com',
      })
      .expect(201);
    expect(g2.body.data.group.memberCount).toBe(2);

    // Soft delete group 2
    await agent.delete(`/api/v1/groups/${g2.body.data.group.id}`).expect(200);
    await agent.get(`/api/v1/groups/${g2.body.data.group.id}`).expect(404);
  });
});
