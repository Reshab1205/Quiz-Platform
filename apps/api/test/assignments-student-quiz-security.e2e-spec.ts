import request from 'supertest';
import ExcelJS from 'exceljs';
import { getModelToken } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { QuizAttempt, QuizAttemptDocument } from '../src/schemas/quiz-attempt.schema';
import { QuizResult, QuizResultDocument } from '../src/schemas/quiz-result.schema';
import { StudentAccessService } from '../src/student-access/student-access.service';
import {
  assertNoForbiddenKeys,
  createE2eApp,
  TestContext,
} from './test-helpers';

async function createSampleWorkbook(negativeScore = 0): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Questions');
  ws.addRow([
    'Title',
    'Level of Difficulty',
    'Score',
    'Negative Score',
    'Question Description',
    'Answer Choice 1',
    'Answer Choice 2',
    'Answer Choice 3',
    'Answer Choice 4',
    'Correct Answer Choice',
    'Tags',
    'Course Outcomes (COs)',
    "Bloom's Taxonomy",
    'Topic',
  ]);
  ws.addRow([
    'Q1',
    'Easy',
    2,
    negativeScore,
    'What does HTTP GET do?',
    'Retrieves a resource',
    'Deletes a table',
    'Reboots server',
    'Creates DNS zone',
    1,
    'HTTP',
    'CO1',
    'Understand',
    'APIs - REST',
  ]);
  ws.addRow([
    'Q2',
    'Medium',
    2,
    negativeScore,
    'Which protocol runs HTTP/3?',
    'ICMP',
    'QUIC',
    'FTP',
    'ARP',
    2,
    'HTTP/3',
    'CO2',
    'Understand',
    'Networking - Transport',
  ]);
  const ab = await wb.xlsx.writeBuffer();
  return Buffer.from(ab);
}

