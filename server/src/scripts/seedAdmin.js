import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import bcrypt from 'bcryptjs';
import { connectDB, disconnectDB } from '../config/db.js';
import { env } from '../config/env.js';
import { User, AuditLog } from '../models/index.js';
import { emailSchema, mobileSchema, passwordSchema } from '../validations/common.schema.js';

export const createInitialAdmin = async ({ name, email, mobile, password }) => {
  const existingAdmin = await User.findOne({ role: 'admin' });
  if (existingAdmin) {
    throw new Error('Admin account already exists. Refusing to bootstrap another admin.');
  }

  const parsedEmail = emailSchema.parse(email);
  const parsedMobile = mobileSchema.parse(mobile);
  const parsedPassword = passwordSchema.parse(password);

  if (!name || String(name).trim().length < 2) {
    throw new Error('Admin name must be at least 2 characters');
  }

  const emailTaken = await User.findOne({ email: parsedEmail });
  if (emailTaken) {
    throw new Error('A user with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(parsedPassword, 12);

  const admin = await User.create({
    name: String(name).trim(),
    email: parsedEmail,
    mobile: parsedMobile,
    passwordHash,
    role: 'admin',
    status: 'active',
    emailVerified: true
  });

  await AuditLog.create({
    actor: admin._id,
    actorRole: 'system',
    action: 'ADMIN_BOOTSTRAPPED',
    entityType: 'User',
    entityId: admin._id.toString(),
    after: { email: admin.email, role: admin.role },
    reason: 'Initial CLI admin bootstrap'
  });

  return admin;
};

const runCli = async () => {
  if (!env.mongoUri) {
    throw new Error('MONGO_URI is required');
  }

  await connectDB();
  const existing = await User.findOne({ role: 'admin' });
  if (existing) {
    console.error(`Aborted: an admin already exists (${existing.email}).`);
    await disconnectDB();
    process.exit(1);
  }

  const rl = readline.createInterface({ input, output });
  try {
    console.log('=== Ranchi Rental Service — One-Time Admin Bootstrap ===');
    const name = await rl.question('Admin Full Name: ');
    const email = await rl.question('Admin Email (must receive Brevo OTP): ');
    const mobile = await rl.question('Admin Mobile (10 digits): ');
    const password = await rl.question('Admin Password (min 8 chars, upper, lower, number): ');
    const confirm = await rl.question('Confirm Password: ');

    if (password !== confirm) {
      throw new Error('Passwords do not match');
    }

    const admin = await createInitialAdmin({ name, email, mobile, password });
    console.log(`Admin created successfully: ${admin.email} (id: ${admin._id})`);
  } finally {
    rl.close();
    await disconnectDB();
  }
};

const isDirectExecution = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectExecution) {
  runCli().catch(async (err) => {
    console.error('Admin bootstrap failed:', err.message);
    await disconnectDB();
    process.exit(1);
  });
}
