import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Grade, GradeClaim, Subject, User } from './models.js';

export function createApp({ jwtSecret = process.env.JWT_SECRET, clientOrigin = process.env.CLIENT_ORIGIN } = {}) {
  if (!jwtSecret) throw new Error('JWT_SECRET must be configured');

  const app = express();
  app.use(cors({ origin: clientOrigin || 'http://localhost:5173' }));
  app.use(express.json({ limit: '20kb' }));

  const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

  const authenticate = (req, res, next) => {
    const token = req.get('authorization')?.replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ error: 'Authentication required' });
    try {
      req.auth = jwt.verify(token, jwtSecret);
      next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired access token' });
    }
  };

  const requireTeacher = (req, res, next) => {
    if (req.auth.role !== 'teacher') return res.status(403).json({ error: 'Teacher role required' });
    next();
  };

  const requireStudent = (req, res, next) => {
    if (req.auth.role !== 'student') return res.status(403).json({ error: 'Student role required' });
    next();
  };

  const isId = (id) => mongoose.isValidObjectId(id);
  const parsePagination = (req, res) => {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 10);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      res.status(400).json({ error: 'page must be positive and limit must be between 1 and 100' });
      return null;
    }
    return { page, limit, skip: (page - 1) * limit };
  };

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/register', asyncRoute(async (req, res) => {
    const { name, email, password, role = 'student' } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 8 ||
        !['teacher', 'student'].includes(role)) {
      return res.status(400).json({ error: 'Name, valid email, password (at least 8 characters), and a valid role are required' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) return res.status(400).json({ error: 'Email is already registered' });
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(password, 10),
      role
    });
    res.status(201).json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
  }));

  app.post('/api/auth/login', asyncRoute(async (req, res) => {
    const { email, password, role } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    if (role !== undefined && !['teacher', 'student'].includes(role)) {
      return res.status(400).json({ error: 'Role must be teacher or student' });
    }
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    if (role && user.role !== role) {
      return res.status(403).json({ error: `This account is registered as a ${user.role}. Choose ${user.role} to sign in.` });
    }
    const accessToken = jwt.sign({ sub: user.id, role: user.role, name: user.name }, jwtSecret, { expiresIn: '2h' });
    res.json({
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role }
    });
  }));

  app.get('/api/subjects', authenticate, asyncRoute(async (req, res) => {
    const subjects = await Subject.find().sort({ name: 1 }).lean();
    res.json({ subjects });
  }));

  app.post('/api/subjects', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const name = req.body?.name;
    if (typeof name !== 'string' || !name.trim()) return res.status(400).json({ error: 'Subject name is required' });
    const subject = await Subject.create({ name: name.trim() });
    res.status(201).json({ subject });
  }));

  app.get('/api/students', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const students = await User.find({ role: 'student' }).select('name email').sort({ name: 1 }).lean();
    res.json({ students });
  }));

  app.get('/api/grades', authenticate, asyncRoute(async (req, res) => {
    const pagination = parsePagination(req, res);
    if (!pagination) return;
    const filter = {};
    if (req.auth.role === 'student') {
      filter.student = req.auth.sub;
    } else if (req.query.studentId) {
      if (!isId(req.query.studentId)) return res.status(400).json({ error: 'Invalid studentId' });
      filter.student = req.query.studentId;
    }
    if (req.query.subjectId) {
      if (!isId(req.query.subjectId)) return res.status(400).json({ error: 'Invalid subjectId' });
      filter.subject = req.query.subjectId;
    }
    if (req.query.term !== undefined) {
      if (typeof req.query.term !== 'string' || !req.query.term.trim()) return res.status(400).json({ error: 'Invalid term' });
      filter.term = req.query.term.trim();
    }
    const [grades, total] = await Promise.all([
      Grade.find(filter).populate('student', 'name email').populate('subject', 'name')
        .sort({ createdAt: -1 }).skip(pagination.skip).limit(pagination.limit).lean(),
      Grade.countDocuments(filter)
    ]);
    res.json({ grades, pagination: { page: pagination.page, limit: pagination.limit, total } });
  }));

  app.post('/api/grades', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const { studentId, subjectId, term, score } = req.body ?? {};
    if (!isId(studentId) || !isId(subjectId) || typeof term !== 'string' || !term.trim() ||
        typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
      return res.status(400).json({ error: 'Provide valid studentId, subjectId, term, and a score from 0 to 100' });
    }
    const [student, subject] = await Promise.all([
      User.findOne({ _id: studentId, role: 'student' }),
      Subject.findById(subjectId)
    ]);
    if (!student || !subject) return res.status(400).json({ error: 'Student or subject does not exist' });
    const grade = await Grade.create({ student: studentId, subject: subjectId, term: term.trim(), score });
    await grade.populate(['student', 'subject']);
    res.status(201).json({ grade });
  }));

  app.get('/api/grades/:id', authenticate, asyncRoute(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ error: 'Grade not found' });
    const grade = await Grade.findById(req.params.id).populate('student', 'name email').populate('subject', 'name').lean();
    if (!grade) return res.status(404).json({ error: 'Grade not found' });
    if (req.auth.role === 'student' && String(grade.student._id) !== req.auth.sub) {
      return res.status(403).json({ error: 'You can only view your own grades' });
    }
    res.json({ grade });
  }));

  app.patch('/api/grades/:id', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ error: 'Grade not found' });
    const updates = {};
    if (Object.hasOwn(req.body ?? {}, 'score')) {
      const { score } = req.body;
      if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
        return res.status(400).json({ error: 'Score must be a number from 0 to 100' });
      }
      updates.score = score;
    }
    if (Object.hasOwn(req.body ?? {}, 'term')) {
      if (typeof req.body.term !== 'string' || !req.body.term.trim()) return res.status(400).json({ error: 'Term cannot be empty' });
      updates.term = req.body.term.trim();
    }
    if (!Object.keys(updates).length) return res.status(400).json({ error: 'Provide a score or term to update' });
    const grade = await Grade.findByIdAndUpdate(req.params.id, updates, { new: true, runValidators: true })
      .populate('student', 'name email').populate('subject', 'name');
    if (!grade) return res.status(404).json({ error: 'Grade not found' });
    res.json({ grade });
  }));

  app.delete('/api/grades/:id', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ error: 'Grade not found' });
    const grade = await Grade.findByIdAndDelete(req.params.id);
    if (!grade) return res.status(404).json({ error: 'Grade not found' });
    res.status(204).end();
  }));

  app.get('/api/grade-claims/me', authenticate, requireStudent, asyncRoute(async (req, res) => {
    const claims = await GradeClaim.find({ student: req.auth.sub })
      .populate({ path: 'grade', populate: { path: 'subject', select: 'name' } })
      .sort({ createdAt: -1 }).lean();
    res.json({ claims });
  }));

  app.post('/api/grade-claims', authenticate, requireStudent, asyncRoute(async (req, res) => {
    const { gradeId, reason } = req.body ?? {};
    if (!isId(gradeId)) return res.status(400).json({ error: 'A valid gradeId is required' });
    if (typeof reason !== 'string' || reason.trim().length < 10 || reason.trim().length > 1000) {
      return res.status(400).json({ error: 'Explain your claim in 10 to 1000 characters' });
    }
    const grade = await Grade.findOne({ _id: gradeId, student: req.auth.sub });
    if (!grade) return res.status(404).json({ error: 'Grade not found' });
    if (await GradeClaim.exists({ student: req.auth.sub, grade: gradeId, status: 'pending' })) {
      return res.status(409).json({ error: 'A pending claim already exists for this grade' });
    }
    const claim = await GradeClaim.create({ student: req.auth.sub, grade: gradeId, reason: reason.trim() });
    await claim.populate({ path: 'grade', populate: { path: 'subject', select: 'name' } });
    res.status(201).json({ claim });
  }));

  app.get('/api/grade-claims', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const claims = await GradeClaim.find()
      .populate('student', 'name email')
      .populate({ path: 'grade', populate: { path: 'subject', select: 'name' } })
      .sort({ createdAt: -1 }).lean();
    res.json({ claims });
  }));

  app.patch('/api/grade-claims/:id', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ error: 'Grade claim not found' });
    const { status } = req.body ?? {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be approved or rejected' });
    }
    const claim = await GradeClaim.findOneAndUpdate(
      { _id: req.params.id, status: 'pending' },
      { status, reviewedBy: req.auth.sub, reviewedAt: new Date() },
      { new: true, runValidators: true }
    )
      .populate('student', 'name email')
      .populate({ path: 'grade', populate: { path: 'subject', select: 'name' } })
      .lean();
    if (!claim) {
      if (!await GradeClaim.exists({ _id: req.params.id })) return res.status(404).json({ error: 'Grade claim not found' });
      return res.status(409).json({ error: 'This grade claim has already been reviewed' });
    }
    res.json({ claim });
  }));

  app.get('/api/reports/me', authenticate, asyncRoute(async (req, res) => {
    if (req.auth.role !== 'student') return res.status(403).json({ error: 'Student role required' });
    const filter = { student: req.auth.sub };
    if (req.query.term !== undefined) {
      if (typeof req.query.term !== 'string' || !req.query.term.trim()) return res.status(400).json({ error: 'Invalid term' });
      filter.term = req.query.term.trim();
    }
    const grades = await Grade.find(filter).populate('subject', 'name').sort({ term: 1 }).lean();
    const average = grades.length ? grades.reduce((sum, grade) => sum + grade.score, 0) / grades.length : null;
    res.json({ grades, average: average === null ? null : Number(average.toFixed(2)) });
  }));

  app.get('/api/reports/students/:studentId', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    if (!isId(req.params.studentId)) return res.status(404).json({ error: 'Student not found' });
    const student = await User.findOne({ _id: req.params.studentId, role: 'student' }).select('name email').lean();
    if (!student) return res.status(404).json({ error: 'Student not found' });
    const filter = { student: student._id };
    if (req.query.term !== undefined) {
      if (typeof req.query.term !== 'string' || !req.query.term.trim()) return res.status(400).json({ error: 'Invalid term' });
      filter.term = req.query.term.trim();
    }
    const grades = await Grade.find(filter).populate('subject', 'name').sort({ term: 1, createdAt: 1 }).lean();
    const average = grades.length ? grades.reduce((sum, grade) => sum + grade.score, 0) / grades.length : null;
    res.json({
      student: { id: student._id, name: student.name, email: student.email },
      grades,
      average: average === null ? null : Number(average.toFixed(2))
    });
  }));

  app.get('/api/analytics/overview', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const [totalStudents, totalSubjects, totals, latestGrade, bestGrade] = await Promise.all([
      User.countDocuments({ role: 'student' }),
      Subject.countDocuments(),
      Grade.aggregate([{ $group: { _id: null, average: { $avg: '$score' }, count: { $sum: 1 } } }]),
      Grade.findOne().sort({ createdAt: -1 }).populate('student', 'name').populate('subject', 'name').lean(),
      Grade.findOne().sort({ score: -1, createdAt: -1 }).populate('student', 'name').populate('subject', 'name').lean()
    ]);
    res.json({
      totalStudents,
      totalSubjects,
      totalGrades: totals[0]?.count || 0,
      classAverage: totals[0] ? Number(totals[0].average.toFixed(2)) : null,
      latestGrade,
      bestGrade
    });
  }));

  app.get('/api/analytics/class-averages', authenticate, requireTeacher, asyncRoute(async (req, res) => {
    const averages = await Grade.aggregate([
      { $group: { _id: '$subject', average: { $avg: '$score' }, count: { $sum: 1 } } },
      { $lookup: { from: 'subjects', localField: '_id', foreignField: '_id', as: 'subject' } },
      { $unwind: '$subject' },
      { $project: { _id: 0, subjectId: '$_id', subject: '$subject.name', average: { $round: ['$average', 2] }, count: 1 } },
      { $sort: { subject: 1 } }
    ]);
    res.json({ averages });
  }));

  app.use((err, req, res, next) => {
    if (err?.code === 11000) return res.status(400).json({ error: 'A record with these details already exists' });
    if (err?.name === 'ValidationError' || err?.name === 'CastError') {
      return res.status(400).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
