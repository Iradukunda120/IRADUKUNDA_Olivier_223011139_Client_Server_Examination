import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from './app.js';

const port = process.env.PORT || 4000;

try {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/grade_manager');
  createApp().listen(port, () => console.log(`Grade Manager API listening on http://localhost:${port}`));
} catch (error) {
  console.error('Failed to start API:', error);
  process.exitCode = 1;
}
