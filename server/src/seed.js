import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { Grade, Subject, User } from './models.js';

await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/grade_manager');
try {
  const passwordHash = await bcrypt.hash('demo-pass-123', 10);
  const teacher = await User.findOneAndUpdate(
    { email: 'teacher@example.com' },
    { $set: { name: 'Demo Teacher', passwordHash, role: 'teacher' } },
    { upsert: true, new: true }
  );
  const students = await Promise.all([
    User.findOneAndUpdate(
      { email: 'student@example.com' },
      { $set: { name: 'Demo Student', passwordHash, role: 'student' } },
      { upsert: true, new: true }
    ),
    User.findOneAndUpdate(
      { email: 'alex@example.com' },
      { $set: { name: 'Alex Rivera', passwordHash, role: 'student' } },
      { upsert: true, new: true }
    )
  ]);
  const subjects = await Promise.all(['Mathematics', 'Science', 'English'].map((name) =>
    Subject.findOneAndUpdate({ name }, { $setOnInsert: { name } }, { upsert: true, new: true })
  ));
  const sampleGrades = [
    [0, 0, 92], [0, 1, 85], [0, 2, 88], [1, 0, 76], [1, 1, 90],
    [1, 2, 81], [0, 0, 95], [0, 1, 89], [1, 0, 80], [1, 2, 84]
  ];
  for (const [index, [studentIndex, subjectIndex, score]] of sampleGrades.entries()) {
    const term = index < 6 ? 'Term 1' : 'Term 2';
    await Grade.findOneAndUpdate(
      { student: students[studentIndex]._id, subject: subjects[subjectIndex]._id, term },
      { $setOnInsert: { student: students[studentIndex]._id, subject: subjects[subjectIndex]._id, term, score } },
      { upsert: true, new: true }
    );
  }
  console.log(`Seeded demo data (teacher: ${teacher.email}; students: ${students.map((user) => user.email).join(', ')}; password: demo-pass-123)`);
} finally {
  await mongoose.disconnect();
}
