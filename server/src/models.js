import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['teacher', 'student'], default: 'student', required: true }
}, { timestamps: true });

const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, unique: true }
}, { timestamps: true });

const gradeSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  subject: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', required: true },
  term: { type: String, required: true, trim: true },
  score: { type: Number, required: true, min: 0, max: 100 }
}, { timestamps: true });

gradeSchema.index({ student: 1, subject: 1, term: 1 }, { unique: true });

const gradeClaimSchema = new mongoose.Schema({
  student: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  grade: { type: mongoose.Schema.Types.ObjectId, ref: 'Grade', required: true },
  reason: { type: String, required: true, trim: true, minlength: 10, maxlength: 1000 },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: { type: Date }
}, { timestamps: true });

gradeClaimSchema.index(
  { student: 1, grade: 1 },
  { unique: true, partialFilterExpression: { status: 'pending' } }
);

export const User = mongoose.model('User', userSchema);
export const Subject = mongoose.model('Subject', subjectSchema);
export const Grade = mongoose.model('Grade', gradeSchema);
export const GradeClaim = mongoose.model('GradeClaim', gradeClaimSchema);
