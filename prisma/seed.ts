import { randomBytes, scryptSync } from 'node:crypto';
import { PrismaClient, GlobalRole, ProjectRole, TargetErp } from '@prisma/client';

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

async function main(): Promise<void> {
  console.log('Seeding synthetic AnalystIQ development data...');

  const adminEmail = 'admin@analystiq.local';
  const analystEmail = 'analyst@analystiq.local';
  const reviewerEmail = 'reviewer@analystiq.local';

  // Demo-only passwords from synthetic seed (never use in production).
  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    update: {},
    create: {
      email: adminEmail,
      passwordHash: hashPassword(process.env.SEED_ADMIN_PASSWORD ?? 'AdminPass123!'),
      fullName: 'Amanuel Demo Admin',
      globalRole: GlobalRole.ADMIN,
    },
  });

  const analyst = await prisma.user.upsert({
    where: { email: analystEmail },
    update: {},
    create: {
      email: analystEmail,
      passwordHash: hashPassword(process.env.SEED_ANALYST_PASSWORD ?? 'AnalystPass123!'),
      fullName: 'Sara Business Analyst',
      globalRole: GlobalRole.BUSINESS_ANALYST,
    },
  });

  const reviewer = await prisma.user.upsert({
    where: { email: reviewerEmail },
    update: {},
    create: {
      email: reviewerEmail,
      passwordHash: hashPassword(process.env.SEED_REVIEWER_PASSWORD ?? 'ReviewerPass123!'),
      fullName: 'Daniel Lead Reviewer',
      globalRole: GlobalRole.REVIEWER,
    },
  });

  const project = await prisma.project.upsert({
    where: { slug: 'procurement-digitization-demo' },
    update: {},
    create: {
      name: 'Procurement Digitization (Synthetic Demo)',
      slug: 'procurement-digitization-demo',
      description:
        'Synthetic Odoo ERP procurement analysis workspace based on the Master Specification Section 16 scenario.',
      targetErp: TargetErp.ODOO,
      createdById: analyst.id,
      members: {
        create: [
          { userId: analyst.id, role: ProjectRole.OWNER },
          { userId: reviewer.id, role: ProjectRole.REVIEWER },
          { userId: admin.id, role: ProjectRole.OWNER },
        ],
      },
    },
  });

  await prisma.activityLog.create({
    data: {
      projectId: project.id,
      actorId: analyst.id,
      action: 'PROJECT_SEEDED',
      entityType: 'PROJECT',
      entityId: project.id,
      metadata: { note: 'Synthetic development seed initialized' },
    },
  });

  console.log('Seed completed.');
  console.log(`  Admin:    ${adminEmail}`);
  console.log(`  Analyst:  ${analystEmail}`);
  console.log(`  Reviewer: ${reviewerEmail}`);
  console.log(`  Project:  ${project.name}`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