describe('Assignments, Student Access, Quiz Engine, Analytics & Security (E2E)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createE2eApp({ THROTTLE_ACCESS_LIMIT: '100' });
  });

  afterAll(async () => {
    if (ctx) await ctx.cleanup();
  });

  it('executes full teacher -> student -> teacher journey with assignments, snapshots, refresh recovery, double submit, analytics, export, and IDOR checks', async () => {
    const http = ctx.app.getHttpServer();
    const teacherA = request.agent(http);
    const teacherB = request.agent(http);

    await teacherA
      .post('/api/v1/auth/register')
      .send({
        email: 'journey.a@quizmaster.test',
        name: 'Teacher A',
        password: 'Password@123',
      })
      .expect(201);

    await teacherB
      .post('/api/v1/auth/register')
      .send({
        email: 'journey.b@quizmaster.test',
        name: 'Teacher B',
        password: 'Password@123',
      })
      .expect(201);

    // 1. Upload sample workbook with negative marking 0.5
    const wbBuf = await createSampleWorkbook(0.5);
    const impRes = await teacherA
      .post('/api/v1/imports')
      .attach('file', wbBuf, 'sample_quiz.xlsx')
      .expect(201);
    const importId = impRes.body.data.id;

    // 2. Confirm import
    const confRes = await teacherA
      .post(`/api/v1/imports/${importId}/confirm`)
      .send({ title: 'Midterm Quiz' })
      .expect(200);
    const quizId = confRes.body.data.quizId;
    const accessCode = confRes.body.data.accessCode;

    // 3. Configure quiz (live window, maxAttempts=1, IMMEDIATE results)
    const now = Date.now();
    await teacherA
      .patch(`/api/v1/quizzes/${quizId}`)
      .send({
        startAt: new Date(now - 60_000).toISOString(),
        endAt: new Date(now + 3600_000).toISOString(),
        durationMinutes: 15,
        maxAttempts: 1,
        negativeMarking: true,
        resultVisibility: 'IMMEDIATE',
      })
      .expect(200);

    // 4. Create group and assign combined (group + overlapping direct email)
    const grpRes = await teacherA
      .post('/api/v1/groups')
      .send({
        name: 'SYSTEM_DESIGN_BATCH_01',
        emails: 's1@example.com s2@example.com',
      })
      .expect(201);
    const groupId = grpRes.body.data.group.id;

    const assignRes = await teacherA
      .post(`/api/v1/quizzes/${quizId}/assignments`)
      .send({
        groupIds: [groupId],
        emails: 's2@example.com s3@example.com',
      })
      .expect(200);
    expect(assignRes.body.data.totalTargeted).toBe(3);

    // Snapshot test: add s4 to group AFTER assignment -> s4 must NOT be assigned
    await teacherA
      .post(`/api/v1/groups/${groupId}/members`)
      .send({ emails: 's4@example.com' })
      .expect(200);

    // Draft quiz cannot be accessed by student (404)
    await request(http)
      .get(`/api/v1/student/quizzes/${accessCode}`)
      .expect(404);

    // Publish quiz
    await teacherA.post(`/api/v1/quizzes/${quizId}/publish`).expect(200);

    // Teacher B IDOR checks -> 404 everywhere
    await teacherB.get(`/api/v1/quizzes/${quizId}`).expect(404);
    await teacherB.get(`/api/v1/groups/${groupId}`).expect(404);
    await teacherB.get(`/api/v1/imports/${importId}`).expect(404);
    await teacherB.get(`/api/v1/quizzes/${quizId}/assignments`).expect(404);
    await teacherB.get(`/api/v1/quizzes/${quizId}/reports`).expect(404);

    // Student s4 (added after assignment) is NOT authorized
    await request(http)
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 's4@example.com' })
      .expect(403);

    // Revoke s3 before attempt -> succeeds, and s3 is denied
    const listAssign = await teacherA
      .get(`/api/v1/quizzes/${quizId}/assignments`)
      .expect(200);
    const s3Assign = listAssign.body.data.find(
      (a: { email: string }) => a.email === 's3@example.com',
    );
    await teacherA
      .delete(`/api/v1/quizzes/${quizId}/assignments/${s3Assign.id}`)
      .expect(200);
    await request(http)
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 's3@example.com' })
      .expect(403);

    // Student s1 accesses quiz
    const student1 = request.agent(http);
    const pubInfo = await student1
      .get(`/api/v1/student/quizzes/${accessCode}`)
      .expect(200);
    assertNoForbiddenKeys(pubInfo.body, ['answerKey', 'isCorrect', 'awardedMarks']);

    const accRes = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 'S1@EXAMPLE.COM' })
      .expect(200);
    expect(accRes.body.data.canStart).toBe(true);

    // Concurrency test: 5 parallel start requests -> creates exactly 1 attempt
    const startResponses = await Promise.all(
      Array.from({ length: 5 }, () =>
        student1.post(`/api/v1/student/quizzes/${accessCode}/attempts`),
      ),
    );
    const attemptIds = new Set(startResponses.map((r) => r.body.data.id));
    expect(attemptIds.size).toBe(1);
    const attemptId = Array.from(attemptIds)[0];

    // Revoke s1 after attempt started -> 409 ATTEMPT_ALREADY_STARTED
    const s1Assign = listAssign.body.data.find(
      (a: { email: string }) => a.email === 's1@example.com',
    );
    await teacherA
      .delete(`/api/v1/quizzes/${quizId}/assignments/${s1Assign.id}`)
      .expect(409);

    // Fetch attempt state & assert zero answer-key leakage
    const stateRes = await student1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}`)
      .expect(200);
    assertNoForbiddenKeys(stateRes.body, ['answerKey', 'isCorrect', 'awardedMarks']);
    const [q1, q2] = stateRes.body.data.questions;

    // Save Q1=1 (correct, +2), Q2=1 (wrong, -0.5) with seq 2
    const save1 = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}/answers`)
      .send({
        answers: [
          { questionId: q1.id, selectedOptions: [1], markedForReview: false, visited: true, clientSeq: 2 },
          { questionId: q2.id, selectedOptions: [1], markedForReview: true, visited: true, clientSeq: 2 },
        ],
      })
      .expect(200);
    expect(save1.body.data.accepted).toBe(2);

    // Stale clientSeq=1 is ignored
    const staleRes = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}/answers`)
      .send({
        answers: [
          { questionId: q1.id, selectedOptions: [2], markedForReview: false, visited: true, clientSeq: 1 },
        ],
      })
      .expect(200);
    expect(staleRes.body.data.stale).toBe(1);

    // Refresh recovery: reload state -> Q1 still has [1]
    const reloadRes = await student1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}`)
      .expect(200);
    const savedQ1 = reloadRes.body.data.answers.find(
      (a: { questionId: string }) => a.questionId === q1.id,
    );
    expect(savedQ1.selectedOptions).toEqual([1]);

    // Student s2 session cannot read s1's attempt (404)
    const student2 = request.agent(http);
    await student2
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 's2@example.com' })
      .expect(200);
    await student2
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}`)
      .expect(404);

    // Submit & double submit idempotency
    const sub1 = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}/submit`)
      .send({})
      .expect(200);
    expect(sub1.body.data.alreadySubmitted).toBe(false);

    const sub2 = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}/submit`)
      .send({})
      .expect(200);
    expect(sub2.body.data.alreadySubmitted).toBe(true);

    // Result check: +2 - 0.5 = 1.5 / 4 = 37.5% (fail since passPercentage=40)
    const resView = await student1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${attemptId}/result`)
      .expect(200);
    expect(resView.body.data.available).toBe(true);
    expect(resView.body.data.result.obtainedMarks).toBe(1.5);
    expect(resView.body.data.result.percentage).toBe(37.5);
    expect(resView.body.data.result.passed).toBe(false);

    // Max attempts reached -> canStart: false and POST /attempts -> 403
    const reAccess = await student1
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 's1@example.com' })
      .expect(200);
    expect(reAccess.body.data.canStart).toBe(false);
    expect(reAccess.body.data.reason).toBe('MAX_ATTEMPTS_REACHED');
    await student1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts`)
      .expect(403);

    // Only 1 QuizResult in DB
    const resultModel = ctx.app.get<Model<QuizResultDocument>>(getModelToken(QuizResult.name));
    expect(await resultModel.countDocuments({ attemptId: new Types.ObjectId(attemptId) })).toBe(1);

    // Teacher analytics & Excel export
    const dashRes = await teacherA.get('/api/v1/dashboard').expect(200);
    expect(dashRes.body.data.overview.totalAttempts).toBe(1);

    const analyticsRes = await teacherA
      .get(`/api/v1/quizzes/${quizId}/analytics`)
      .expect(200);
    expect(analyticsRes.body.data.assigned).toBe(2);
    expect(analyticsRes.body.data.completed).toBe(1);
    expect(analyticsRes.body.data.averageScore).toBe(1.5);

    const exportRes = await teacherA
      .get(`/api/v1/quizzes/${quizId}/reports/export`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const expWb = new ExcelJS.Workbook();
    await expWb.xlsx.load(exportRes.body as unknown as ExcelJS.Buffer);
    expect(expWb.worksheets.map((w) => w.name)).toEqual([
      'Summary',
      'Student Results',
      'Question Analysis',
    ]);
    expect(expWb.worksheets[1].rowCount).toBe(4); // header + 3 assignments (s1, s2, revoked s3)
  });

  it('auto-submits expired attempts via lazy check and sweeper, clamps negative scores to 0, and respects resultVisibility modes', async () => {
    const http = ctx.app.getHttpServer();
    const teacher = request.agent(http);

    await teacher
      .post('/api/v1/auth/register')
      .send({
        email: 'timer.teacher@quizmaster.test',
        name: 'Timer Teacher',
        password: 'Password@123',
      })
      .expect(201);

    const wbBuf = await createSampleWorkbook(5); // negative marks 5 > 2? Wait: negative <= score in validator! Let's use 2
    void wbBuf;
    const wbBufValid = await createSampleWorkbook(2);
    const imp = await teacher
      .post('/api/v1/imports')
      .attach('file', wbBufValid, 'timer_quiz.xlsx')
      .expect(201);
    const conf = await teacher
      .post(`/api/v1/imports/${imp.body.data.id}/confirm`)
      .send({ title: 'Timer & Visibility Quiz' })
      .expect(200);
    const quizId = conf.body.data.quizId;
    const accessCode = conf.body.data.accessCode;

    const now = Date.now();
    await teacher
      .patch(`/api/v1/quizzes/${quizId}`)
      .send({
        startAt: new Date(now - 60_000).toISOString(),
        endAt: new Date(now + 3600_000).toISOString(),
        negativeMarking: true,
        resultVisibility: 'MANUAL_RELEASE',
      })
      .expect(200);

    await teacher
      .post(`/api/v1/quizzes/${quizId}/assignments`)
      .send({ emails: 't1@example.com t2@example.com' })
      .expect(200);

    await teacher.post(`/api/v1/quizzes/${quizId}/publish`).expect(200);

    // t1 starts attempt, picks wrong answer on Q1 (-2), leaves Q2 unanswered -> raw -2 clamped to 0
    const s1 = request.agent(http);
    await s1
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 't1@example.com' })
      .expect(200);
    const att1 = await s1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts`)
      .expect(201);
    const state1 = await s1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}`)
      .expect(200);
    const q1 = state1.body.data.questions[0];

    await s1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}/answers`)
      .send({
        answers: [{ questionId: q1.id, selectedOptions: [2], markedForReview: false, visited: true, clientSeq: 1 }],
      })
      .expect(200);

    // Move deadlineAt into the past (> 5s grace) -> lazy finalize on save
    const attemptModel = ctx.app.get<Model<QuizAttemptDocument>>(getModelToken(QuizAttempt.name));
    await attemptModel.updateOne(
      { _id: new Types.ObjectId(att1.body.data.id) },
      { $set: { deadlineAt: new Date(Date.now() - 10_000) } },
    );

    await s1
      .post(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}/answers`)
      .send({
        answers: [{ questionId: q1.id, selectedOptions: [1], markedForReview: false, visited: true, clientSeq: 2 }],
      })
      .expect(409);

    const lazyState = await s1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}`)
      .expect(200);
    expect(lazyState.body.data.attempt.status).toBe('AUTO_SUBMITTED');

    // Result hidden until manual release
    const preRelease = await s1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}/result`)
      .expect(200);
    expect(preRelease.body.data.available).toBe(false);
    expect(preRelease.body.data.reason).toBe('PENDING_TEACHER_RELEASE');

    await teacher.post(`/api/v1/quizzes/${quizId}/release-results`).expect(200);

    const postRelease = await s1
      .get(`/api/v1/student/quizzes/${accessCode}/attempts/${att1.body.data.id}/result`)
      .expect(200);
    expect(postRelease.body.data.available).toBe(true);
    expect(postRelease.body.data.result.obtainedMarks).toBe(0); // Clamped >= 0

    // t2 sweeper test
    const s2 = request.agent(http);
    await s2
      .post(`/api/v1/student/quizzes/${accessCode}/access`)
      .send({ email: 't2@example.com' })
      .expect(200);
    const att2 = await s2
      .post(`/api/v1/student/quizzes/${accessCode}/attempts`)
      .expect(201);
    await attemptModel.updateOne(
      { _id: new Types.ObjectId(att2.body.data.id) },
      { $set: { deadlineAt: new Date(Date.now() - 10_000) } },
    );

    const swept = await ctx.app.get(StudentAccessService).sweepExpiredAttempts();
    expect(swept).toBe(1);
    const att2Doc = await attemptModel.findById(att2.body.data.id).lean();
    expect(att2Doc?.status).toBe('AUTO_SUBMITTED');
  });

  it('enforces rate limiting on student access endpoint', async () => {
    const throttledCtx = await createE2eApp({ THROTTLE_ACCESS_LIMIT: '5' });
    try {
      const http = throttledCtx.app.getHttpServer();
      for (let i = 0; i < 5; i++) {
        await request(http)
          .post('/api/v1/student/quizzes/DOESNOTEXIST/access')
          .send({ email: 'test@example.com' })
          .expect(404);
      }
      await request(http)
        .post('/api/v1/student/quizzes/DOESNOTEXIST/access')
        .send({ email: 'test@example.com' })
        .expect(429);
    } finally {
      await throttledCtx.cleanup();
    }
  });
});
