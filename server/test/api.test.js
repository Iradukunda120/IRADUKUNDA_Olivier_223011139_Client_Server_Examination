import test, { before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { Grade, GradeClaim, Subject, User } from '../src/models.js';

const secret = 'test-secret-for-grade-manager';
let mongo;
let app;
let student;
let otherStudent;
let teacher;
let subject;

const tokenFor = (user) => jwt.sign({ sub: user.id, role: user.role, name: user.name }, secret);

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  app = createApp({ jwtSecret: secret });
});

beforeEach(async () => {
  await Promise.all([GradeClaim.deleteMany({}), Grade.deleteMany({}), Subject.deleteMany({}), User.deleteMany({})]);
  const passwordHash = await bcrypt.hash('password123', 4);
  [student, otherStudent, teacher] = await User.create([
    { name: 'Student One', email: 'one@example.com', passwordHash, role: 'student' },
    { name: 'Student Two', email: 'two@example.com', passwordHash, role: 'student' },
    { name: 'Teacher', email: 'teacher@example.com', passwordHash, role: 'teacher' }
  ]);
  subject = await Subject.create({ name: 'Math' });
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test('student can sign in and receives an access token', async () => {
  const response = await request(app).post('/api/auth/login').send({ email: student.email, password: 'password123', role: 'student' });
  assert.equal(response.status, 200);
  assert.equal(response.body.user.role, 'student');
  assert.ok(response.body.accessToken);
});

test('login rejects a selected role that does not match the account', async () => {
  const response = await request(app).post('/api/auth/login')
    .send({ email: student.email, password: 'password123', role: 'teacher' });
  assert.equal(response.status, 403);
  assert.match(response.body.error, /registered as a student/i);
});

test('registration creates the selected teacher role', async () => {
  const response = await request(app).post('/api/auth/register')
    .send({ name: 'New Teacher', email: 'new-teacher@example.com', password: 'password123', role: 'teacher' });
  assert.equal(response.status, 201);
  assert.equal(response.body.user.role, 'teacher');
});

test('registration rejects an unsupported role', async () => {
  const response = await request(app).post('/api/auth/register')
    .send({ name: 'Invalid Role', email: 'invalid@example.com', password: 'password123', role: 'admin' });
  assert.equal(response.status, 400);
});

test('teacher can create a grade with a score in range', async () => {
  const response = await request(app).post('/api/grades').set('Authorization', `Bearer ${tokenFor(teacher)}`)
    .send({ studentId: student.id, subjectId: subject.id, term: 'Term 1', score: 90 });
  assert.equal(response.status, 201);
  assert.equal(response.body.grade.score, 90);
});

test('teacher can update and delete a grade', async () => {
  const grade = await Grade.create({ student: student.id, subject: subject.id, term: 'Term 1', score: 80 });
  const headers = { Authorization: `Bearer ${tokenFor(teacher)}` };
  const update = await request(app).patch(`/api/grades/${grade.id}`).set(headers).send({ score: 95, term: 'Term 2' });
  assert.equal(update.status, 200);
  assert.equal(update.body.grade.score, 95);
  assert.equal(update.body.grade.term, 'Term 2');

  const deletion = await request(app).delete(`/api/grades/${grade.id}`).set(headers);
  assert.equal(deletion.status, 204);
  assert.equal(await Grade.exists({ _id: grade.id }), null);
});

test('teacher can generate a student report card with the server average', async () => {
  await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 80 },
    { student: student.id, subject: subject.id, term: 'Term 2', score: 91 }
  ]);
  const response = await request(app).get(`/api/reports/students/${student.id}`)
    .set('Authorization', `Bearer ${tokenFor(teacher)}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.student.id, student.id);
  assert.equal(response.body.grades.length, 2);
  assert.equal(response.body.average, 85.5);
});

test('report cards can be filtered by term with a server-calculated average', async () => {
  await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 80 },
    { student: student.id, subject: subject.id, term: 'Term 2', score: 92 }
  ]);
  const response = await request(app).get('/api/reports/me?term=Term%202')
    .set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.grades.length, 1);
  assert.equal(response.body.grades[0].term, 'Term 2');
  assert.equal(response.body.average, 92);

  const teacherResponse = await request(app).get(`/api/reports/students/${student.id}?term=Term%201`)
    .set('Authorization', `Bearer ${tokenFor(teacher)}`);
  assert.equal(teacherResponse.status, 200);
  assert.equal(teacherResponse.body.grades.length, 1);
  assert.equal(teacherResponse.body.average, 80);
});

test('teacher class averages are grouped by subject', async () => {
  await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 80 },
    { student: otherStudent.id, subject: subject.id, term: 'Term 1', score: 90 }
  ]);
  const response = await request(app).get('/api/analytics/class-averages')
    .set('Authorization', `Bearer ${tokenFor(teacher)}`);
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.averages[0], {
    subjectId: subject.id,
    subject: 'Math',
    average: 85,
    count: 2
  });
});

test('teacher dashboard overview returns class totals and average', async () => {
  await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 80 },
    { student: otherStudent.id, subject: subject.id, term: 'Term 1', score: 90 }
  ]);
  const response = await request(app).get('/api/analytics/overview')
    .set('Authorization', `Bearer ${tokenFor(teacher)}`);
  assert.equal(response.status, 200);
  assert.deepEqual({
    totalStudents: response.body.totalStudents,
    totalSubjects: response.body.totalSubjects,
    totalGrades: response.body.totalGrades,
    classAverage: response.body.classAverage
  }, {
    totalStudents: 2,
    totalSubjects: 1,
    totalGrades: 2,
    classAverage: 85
  });
  assert.ok([80, 90].includes(response.body.latestGrade.score));
  assert.equal(response.body.bestGrade.score, 90);
  assert.equal(response.body.bestGrade.student.name, 'Student Two');
  assert.equal(response.body.bestGrade.subject.name, 'Math');
});

test('students cannot access teacher analytics', async () => {
  const response = await request(app).get('/api/analytics/class-averages')
    .set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(response.status, 403);
  const overviewResponse = await request(app).get('/api/analytics/overview')
    .set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(overviewResponse.status, 403);
  const reportResponse = await request(app).get(`/api/reports/students/${otherStudent.id}`)
    .set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(reportResponse.status, 403);
});

test('server rejects a score over 100', async () => {
  const response = await request(app).post('/api/grades').set('Authorization', `Bearer ${tokenFor(teacher)}`)
    .send({ studentId: student.id, subjectId: subject.id, term: 'Term 1', score: 150 });
  assert.equal(response.status, 400);
  assert.match(response.body.error, /0 to 100/);
});

test('student cannot create grades or see another student’s grades', async () => {
  const studentToken = `Bearer ${tokenFor(student)}`;
  const createResponse = await request(app).post('/api/grades').set('Authorization', studentToken)
    .send({ studentId: student.id, subjectId: subject.id, term: 'Term 1', score: 90 });
  assert.equal(createResponse.status, 403);

  const grade = await Grade.create({ student: otherStudent.id, subject: subject.id, term: 'Term 1', score: 80 });
  const readResponse = await request(app).get(`/api/grades/${grade.id}`).set('Authorization', studentToken);
  assert.equal(readResponse.status, 403);
});

test('student grade list is scoped to their account', async () => {
  await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 90 },
    { student: student.id, subject: subject.id, term: 'Term 2', score: 95 },
    { student: otherStudent.id, subject: subject.id, term: 'Term 1', score: 70 }
  ]);
  const response = await request(app).get('/api/grades').set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.grades.length, 2);
  assert.ok(response.body.grades.every((grade) => String(grade.student._id) === student.id));

  const filtered = await request(app).get(`/api/grades?subjectId=${subject.id}&term=Term%202`)
    .set('Authorization', `Bearer ${tokenFor(student)}`);
  assert.equal(filtered.status, 200);
  assert.equal(filtered.body.pagination.total, 1);
  assert.equal(filtered.body.grades[0].term, 'Term 2');
});

test('student can claim only their own grade and cannot create duplicate pending claims', async () => {
  const grade = await Grade.create({ student: student.id, subject: subject.id, term: 'Term 1', score: 80 });
  const otherGrade = await Grade.create({ student: otherStudent.id, subject: subject.id, term: 'Term 1', score: 70 });
  const headers = { Authorization: `Bearer ${tokenFor(student)}` };

  const claim = await request(app).post('/api/grade-claims').set(headers)
    .send({ gradeId: grade.id, reason: 'The grade does not match my marked assignment.' });
  assert.equal(claim.status, 201);
  assert.equal(claim.body.claim.status, 'pending');
  assert.equal(claim.body.claim.grade.subject.name, 'Math');

  const duplicate = await request(app).post('/api/grade-claims').set(headers)
    .send({ gradeId: grade.id, reason: 'I would like this grade reviewed again.' });
  assert.equal(duplicate.status, 409);

  const otherGradeClaim = await request(app).post('/api/grade-claims').set(headers)
    .send({ gradeId: otherGrade.id, reason: 'I believe this grade needs a review.' });
  assert.equal(otherGradeClaim.status, 404);

  const ownClaims = await request(app).get('/api/grade-claims/me').set(headers);
  assert.equal(ownClaims.status, 200);
  assert.equal(ownClaims.body.claims.length, 1);
  const otherClaims = await request(app).get('/api/grade-claims/me')
    .set('Authorization', `Bearer ${tokenFor(otherStudent)}`);
  assert.equal(otherClaims.status, 200);
  assert.equal(otherClaims.body.claims.length, 0);
});

test('teacher can approve or reject claims without changing grades', async () => {
  const grades = await Grade.create([
    { student: student.id, subject: subject.id, term: 'Term 1', score: 80 },
    { student: student.id, subject: subject.id, term: 'Term 2', score: 90 }
  ]);
  const studentHeaders = { Authorization: `Bearer ${tokenFor(student)}` };
  const teacherHeaders = { Authorization: `Bearer ${tokenFor(teacher)}` };
  const firstClaim = await request(app).post('/api/grade-claims').set(studentHeaders)
    .send({ gradeId: grades[0].id, reason: 'Please review this marked assignment.' });
  const secondClaim = await request(app).post('/api/grade-claims').set(studentHeaders)
    .send({ gradeId: grades[1].id, reason: 'Please check the score for this test.' });

  const listed = await request(app).get('/api/grade-claims').set(teacherHeaders);
  assert.equal(listed.status, 200);
  assert.equal(listed.body.claims.length, 2);

  const approved = await request(app).patch(`/api/grade-claims/${firstClaim.body.claim._id}`).set(teacherHeaders)
    .send({ status: 'approved' });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.claim.status, 'approved');
  assert.ok(approved.body.claim.reviewedAt);
  assert.equal((await Grade.findById(grades[0].id)).score, 80);

  const rejected = await request(app).patch(`/api/grade-claims/${secondClaim.body.claim._id}`).set(teacherHeaders)
    .send({ status: 'rejected' });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.claim.status, 'rejected');

  const secondReview = await request(app).patch(`/api/grade-claims/${firstClaim.body.claim._id}`).set(teacherHeaders)
    .send({ status: 'approved' });
  assert.equal(secondReview.status, 409);
});

test('grade claims enforce roles and validate reasons and review decisions', async () => {
  const grade = await Grade.create({ student: student.id, subject: subject.id, term: 'Term 1', score: 80 });
  const studentHeaders = { Authorization: `Bearer ${tokenFor(student)}` };
  const teacherHeaders = { Authorization: `Bearer ${tokenFor(teacher)}` };

  const shortReason = await request(app).post('/api/grade-claims').set(studentHeaders)
    .send({ gradeId: grade.id, reason: 'Wrong' });
  assert.equal(shortReason.status, 400);

  const teacherCreate = await request(app).post('/api/grade-claims').set(teacherHeaders)
    .send({ gradeId: grade.id, reason: 'Please review this marked assignment.' });
  assert.equal(teacherCreate.status, 403);

  const studentList = await request(app).get('/api/grade-claims').set(studentHeaders);
  assert.equal(studentList.status, 403);

  const claim = await request(app).post('/api/grade-claims').set(studentHeaders)
    .send({ gradeId: grade.id, reason: 'Please review this marked assignment.' });
  const studentReview = await request(app).patch(`/api/grade-claims/${claim.body.claim._id}`).set(studentHeaders)
    .send({ status: 'approved' });
  assert.equal(studentReview.status, 403);

  const invalidDecision = await request(app).patch(`/api/grade-claims/${claim.body.claim._id}`).set(teacherHeaders)
    .send({ status: 'pending' });
  assert.equal(invalidDecision.status, 400);
});
